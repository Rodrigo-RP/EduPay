import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Cuando una sesión iniciada desde el Dashboard termina (1 h sin uso, tope, baja, otra pestaña), la persona regresa al
 * Dashboard y nunca cae en el inicio de sesión de EduPay. Se prueba con `window`, `localStorage` y `fetch` simulados.
 *
 * SR-01..04: endSsoSession elige el destino (URL guardada al entrar > configuración del servidor > raíz como último recurso).
 * SR-05..06: el vigilante reacciona cuando otra pestaña cierra la sesión.
 * SR-07: una pestaña que vivió una sesión del Dashboard lo recuerda aunque pierda el token.
 * SR-08..09: createAuthenticatedRequest no usa /api/auth/refresh con un token SSO y regresa al Dashboard.
 */
const DASHBOARD = "https://dashboard.escuela.test/";
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const tokenWith = (payload: Record<string, unknown>) => `${b64({ alg: "HS256" })}.${b64(payload)}.firma`;
const ssoToken = (expOffsetSeconds = 3000) => tokenWith({ sso: true, exp: Date.now() / 1000 + expOffsetSeconds });

let store: Map<string, string>;
let replace: ReturnType<typeof vi.fn>;
let listeners: Map<string, Array<(e: any) => void>>;
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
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

const loadSession = () => import("../../client/src/lib/sso-session");
const fire = (type: string, event: unknown) => (listeners.get(type) ?? []).forEach((fn) => fn(event));

describe("endSsoSession: destino", () => {
  it("SR-01: con la URL del Dashboard guardada regresa de inmediato, sin red, y limpia la sesión", async () => {
    store.set("sso_dashboard_url", DASHBOARD);
    store.set("auth_token", ssoToken()); store.set("auth_type", "user"); store.set("auth_user", "{}"); store.set("sso_last_activity", "1");
    fetchMock.mockRejectedValue(new Error("sin red"));
    const { endSsoSession } = await loadSession();
    await endSsoSession();
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith(DASHBOARD);
    expect(fetchMock).not.toHaveBeenCalled();
    for (const key of ["auth_token", "auth_type", "auth_user", "sso_last_activity"]) expect(store.has(key)).toBe(false);
    expect(store.get("sso_dashboard_url")).toBe(DASHBOARD);
  });

  it("SR-02: sin URL guardada usa la configuración del servidor", async () => {
    fetchMock.mockResolvedValue({ json: async () => ({ enabled: true, dashboard_url: DASHBOARD }) });
    const { endSsoSession } = await loadSession();
    await endSsoSession();
    expect(replace).toHaveBeenCalledWith(DASHBOARD);
  });

  it("SR-03: una URL de configuración que no es http(s) se descarta", async () => {
    fetchMock.mockResolvedValue({ json: async () => ({ enabled: true, dashboard_url: "javascript:alert(1)" }) });
    const { endSsoSession } = await loadSession();
    await endSsoSession();
    expect(replace).toHaveBeenCalledWith("/");
  });

  it("SR-04: si la configuración no responde, se corta a los 4 s en lugar de quedar colgada", async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation((_url: string, init: { signal: AbortSignal }) =>
      new Promise((_resolve, reject) => init.signal.addEventListener("abort", () => reject(new Error("abortada")))));
    const { endSsoSession } = await loadSession();
    const done = endSsoSession();
    await vi.advanceTimersByTimeAsync(4001);
    await done;
    expect(replace).toHaveBeenCalledWith("/");
  });

  it("solo navega una vez aunque varias peticiones fallen a la vez", async () => {
    store.set("sso_dashboard_url", DASHBOARD);
    const { endSsoSession } = await loadSession();
    await Promise.all([endSsoSession(), endSsoSession(), endSsoSession()]);
    expect(replace).toHaveBeenCalledTimes(1);
  });
});

