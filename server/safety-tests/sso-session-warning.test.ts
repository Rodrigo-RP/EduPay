import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Aviso previo al cierre por inactividad de la sesión iniciada desde el Dashboard: 2 min antes de que venza
 * (por 1 h sin uso o porque el token está por vencer) se muestra una cuenta regresiva.
 *
 * - Solo el botón "Continuar" extiende la sesión mientras el aviso está visible (el movimiento incidental del ratón no).
 * - La actividad real en otra pestaña (token renovado + marca de uso) retira el aviso.
 * - Si la renovación falla, el aviso se queda y la sesión termina en su hora.
 *
 * WA-01..02: funciones puras. WA-03..09: el vigilante con reloj simulado y `window`/`localStorage`/`fetch` simulados.
 */
const DASHBOARD = "https://dashboard.escuela.test/";
const MIN = 60_000;
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const ssoToken = (expInSeconds: number) =>
  `${b64({ alg: "HS256" })}.${b64({ sso: true, type: "guardian", exp: Math.floor(Date.now() / 1000) + expInSeconds })}.firma`;

let store: Map<string, string>;
let replace: ReturnType<typeof vi.fn>;
let listeners: Map<string, Array<(e: any) => void>>;
let fetchMock: ReturnType<typeof vi.fn>;
let T0: number;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-22T15:00:00Z") });
  T0 = Date.now();
  store = new Map();
  replace = vi.fn();
  listeners = new Map();
  fetchMock = vi.fn();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => { store.set(k, String(v)); },
    removeItem: (k: string) => { store.delete(k); },
  });
  vi.stubGlobal("window", {
    location: { replace, assign: vi.fn(), href: "https://edupay.test/" },
    addEventListener: (type: string, fn: (e: any) => void) => { listeners.set(type, [...(listeners.get(type) ?? []), fn]); },
    removeEventListener: (type: string, fn: (e: any) => void) => { listeners.set(type, (listeners.get(type) ?? []).filter((f) => f !== fn)); },
    setTimeout: (...a: Parameters<typeof setTimeout>) => setTimeout(...a),
    clearTimeout: (id: any) => clearTimeout(id),
    setInterval: (...a: Parameters<typeof setInterval>) => setInterval(...a),
    clearInterval: (id: any) => clearInterval(id),
  });
  vi.stubGlobal("fetch", fetchMock);
  vi.resetModules();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const load = () => import("../../client/src/lib/sso-session");
const fire = (type: string, event: unknown = {}) => (listeners.get(type) ?? []).forEach((fn) => fn(event));
const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const renewOk = () => fetchMock.mockImplementation(async () => ({ ok: true, status: 200, json: async () => ({ token: ssoToken(3600) }) }));

/** Sesión SSO recién abierta: token de 1 h, última actividad ahora, URL del Dashboard guardada. */
function openSession(opts: { tokenExpInSeconds?: number; lastActivityAgoMs?: number } = {}) {
  store.set("sso_dashboard_url", DASHBOARD);
  store.set("auth_token", ssoToken(opts.tokenExpInSeconds ?? 3600));
  store.set("sso_last_activity", String(T0 - (opts.lastActivityAgoMs ?? 0)));
}

describe("funciones puras", () => {
  it("WA-01: el vencimiento es lo primero que ocurra entre 1 h sin uso y el vencimiento del token", async () => {
    const { idleDeadlineMs, SSO_IDLE_MS } = await load();
    expect(idleDeadlineMs(1_000, null)).toBe(1_000 + SSO_IDLE_MS);
    expect(idleDeadlineMs(1_000, (1_000 + SSO_IDLE_MS) / 1000 + 600)).toBe(1_000 + SSO_IDLE_MS);
    expect(idleDeadlineMs(1_000, (1_000 + 30 * MIN) / 1000)).toBe(1_000 + 30 * MIN);
  });

  it("WA-02: el aviso aparece en los últimos 2 min y no antes ni después del vencimiento", async () => {
    const { warningMsLeft, SSO_WARNING_MS } = await load();
    expect(SSO_WARNING_MS).toBe(2 * MIN);
    const deadline = 10 * MIN;
    expect(warningMsLeft(deadline, deadline - 2 * MIN - 1)).toBeNull();
    expect(warningMsLeft(deadline, deadline - 2 * MIN)).toBe(2 * MIN);
    expect(warningMsLeft(deadline, deadline - 1)).toBe(1);
    expect(warningMsLeft(deadline, deadline)).toBeNull();
    expect(warningMsLeft(deadline, deadline + 1)).toBeNull();
  });
});

