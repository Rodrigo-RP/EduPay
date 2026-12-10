/**
 * Aviso del Dashboard: cuando cambia algo en Firebase, el Dashboard publica un mensaje (Pub/Sub, con reintentos) o el
 * respaldo programado (Cloud Scheduler) llama a este endpoint, y EduPay lee la foto autenticada del puente y la
 * sincroniza en el momento. El aviso NO lleva datos: solo la clave de la escuela. Los datos siguen saliendo del puente.
 *
 *   POST /api/internal/bridge/notify   (token OIDC de Google; apagado por defecto: EDUPAY_NOTIFY_ENABLED)
 *   GET  /api/admin/sync-status        (frescura de los datos; requiere CHARGES.READ)
 *
 * Códigos (Pub/Sub reintenta todo lo que no sea 2xx): 200/204 = confirmado; 503 = reintentar (candado ocupado, puente
 * caído, configuración incompleta); 401 = token no válido; 404 = apagado. Un aviso mal formado o de una escuela
 * desconocida se confirma (204) para no reintentar eternamente algo que no puede prosperar.
 * Nunca se usa `allowMassChanges`: si se superan los límites de seguridad, no se escribe nada, se registra y se
 * confirma el aviso (reintentar no cambiaría el resultado) para que una persona revise.
 */
import type { Express, Request, Response } from "express";
import { pool } from "../db";
import { enqueueAuditLog, auditLogger, type AuditLogPayload } from "../audit-retry";
import { MODULES, ACTIONS } from "@shared/permissions";
import { hasPermissionForUser } from "./shared";
import { BridgeError, bridgeOptionsFromEnv, fetchBridgePayload } from "../lib/firebase-bridge-client";
import { runFirebaseSync, SyncBusyError, SyncGuardError, type RunSyncResult } from "../lib/firebase-bridge-sync";
import { loadBridgeNotifyConfig } from "../lib/bridge-notify/config";
import { createOidcVerifier, OidcError, type VerifiedToken } from "../lib/bridge-notify/oidc";
import { createCoalescer } from "../lib/bridge-notify/coalescer";
import { getSyncFreshness, SYNC_ABORTED_ACTION } from "../lib/bridge-notify/freshness";

export const NOTIFY_PATH = "/api/internal/bridge/notify";
const ESCUELA_RE = /^[A-Za-z0-9_-]{1,64}$/;
/** Cuánto espera una corrida por aviso el candado de otra en curso antes de pedir reintento (503). */
const WAIT_FOR_LOCK_MS = 20_000;

export interface BridgeNotifyDeps {
  verifyBearer: (authorization: string | undefined) => Promise<VerifiedToken>;
  findTenant: (idEscuela: string) => Promise<number | null>;
  sync: (tenantId: number, idEscuela: string) => Promise<RunSyncResult>;
  recordAbort: (tenantId: number, detail: unknown) => Promise<void>;
}

/** Clave de la escuela dentro del aviso: Pub/Sub la envuelve en `message.data` (base64 de un JSON); el respaldo la manda directa. */
export function extractIdEscuela(body: unknown): string | null {
  const b = body as any;
  let candidate: unknown = b?.idEscuela;
  if (b?.message && typeof b.message.data === "string") {
    try {
      candidate = JSON.parse(Buffer.from(b.message.data, "base64").toString("utf8"))?.idEscuela;
    } catch {
      return null;
    }
  }
  return typeof candidate === "string" && ESCUELA_RE.test(candidate) ? candidate : null;
}

/**
 * Hora en que Pub/Sub publicó el aviso (`message.publishTime`), en ms. El puente guarda su respuesta 60 s en memoria:
 * una foto generada ANTES de esta hora puede no traer el cambio que originó el aviso. El respaldo (cuerpo directo) no
 * la trae. Un valor ilegible o muy en el futuro se ignora para no pedir reintentos que nunca prosperarían.
 */
export function extractPublishTimeMs(body: unknown, now: number = Date.now()): number | null {
  const m = (body as any)?.message;
  const raw = m?.publishTime ?? m?.publish_time;
  if (typeof raw !== "string") return null;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) && ms <= now + 5 * 60_000 ? ms : null;
}

function defaultDeps(verifyBearer: BridgeNotifyDeps["verifyBearer"]): BridgeNotifyDeps {
  return {
    verifyBearer,
    findTenant: async (idEscuela) => {
      const row = (await pool.query(`SELECT id FROM tenants WHERE firebase_id_escuela = $1`, [idEscuela])).rows;
      // Una clave que no identifica a una sola escuela no se sincroniza.
      return row.length === 1 ? Number(row[0].id) : null;
    },
    sync: async (tenantId, idEscuela) => {
      const payload = await fetchBridgePayload(bridgeOptionsFromEnv(), idEscuela);
      return runFirebaseSync({ db: pool, tenantId, payload, apply: true, allowMassChanges: false, waitForLockMs: WAIT_FOR_LOCK_MS });
    },
    recordAbort: async (tenantId, detail) => {
      const audit: AuditLogPayload = {
        tenant_id: tenantId, user_id: null, action: SYNC_ABORTED_ACTION, entity_type: "tenant", entity_id: tenantId,
        metadata: { origen: "aviso_dashboard", guards: detail },
      };
      try {
        await pool.query(
          `INSERT INTO audit_log (tenant_id, user_id, action, entity_type, entity_id, metadata) VALUES ($1, NULL, $2, 'tenant', $3, $4)`,
          [tenantId, SYNC_ABORTED_ACTION, tenantId, JSON.stringify(audit.metadata)],
        );
      } catch (err) {
        enqueueAuditLog(audit, err);
      }
    },
  };
}

