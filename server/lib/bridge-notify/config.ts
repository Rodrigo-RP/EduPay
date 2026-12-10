/**
 * Configuración del aviso del Dashboard (Pub/Sub push / Cloud Scheduler). Apagado por defecto: sin
 * `EDUPAY_NOTIFY_ENABLED=true` el endpoint responde 404 como si no existiera.
 *
 *   EDUPAY_NOTIFY_ENABLED         "true" para encenderlo.
 *   EDUPAY_NOTIFY_AUDIENCE        URL base https EXACTA del servicio, sin ruta (es la audiencia que firma Google en el token).
 *   EDUPAY_NOTIFY_ALLOWED_EMAILS  cuentas de servicio autorizadas a avisar, separadas por coma.
 *
 * Opcionales de frescura (docs/SINCRONIZACION-DASHBOARD.md):
 *   SYNC_STALE_MINUTES        minutos sin sincronizar para marcar los datos como desactualizados (60 por defecto).
 *   SYNC_BLOCK_STALE_MINUTES  si se define, la generación de cargos se bloquea cuando la última sincronización exitosa
 *                             es más antigua que esto o la última corrida fue abortada. Sin definir, no bloquea.
 */
export interface BridgeNotifyConfig { audience: string; allowedEmails: string[] }

export type BridgeNotifyConfigResult =
  | { ok: true; config: BridgeNotifyConfig }
  | { ok: false; reason: "disabled" | "misconfigured"; detail?: string };

const EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

export function loadBridgeNotifyConfig(env: NodeJS.ProcessEnv = process.env): BridgeNotifyConfigResult {
  if (env.EDUPAY_NOTIFY_ENABLED !== "true") return { ok: false, reason: "disabled" };
  const audience = (env.EDUPAY_NOTIFY_AUDIENCE ?? "").trim();
  let url: URL;
  try { url = new URL(audience); } catch { return { ok: false, reason: "misconfigured", detail: "EDUPAY_NOTIFY_AUDIENCE no es una URL válida." }; }
  if (url.protocol !== "https:" || url.search || url.hash) {
    return { ok: false, reason: "misconfigured", detail: "EDUPAY_NOTIFY_AUDIENCE debe ser una URL https sin parámetros." };
  }
  const allowedEmails = (env.EDUPAY_NOTIFY_ALLOWED_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (!allowedEmails.length || !allowedEmails.every((e) => EMAIL_RE.test(e))) {
    return { ok: false, reason: "misconfigured", detail: "EDUPAY_NOTIFY_ALLOWED_EMAILS debe traer al menos un correo de cuenta de servicio válido." };
  }
  return { ok: true, config: { audience, allowedEmails } };
}

function positiveMinutes(raw: string | undefined): number | null {
  if (raw === undefined || raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function staleMinutes(env: NodeJS.ProcessEnv = process.env): number {
  return positiveMinutes(env.SYNC_STALE_MINUTES) ?? 60;
}

/** `null` = no bloquear la generación de cargos. */
export function blockStaleMinutes(env: NodeJS.ProcessEnv = process.env): number | null {
  return positiveMinutes(env.SYNC_BLOCK_STALE_MINUTES);
}
