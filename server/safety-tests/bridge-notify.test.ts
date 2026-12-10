/**
 * BN-01 a BN-31: aviso del Dashboard (verificación OIDC, endpoint, coalescedor, frescura y espera del candado).
 * Sin base de datos ni red: llaves RSA generadas en la prueba, JWKS y consultas simuladas.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { generateKeyPairSync, createSign } from "node:crypto";
import express from "express";
import type { AddressInfo } from "node:net";

vi.mock("../audit-retry", () => ({
  enqueueAuditLog: vi.fn(),
  auditLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock("../db", () => ({ pool: { query: vi.fn(), connect: vi.fn() } }));

import { createOidcVerifier, OidcError } from "../lib/bridge-notify/oidc";
import { loadBridgeNotifyConfig, staleMinutes, blockStaleMinutes } from "../lib/bridge-notify/config";
import { createCoalescer } from "../lib/bridge-notify/coalescer";
import { getSyncFreshness, syncBlockReason } from "../lib/bridge-notify/freshness";
import { registerBridgeNotifyRoute, extractIdEscuela, extractPublishTimeMs, NOTIFY_PATH } from "../routes/bridge-notify";
import { runFirebaseSync, SyncBusyError, SyncGuardError } from "../lib/firebase-bridge-sync";
import { BridgeError } from "../lib/firebase-bridge-client";
import type { BridgePayload } from "../lib/firebase-bridge-plan";

const AUD = "https://edupay.example.test/api/internal/bridge/notify";
const SA = "edupay-notify@proyecto.iam.gserviceaccount.com";
const KID = "kid-1";
const NOW = 1_800_000_000_000;

const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: KID, alg: "RS256", use: "sig" };
const other = generateKeyPairSync("rsa", { modulusLength: 2048 });

const b64 = (v: unknown) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");
function token(claims: Record<string, unknown> = {}, opts: { key?: typeof privateKey; header?: Record<string, unknown> } = {}) {
  const header = b64({ alg: "RS256", typ: "JWT", kid: KID, ...opts.header });
  const iat = Math.floor(NOW / 1000);
  const body = b64({ iss: "https://accounts.google.com", aud: AUD, email: SA, email_verified: true, sub: "123", iat, exp: iat + 3600, ...claims });
  const sig = createSign("RSA-SHA256").update(`${header}.${body}`).sign(opts.key ?? privateKey).toString("base64url");
  return `${header}.${body}.${sig}`;
}
const jwksFetch = () => vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ keys: [jwk] }), headers: { get: () => "public, max-age=3600" } }));
const verifier = (fetchImpl = jwksFetch(), emails = [SA]) => createOidcVerifier({ audience: AUD, allowedEmails: emails, fetchImpl, now: () => NOW });
const bearer = (t: string) => `Bearer ${t}`;

describe("Verificación del token OIDC de Google", () => {
  it("BN-01: acepta un token válido de una cuenta autorizada", async () => {
    await expect(verifier()(bearer(token()))).resolves.toMatchObject({ email: SA });
  });
  it("BN-02: rechaza un token sin encabezado Authorization o mal formado", async () => {
    await expect(verifier()(undefined)).rejects.toThrow(OidcError);
    await expect(verifier()("Token abc")).rejects.toThrow(OidcError);
    await expect(verifier()("Bearer a.b")).rejects.toThrow(OidcError);
  });
  it("BN-03: rechaza una firma de otra llave", async () => {
    await expect(verifier()(bearer(token({}, { key: other.privateKey })))).rejects.toThrow(/firma/);
  });
  it("BN-04: rechaza una audiencia distinta", async () => {
    await expect(verifier()(bearer(token({ aud: "https://otro.example/api/internal/bridge/notify" })))).rejects.toThrow(/audiencia/);
  });
  it("BN-05: rechaza un emisor que no es Google", async () => {
    await expect(verifier()(bearer(token({ iss: "https://evil.example" })))).rejects.toThrow(/Google/);
  });
  it("BN-06: rechaza un token vencido y uno de fecha futura", async () => {
    const iat = Math.floor(NOW / 1000);
    await expect(verifier()(bearer(token({ iat: iat - 7200, exp: iat - 3600 })))).rejects.toThrow(/venci/);
    await expect(verifier()(bearer(token({ iat: iat + 3600, exp: iat + 7200 })))).rejects.toThrow(/futura/);
  });
  it("BN-07: rechaza un correo no verificado o fuera de la lista", async () => {
    await expect(verifier()(bearer(token({ email_verified: false })))).rejects.toThrow(/verificado/);
    await expect(verifier()(bearer(token({ email: "intruso@proyecto.iam.gserviceaccount.com" })))).rejects.toThrow(/autorizada/);
  });
  it("BN-08: rechaza un algoritmo distinto de RS256 (p. ej. alg=none) y una llave desconocida", async () => {
    await expect(verifier()(bearer(token({}, { header: { alg: "none" } })))).rejects.toThrow(/RS256/);
    await expect(verifier()(bearer(token({}, { header: { kid: "otro" } })))).rejects.toThrow(/llave desconocida/);
  });
  it("BN-09: guarda en caché las llaves de Google y no las pide en cada aviso", async () => {
    const f = jwksFetch();
    const v = verifier(f);
    await v(bearer(token()));
    await v(bearer(token()));
    expect(f).toHaveBeenCalledTimes(1);
  });
  it("BN-10: un kid desconocido no provoca una descarga por cada intento (enfriamiento)", async () => {
    const f = jwksFetch();
    const v = verifier(f);
    for (let i = 0; i < 5; i++) await v(bearer(token({}, { header: { kid: "x" } }))).catch(() => {});
    expect(f.mock.calls.length).toBeLessThanOrEqual(2);
  });
});

describe("Configuración del aviso (apagado por defecto)", () => {
  it("BN-11: sin EDUPAY_NOTIFY_ENABLED está apagado", () => {
    expect(loadBridgeNotifyConfig({})).toEqual({ ok: false, reason: "disabled" });
  });
  it("BN-12: encendido exige audiencia https sin parámetros y al menos un correo válido", () => {
    expect(loadBridgeNotifyConfig({ EDUPAY_NOTIFY_ENABLED: "true", EDUPAY_NOTIFY_AUDIENCE: "http://x.test/a", EDUPAY_NOTIFY_ALLOWED_EMAILS: SA })).toMatchObject({ ok: false, reason: "misconfigured" });
    expect(loadBridgeNotifyConfig({ EDUPAY_NOTIFY_ENABLED: "true", EDUPAY_NOTIFY_AUDIENCE: `${AUD}?x=1`, EDUPAY_NOTIFY_ALLOWED_EMAILS: SA })).toMatchObject({ ok: false, reason: "misconfigured" });
    expect(loadBridgeNotifyConfig({ EDUPAY_NOTIFY_ENABLED: "true", EDUPAY_NOTIFY_AUDIENCE: AUD, EDUPAY_NOTIFY_ALLOWED_EMAILS: "no-es-correo" })).toMatchObject({ ok: false, reason: "misconfigured" });
    expect(loadBridgeNotifyConfig({ EDUPAY_NOTIFY_ENABLED: "true", EDUPAY_NOTIFY_AUDIENCE: AUD, EDUPAY_NOTIFY_ALLOWED_EMAILS: `${SA}, otra@p.iam.gserviceaccount.com` }))
      .toEqual({ ok: true, config: { audience: AUD, allowedEmails: [SA, "otra@p.iam.gserviceaccount.com"] } });
  });
  it("BN-13: umbrales de frescura: 60 min por defecto y el bloqueo apagado salvo que se defina", () => {
    expect(staleMinutes({})).toBe(60);
    expect(staleMinutes({ SYNC_STALE_MINUTES: "30" })).toBe(30);
    expect(staleMinutes({ SYNC_STALE_MINUTES: "abc" })).toBe(60);
    expect(blockStaleMinutes({})).toBeNull();
    expect(blockStaleMinutes({ SYNC_BLOCK_STALE_MINUTES: "45" })).toBe(45);
    expect(blockStaleMinutes({ SYNC_BLOCK_STALE_MINUTES: "0" })).toBeNull();
  });
});

describe("Coalescedor de avisos", () => {
  it("BN-14: los avisos que llegan durante una corrida provocan UNA corrida posterior, y todos reciben su resultado", async () => {
    let release!: () => void;
    let calls = 0;
    const run = createCoalescer<number>(async () => {
      calls += 1;
      if (calls === 1) await new Promise<void>((r) => { release = r; });
      return calls;
    });
    const first = run("1|ESC");
    await Promise.resolve();
    const rest = [run("1|ESC"), run("1|ESC"), run("1|ESC")];
    release();
    const results = await Promise.all([first, ...rest]);
    expect(calls).toBe(2);
    expect(results).toEqual([2, 2, 2, 2]);
  });
  it("BN-15: escuelas distintas no se mezclan y, tras terminar, un aviso nuevo corre de nuevo", async () => {
    const run = vi.fn(async (k: string) => k);
    const c = createCoalescer(run);
    await Promise.all([c("1|A"), c("2|B")]);
    await c("1|A");
    expect(run).toHaveBeenCalledTimes(3);
  });
  it("BN-16: si la corrida falla, todos los avisos esperando reciben el error (Pub/Sub reintentará)", async () => {
    const c = createCoalescer<number>(async () => { throw new Error("boom"); });
    const a = c("1|A");
    const b = c("1|A");
    await expect(a).rejects.toThrow("boom");
    await expect(b).rejects.toThrow("boom");
    await expect(c("1|A")).rejects.toThrow("boom");
  });
});

describe("Frescura de los datos", () => {
  const dbWith = (rows: any[]) => ({ query: vi.fn(async () => ({ rows })) });
  it("BN-17: sin registros, estado sin_datos", async () => {
    expect((await getSyncFreshness(dbWith([]), 1, {})).estado).toBe("sin_datos");
  });
  it("BN-18: al día, desactualizado y abortado según la bitácora", async () => {
    const ok = (min: number) => ({ action: "firebase_bridge.sync", at: new Date().toISOString(), minutos: min });
    expect((await getSyncFreshness(dbWith([ok(5)]), 1, {})).estado).toBe("al_dia");
    expect((await getSyncFreshness(dbWith([ok(90)]), 1, {})).estado).toBe("desactualizado");
    const antes = new Date(Date.now() - 3600_000).toISOString();
    const ahora = new Date().toISOString();
    expect((await getSyncFreshness(dbWith([{ action: "firebase_bridge.sync", at: antes, minutos: 60 }, { action: "firebase_bridge.sync_aborted", at: ahora, minutos: 0 }]), 1, {})).estado).toBe("abortado");
    // Un aborto viejo y una corrida exitosa posterior: ya no está abortado.
    expect((await getSyncFreshness(dbWith([{ action: "firebase_bridge.sync", at: ahora, minutos: 1 }, { action: "firebase_bridge.sync_aborted", at: antes, minutos: 60 }]), 1, {})).estado).toBe("al_dia");
  });
  it("BN-19: el bloqueo de cargos está apagado por defecto y, encendido, bloquea abortado, sin datos y vencido", async () => {
    const ok = (min: number) => [{ action: "firebase_bridge.sync", at: new Date().toISOString(), minutos: min }];
    expect(await syncBlockReason(dbWith([]), 1, {})).toBeNull();
    const env = { SYNC_BLOCK_STALE_MINUTES: "30" };
    expect(await syncBlockReason(dbWith(ok(10)), 1, env)).toBeNull();
    expect(await syncBlockReason(dbWith(ok(45)), 1, env)).toMatch(/30 minutos/);
    expect(await syncBlockReason(dbWith([]), 1, env)).toMatch(/Todavía no hay/);
    expect(await syncBlockReason(dbWith([...ok(1), { action: "firebase_bridge.sync_aborted", at: new Date(Date.now() + 1000).toISOString(), minutos: 0 }]), 1, env)).toMatch(/abortada/);
  });
});

describe("Lectura del aviso (Pub/Sub y respaldo)", () => {
  it("BN-20: extrae la escuela del sobre de Pub/Sub y del cuerpo directo; rechaza claves raras", () => {
    const data = Buffer.from(JSON.stringify({ idEscuela: "ESC_1" })).toString("base64");
    expect(extractIdEscuela({ message: { data } })).toBe("ESC_1");
    expect(extractIdEscuela({ idEscuela: "ESC-2" })).toBe("ESC-2");
    expect(extractIdEscuela({ idEscuela: "../../etc" })).toBeNull();
    expect(extractIdEscuela({ idEscuela: "x".repeat(65) })).toBeNull();
    expect(extractIdEscuela({ message: { data: "no-es-base64-json" } })).toBeNull();
    expect(extractIdEscuela(null)).toBeNull();
  });
});

describe("Endpoint POST /api/internal/bridge/notify", () => {
  const ENV_ON = { EDUPAY_NOTIFY_ENABLED: "true", EDUPAY_NOTIFY_AUDIENCE: AUD, EDUPAY_NOTIFY_ALLOWED_EMAILS: SA } as NodeJS.ProcessEnv;
  const okResult = { applied: true, report: {} as any };

  async function call(env: NodeJS.ProcessEnv, deps: Record<string, unknown>, opts: { auth?: string | null; body?: unknown } = {}) {
    const app = express();
    app.use(express.json());
    registerBridgeNotifyRoute(app, deps as any, env);
    const server = app.listen(0);
    try {
      const { port } = server.address() as AddressInfo;
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (opts.auth !== null) headers.authorization = opts.auth ?? "Bearer ok";
      const res = await fetch(`http://127.0.0.1:${port}${NOTIFY_PATH}`, { method: "POST", headers, body: JSON.stringify(opts.body ?? { idEscuela: "ESC1" }) });
      return { status: res.status, body: await res.text() };
    } finally {
      server.close();
    }
  }
  const good = () => ({
    verifyBearer: vi.fn(async () => ({ email: SA, subject: "1" })),
    findTenant: vi.fn(async () => 7),
    sync: vi.fn(async () => okResult),
    recordAbort: vi.fn(async () => {}),
  });

  beforeEach(() => vi.clearAllMocks());

  it("BN-21: apagado por defecto responde 404 sin tocar nada; mal configurado, 503", async () => {
    const d = good();
    expect((await call({}, d)).status).toBe(404);
    expect(d.verifyBearer).not.toHaveBeenCalled();
    expect((await call({ EDUPAY_NOTIFY_ENABLED: "true" }, d)).status).toBe(503);
    expect(d.sync).not.toHaveBeenCalled();
  });
  it("BN-22: un token inválido responde 401 y no consulta escuelas ni sincroniza", async () => {
    const d = { ...good(), verifyBearer: vi.fn(async () => { throw new OidcError("no"); }) };
    const r = await call(ENV_ON, d);
    expect(r.status).toBe(401);
    expect(d.findTenant).not.toHaveBeenCalled();
    expect(d.sync).not.toHaveBeenCalled();
  });
  it("BN-23: aviso válido sincroniza la escuela correcta; mensaje mal formado o escuela desconocida se confirman sin sincronizar", async () => {
    const d = good();
    const r = await call(ENV_ON, d);
    expect(r.status).toBe(200);
    expect(d.sync).toHaveBeenCalledWith(7, "ESC1");
    const bad = good();
    expect((await call(ENV_ON, bad, { body: { idEscuela: "../x" } })).status).toBe(204);
    expect(bad.sync).not.toHaveBeenCalled();
    const unknown = { ...good(), findTenant: vi.fn(async () => null) };
    expect((await call(ENV_ON, unknown)).status).toBe(204);
    expect(unknown.sync).not.toHaveBeenCalled();
  });
  it("BN-24: candado ocupado o puente caído piden reintento (503); un error inesperado es 500", async () => {
    expect((await call(ENV_ON, { ...good(), sync: vi.fn(async () => { throw new SyncBusyError(); }) })).status).toBe(503);
    expect((await call(ENV_ON, { ...good(), sync: vi.fn(async () => { throw new BridgeError("http", "caído"); }) })).status).toBe(503);
    expect((await call(ENV_ON, { ...good(), sync: vi.fn(async () => { throw new Error("raro"); }) })).status).toBe(500);
    expect((await call(ENV_ON, { ...good(), findTenant: vi.fn(async () => { throw new Error("db"); }) })).status).toBe(503);
  });
  it("BN-25: al superar los límites de seguridad confirma el aviso, registra el aborto y deja la línea [sync:abortado]", async () => {
    const guards = { ok: false, violations: ["20 alumnos pasarían a baja"], studentsToBaja: 20, studentsBajaLimit: 5, usersToDeactivate: 0, usersDeactivationLimit: 2 };
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const d = { ...good(), sync: vi.fn(async () => { throw new SyncGuardError(guards); }) };
    const r = await call(ENV_ON, d);
    expect(r.status).toBe(200);
    expect(JSON.parse(r.body)).toMatchObject({ abortado: true });
    expect(d.recordAbort).toHaveBeenCalledWith(7, guards);
    expect(spy.mock.calls.some((c) => String(c[0]).startsWith("[sync:abortado]"))).toBe(true);
    spy.mockRestore();
  });
  it("BN-29: extrae la hora de publicación de Pub/Sub; ignora lo ilegible, lo ausente y lo muy futuro", () => {
    const now = Date.parse("2026-12-10T12:00:00Z");
    expect(extractPublishTimeMs({ message: { publishTime: "2026-12-10T11:59:30.123Z" } }, now)).toBe(Date.parse("2026-12-10T11:59:30.123Z"));
    expect(extractPublishTimeMs({ message: { publish_time: "2026-12-10T11:59:30Z" } }, now)).toBe(Date.parse("2026-12-10T11:59:30Z"));
    expect(extractPublishTimeMs({ idEscuela: "ESC1" }, now)).toBeNull();
    expect(extractPublishTimeMs({ message: { publishTime: "no es fecha" } }, now)).toBeNull();
    expect(extractPublishTimeMs({ message: { publishTime: "2027-01-01T00:00:00Z" } }, now)).toBeNull();
    expect(extractPublishTimeMs(null, now)).toBeNull();
  });
  const envelope = (publishTime: string) => ({
    message: { data: Buffer.from(JSON.stringify({ idEscuela: "ESC1" })).toString("base64"), publishTime },
  });
  const withReport = (generadoEn: string) => ({ ...good(), sync: vi.fn(async () => ({ applied: true, report: { generadoEn } as any })) });
  it("BN-30: si la foto del puente es anterior al aviso de Pub/Sub, pide reintento (503) con Retry-After", async () => {
    const d = withReport("2026-12-10T11:59:00.000Z");
    const r = await call(ENV_ON, d, { body: envelope("2026-12-10T11:59:30.000Z") });
    expect(r.status).toBe(503);
    expect(d.sync).toHaveBeenCalledTimes(1);
  });
  it("BN-31: si la foto es posterior al aviso, o el aviso no trae hora (respaldo), confirma con 200", async () => {
    expect((await call(ENV_ON, withReport("2026-12-10T11:59:31.000Z"), { body: envelope("2026-12-10T11:59:30.000Z") })).status).toBe(200);
    expect((await call(ENV_ON, withReport("2020-01-01T00:00:00.000Z"))).status).toBe(200);
    expect((await call(ENV_ON, good())).status).toBe(200); // reporte sin generadoEn: no se puede juzgar, no se bloquea
  });
  it("BN-26: la corrida por aviso nunca permite cambios masivos", () => {
    const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../routes/bridge-notify.ts"), "utf8");
    expect(src).toMatch(/allowMassChanges: false/);
    expect(src).not.toMatch(/allowMassChanges: true/);
  });
});

describe("Espera del candado en la sincronización", () => {
  const payload = { generadoEn: "2026-12-10T00:00:00Z", escuelas: ["ESC1"], alumnos: [], tutores: [], vinculos: [] } as unknown as BridgePayload;
  function fakeDb(lockResults: boolean[]) {
    const locks = [...lockResults];
    const queries: string[] = [];
    const client = {
      query: vi.fn(async (sql: string) => {
        queries.push(sql.trim().split(/\s+/).slice(0, 3).join(" "));
        if (/pg_try_advisory_xact_lock/.test(sql)) return { rows: [{ locked: locks.length ? locks.shift() : false }] };
        if (/^\s*(BEGIN|ROLLBACK)/i.test(sql)) return { rows: [] };
        throw new Error("fin del escenario"); // primera consulta posterior al candado: la carga del estado local
      }),
      release: vi.fn(),
    };
    return { db: { connect: vi.fn(async () => client) } as any, client, queries };
  }
  it("BN-27: por defecto, con el candado ocupado se omite de inmediato (comportamiento de la corrida programada)", async () => {
    const { db, client } = fakeDb([false, true]);
    await expect(runFirebaseSync({ db, tenantId: 7, payload, apply: true })).rejects.toThrow(SyncBusyError);
    expect(client.query.mock.calls.filter((c) => /pg_try_advisory/.test(String(c[0])))).toHaveLength(1);
  });
  it("BN-28: con espera, reintenta el candado hasta obtenerlo y, si no llega a tiempo, se omite", async () => {
    const lockCalls = (c: ReturnType<typeof fakeDb>) => c.client.query.mock.calls.filter((x) => /pg_try_advisory/.test(String(x[0]))).length;
    const w = fakeDb([false, false, true]);
    await expect(runFirebaseSync({ db: w.db, tenantId: 7, payload, apply: true, waitForLockMs: 5000 })).rejects.toThrow(/fin del escenario/);
    expect(lockCalls(w)).toBe(3); // obtuvo el candado al tercer intento y siguió con la carga del estado
    const never = fakeDb([]);
    await expect(runFirebaseSync({ db: never.db, tenantId: 7, payload, apply: true, waitForLockMs: 600 })).rejects.toThrow(SyncBusyError);
    expect(lockCalls(never)).toBeGreaterThan(1);
  });
});