export function registerBridgeNotifyRoute(app: Express, injected: Partial<BridgeNotifyDeps> = {}, env: NodeJS.ProcessEnv = process.env): void {
  // Dependencias y coalescedor se arman una vez por configuración vigente (el verificador guarda en caché las llaves de Google).
  let cache: { key: string; deps: BridgeNotifyDeps; run: (key: string) => Promise<RunSyncResult> } | null = null;
  const runtimeFor = (audience: string, allowedEmails: string[]) => {
    const key = `${audience}|${allowedEmails.join(",")}`;
    if (!cache || cache.key !== key) {
      const deps: BridgeNotifyDeps = { ...defaultDeps(createOidcVerifier({ audience, allowedEmails })), ...injected };
      const run = createCoalescer<RunSyncResult>((claveEscuela) => {
        const [tenantId, ...rest] = claveEscuela.split("|");
        return deps.sync(Number(tenantId), rest.join("|"));
      });
      cache = { key, deps, run };
    }
    return cache;
  };

  app.post(NOTIFY_PATH, async (req: Request, res: Response) => {
    const cfg = loadBridgeNotifyConfig(env);
    if (!cfg.ok) {
      if (cfg.reason === "disabled") return res.status(404).json({ message: "No encontrado" });
      auditLogger.error("bridge_notify.misconfigured", { detail: cfg.detail });
      return res.status(503).json({ message: "Servicio no disponible" });
    }
    const { deps, run } = runtimeFor(cfg.config.audience, cfg.config.allowedEmails);

    try {
      await deps.verifyBearer(req.headers.authorization);
    } catch (err) {
      auditLogger.warn("bridge_notify.rejected", { reason: err instanceof OidcError ? err.message : "error de verificación" });
      return res.status(401).json({ message: "No autorizado" });
    }

    const idEscuela = extractIdEscuela(req.body);
    if (!idEscuela) {
      auditLogger.warn("bridge_notify.bad_message", {});
      return res.status(204).end();
    }

    let tenantId: number | null;
    try {
      tenantId = await deps.findTenant(idEscuela);
    } catch {
      return res.status(503).json({ message: "Reintentar" });
    }
    if (tenantId === null) {
      auditLogger.warn("bridge_notify.unknown_school", {});
      return res.status(204).end();
    }

    try {
      const result = await run(`${tenantId}|${idEscuela}`);
      // La foto salió de la caché del puente y es anterior al aviso: puede faltar el cambio. Pub/Sub reintenta y la
      // caché (60 s) ya habrá vencido. Aplicar la foto vieja no daña: es la misma que ya se había aplicado.
      const notBefore = extractPublishTimeMs(req.body);
      const generadoEn = Date.parse(String(result.report?.generadoEn ?? ""));
      if (notBefore !== null && Number.isFinite(generadoEn) && generadoEn < notBefore) {
        auditLogger.warn("bridge_notify.stale_snapshot", {});
        res.setHeader("Retry-After", "15");
        return res.status(503).json({ message: "La foto del puente es anterior al aviso; reintentar" });
      }
      return res.status(200).json({ ok: true, aplicado: result.applied });
    } catch (err) {
      if (err instanceof SyncGuardError) {
        // Severidad ERROR en Cloud Logging: es la línea que dispara la alerta.
        console.error(`[sync:abortado] ${err.message} No se escribió nada; una persona debe revisar el Dashboard y aplicar a mano.`);
        await deps.recordAbort(tenantId, err.guards).catch(() => {});
        return res.status(200).json({ ok: true, abortado: true });
      }
      if (err instanceof SyncBusyError) {
        res.setHeader("Retry-After", "30");
        return res.status(503).json({ message: "Otra sincronización está en curso; reintentar" });
      }
      if (err instanceof BridgeError) {
        auditLogger.error("bridge_notify.bridge_error", { code: err.code });
        return res.status(503).json({ message: "El puente no respondió; reintentar" });
      }
      auditLogger.error("bridge_notify.unexpected_error", { error: err instanceof Error ? err.message : String(err) });
      return res.status(500).json({ message: "Error interno" });
    }
  });
}

/** Frescura de los datos para la pantalla de Cargos. Va DESPUÉS de `app.use("/api/admin", authenticateToken, …)`. */
export function registerBridgeStatusRoute(app: Express): void {
  app.get("/api/admin/sync-status", async (req: any, res: Response) => {
    try {
      if (!hasPermissionForUser(req.user, MODULES.CHARGES, ACTIONS.READ)) {
        return res.status(403).json({ message: "Sin permisos para ver el estado de la sincronización" });
      }
      const tenantId = Number(req.user?.tenant_id);
      if (!Number.isSafeInteger(tenantId) || tenantId <= 0) return res.status(400).json({ message: "Escuela requerida" });
      return res.json(await getSyncFreshness(pool, tenantId));
    } catch (error) {
      auditLogger.error("bridge_notify.status_error", { error: error instanceof Error ? error.message : String(error) });
      return res.status(500).json({ message: "No se pudo leer el estado de la sincronización" });
    }
  });
}