describe("vigilante de sesión entre pestañas", () => {
  it("SR-05: si otra pestaña cierra la sesión (auth_token se borra) esta regresa al Dashboard", async () => {
    store.set("sso_dashboard_url", DASHBOARD);
    store.set("auth_token", ssoToken()); store.set("sso_last_activity", String(Date.now()));
    const { startSsoSessionKeeper } = await loadSession();
    const stop = startSsoSessionKeeper();
    expect(replace).not.toHaveBeenCalled();
    fire("storage", { key: "auth_token", newValue: null });
    await Promise.resolve();
    expect(replace).toHaveBeenCalledWith(DASHBOARD);
    stop();
  });

  it("SR-06: una renovación de token en otra pestaña no cierra esta", async () => {
    store.set("sso_dashboard_url", DASHBOARD);
    store.set("auth_token", ssoToken()); store.set("sso_last_activity", String(Date.now()));
    const { startSsoSessionKeeper } = await loadSession();
    const stop = startSsoSessionKeeper();
    fire("storage", { key: "auth_token", newValue: ssoToken(3500) });
    fire("storage", { key: "otra_clave", newValue: null });
    await Promise.resolve();
    expect(replace).not.toHaveBeenCalled();
    stop();
    expect(listeners.get("storage")).toEqual([]);
  });

  it("SR-07: la pestaña recuerda que vivió una sesión del Dashboard; una sesión normal no", async () => {
    const normal = await loadSession();
    store.set("auth_token", tokenWith({ id: 1 }));
    normal.startSsoSessionKeeper();
    expect(normal.wasSsoSession()).toBe(false);

    vi.resetModules();
    store.set("auth_token", ssoToken()); store.set("sso_last_activity", String(Date.now()));
    const sso = await loadSession();
    expect(sso.wasSsoSession()).toBe(false);
    const stop = sso.startSsoSessionKeeper();
    expect(sso.wasSsoSession()).toBe(true);
    stop();
  });
});

describe("createAuthenticatedRequest con una sesión del Dashboard", () => {
  it("SR-08: token SSO vencido: no llama a /api/auth/refresh y regresa al Dashboard", async () => {
    store.set("sso_dashboard_url", DASHBOARD);
    store.set("auth_token", ssoToken(-60));
    const { createAuthenticatedRequest } = await import("../../client/src/lib/authUtils");
    await expect(createAuthenticatedRequest("/api/import/data/becas/asignaciones")).rejects.toThrow("Sesión expirada");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalledWith(DASHBOARD);
    expect(store.has("auth_token")).toBe(false);
  });

  it("SR-09: un 401 con token SSO vigente regresa al Dashboard sin intentar refrescar; un 403 se devuelve tal cual", async () => {
    store.set("sso_dashboard_url", DASHBOARD);
    store.set("auth_token", ssoToken());
    const { createAuthenticatedRequest } = await import("../../client/src/lib/authUtils");

    fetchMock.mockResolvedValueOnce({ status: 403, ok: false });
    const forbidden = await createAuthenticatedRequest("/api/algo");
    expect(forbidden.status).toBe(403);
    expect(replace).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockResolvedValueOnce({ status: 401, ok: false });
    await expect(createAuthenticatedRequest("/api/algo")).rejects.toThrow("Sesión expirada");
    expect(replace).toHaveBeenCalledWith(DASHBOARD);
    expect(fetchMock.mock.calls.every(([url]) => !String(url).includes("/api/auth/refresh"))).toBe(true);
  });

  it("una sesión que no es del Dashboard sigue usando el refresco de siempre", async () => {
    store.set("auth_token", tokenWith({ id: 1, exp: Date.now() / 1000 - 60 }));
    fetchMock.mockResolvedValue({ ok: false, status: 401, json: async () => ({}) });
    const { createAuthenticatedRequest } = await import("../../client/src/lib/authUtils");
    await expect(createAuthenticatedRequest("/api/algo")).rejects.toThrow("Sesión expirada");
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/api/auth/refresh"))).toBe(true);
    expect(replace).not.toHaveBeenCalled();
  });
});