describe("vigilante con aviso previo", () => {
  it("WA-03: sin uso, avisa a los 58 min con el vencimiento exacto y cierra a la hora regresando al Dashboard", async () => {
    openSession();
    const { startSsoSessionKeeper, subscribeSsoWarning, getSsoWarningDeadline } = await load();
    const seen: Array<number | null> = [];
    subscribeSsoWarning(() => seen.push(getSsoWarningDeadline()));
    const stop = startSsoSessionKeeper();

    await advance(57 * MIN);
    expect(getSsoWarningDeadline()).toBeNull();
    await advance(1 * MIN + 2_000);
    expect(getSsoWarningDeadline()).toBe(T0 + 60 * MIN);
    expect(seen).toContain(T0 + 60 * MIN);
    expect(replace).not.toHaveBeenCalled();

    await advance(2 * MIN);
    expect(replace).toHaveBeenCalledWith(DASHBOARD);
    expect(getSsoWarningDeadline()).toBeNull();
    stop();
  });

  it("WA-04: 'Continuar' extiende la sesión: renueva el token, retira el aviso y reinicia la hora de inactividad", async () => {
    openSession();
    renewOk();
    const { startSsoSessionKeeper, getSsoWarningDeadline, extendSsoSession } = await load();
    const stop = startSsoSessionKeeper();
    await advance(59 * MIN);
    expect(getSsoWarningDeadline()).not.toBeNull();

    expect(await extendSsoSession()).toBe("renewed");
    expect(String(fetchMock.mock.calls[0][0])).toContain("/api/auth/sso/renew");
    expect(getSsoWarningDeadline()).toBeNull();

    await advance(56 * MIN);
    expect(getSsoWarningDeadline()).toBeNull();
    expect(replace).not.toHaveBeenCalled();
    await advance(3 * MIN);
    expect(getSsoWarningDeadline()).not.toBeNull();
    stop();
  });

  it("WA-05: con el aviso visible, el movimiento del ratón no extiende la sesión (solo el botón)", async () => {
    openSession();
    const { startSsoSessionKeeper, getSsoWarningDeadline } = await load();
    const stop = startSsoSessionKeeper();
    await advance(59 * MIN);
    const deadline = getSsoWarningDeadline();
    expect(deadline).toBe(T0 + 60 * MIN);

    fire("mousemove"); fire("keydown"); fire("click");
    await advance(15_000);
    expect(getSsoWarningDeadline()).toBe(deadline);
    await advance(1 * MIN + 1_000);
    expect(replace).toHaveBeenCalledWith(DASHBOARD);
    stop();
  });

  it("WA-06: la actividad real en otra pestaña (marca de uso y token renovados) retira el aviso", async () => {
    openSession();
    const { startSsoSessionKeeper, getSsoWarningDeadline } = await load();
    const stop = startSsoSessionKeeper();
    await advance(59 * MIN);
    expect(getSsoWarningDeadline()).not.toBeNull();

    store.set("auth_token", ssoToken(3600));
    store.set("sso_last_activity", String(Date.now()));
    fire("storage", { key: "sso_last_activity", newValue: String(Date.now()) });
    await advance(1_000);
    expect(getSsoWarningDeadline()).toBeNull();
    expect(replace).not.toHaveBeenCalled();
    stop();
  });

  it("WA-07: si la renovación falla (red caída) el aviso se queda y la sesión termina en su hora", async () => {
    openSession();
    fetchMock.mockRejectedValue(new Error("sin red"));
    const { startSsoSessionKeeper, getSsoWarningDeadline, extendSsoSession } = await load();
    const stop = startSsoSessionKeeper();
    await advance(59 * MIN);

    expect(await extendSsoSession()).toBe("error");
    expect(getSsoWarningDeadline()).not.toBeNull();
    expect(replace).not.toHaveBeenCalled();
    await advance(1 * MIN + 2_000);
    expect(replace).toHaveBeenCalledWith(DASHBOARD);
    stop();
  });

  it("WA-08: si el token vence antes de la hora de inactividad, el aviso cuenta hasta el vencimiento del token", async () => {
    // Última actividad hace 10 min (sin renovación automática) y token que vence en 30 min.
    openSession({ tokenExpInSeconds: 30 * 60, lastActivityAgoMs: 10 * MIN });
    const { startSsoSessionKeeper, getSsoWarningDeadline } = await load();
    const stop = startSsoSessionKeeper();
    await advance(27 * MIN);
    expect(getSsoWarningDeadline()).toBeNull();
    await advance(1 * MIN + 2_000);
    expect(getSsoWarningDeadline()).toBe(T0 + 30 * MIN);
    await advance(2 * MIN);
    expect(replace).toHaveBeenCalledWith(DASHBOARD);
    stop();
  });

  it("WA-09: con uso normal nunca aparece el aviso (el uso renueva el token y reinicia la cuenta)", async () => {
    openSession();
    renewOk();
    const { startSsoSessionKeeper, getSsoWarningDeadline } = await load();
    const stop = startSsoSessionKeeper();
    for (let i = 0; i < 12; i++) {
      await advance(10 * MIN);
      fire("mousemove");
      await advance(15_000);
      expect(getSsoWarningDeadline()).toBeNull();
    }
    expect(replace).not.toHaveBeenCalled();
    stop();
  });

  it("detener el vigilante retira el aviso y los temporizadores", async () => {
    openSession();
    const { startSsoSessionKeeper, getSsoWarningDeadline } = await load();
    const stop = startSsoSessionKeeper();
    await advance(59 * MIN);
    expect(getSsoWarningDeadline()).not.toBeNull();
    stop();
    expect(getSsoWarningDeadline()).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });
});
