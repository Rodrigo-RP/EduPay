/**
 * Sesión iniciada desde el Dashboard (SSO): se cierra tras 1 hora sin uso y regresa al Dashboard.
 *
 * - Cada token de EduPay vale 1 hora. Mientras la persona usa EduPay (mouse, teclado, toque o desplazamiento)
 *   se renueva en POST /api/auth/sso/renew. Sin uso, el token vence solo y no se puede revivir.
 * - El SSO no tiene tope de duración: una sesión en uso se renueva sin límite (solo rige el límite general de 8 h del personal).
 * - Las consultas automáticas en segundo plano NO cuentan como uso: solo la interacción de la persona.
 * - La última actividad se comparte entre pestañas por localStorage.
 * - Aviso previo: 2 min antes de que la sesión venza por inactividad se muestra una cuenta regresiva
 *   (componente SessionExpiryWarning). Con el aviso visible solo el botón "Continuar" extiende la sesión.
 * - Aviso del tope de 8 h del personal: 10 min antes se muestra un aviso no modal con cuenta regresiva. Ese tope no se
 *   puede extender (lo impone el servidor desde `session_started_at`), así que solo avisa para que se guarde el trabajo.
 */
import { storedDashboardUrl, safeDashboardUrl } from "./dashboard-link";

export const SSO_IDLE_MS = 60 * 60 * 1000;
/** El aviso de cierre aparece cuando faltan 2 min o menos para que la sesión venza. */
export const SSO_WARNING_MS = 2 * 60 * 1000;
/** Tope de la sesión del personal desde la entrada. Debe coincidir con STAFF_SESSION_SECONDS del servidor (lo verifica una prueba). */
export const SSO_STAFF_SESSION_MS = 8 * 60 * 60 * 1000;
/** El aviso del tope aparece cuando faltan 10 min o menos. */
export const SSO_CAP_WARNING_MS = 10 * 60 * 1000;
/** Se renueva cuando al token le quedan menos de 50 min (o sea, como mucho cada 10 min de uso). */
export const SSO_RENEW_BELOW_SECONDS = 50 * 60;
/** Solo se renueva si hubo uso en los últimos 5 min. */
export const SSO_RENEW_ACTIVITY_WINDOW_MS = 5 * 60 * 1000;
const ACTIVITY_WRITE_EVERY_MS = 10_000;
const TICK_MS = 30_000;
const ACTIVITY_KEY = "sso_last_activity";
const ACTIVITY_EVENTS = ["mousemove", "mousedown", "keydown", "touchstart", "scroll", "wheel", "click"] as const;

type TokenPayload = { sso?: boolean; exp?: number; type?: string; session_started_at?: number } | null;

export function decodeTokenPayload(token: string | null): TokenPayload {
  if (!token) return null;
  try {
    const part = token.split(".")[1];
    const json = atob(part.replace(/-/g, "+").replace(/_/g, "/"));
    return JSON.parse(json);
  } catch {
    return null;
  }
}

/** ¿El token guardado pertenece a una sesión iniciada desde el Dashboard? */
export function isSsoToken(token: string | null): boolean {
  return decodeTokenPayload(token)?.sso === true;
}

export function isSsoSession(): boolean {
  try { return isSsoToken(localStorage.getItem("auth_token")); } catch { return false; }
}

/** Segundos que le quedan al token; negativo si ya venció; null si no se puede leer. */
export function tokenRemainingSeconds(token: string | null, nowMs = Date.now()): number | null {
  const exp = decodeTokenPayload(token)?.exp;
  return typeof exp === "number" ? exp - nowMs / 1000 : null;
}

export function isIdle(lastActivityMs: number, nowMs = Date.now()): boolean {
  return nowMs - lastActivityMs >= SSO_IDLE_MS;
}

/** Momento en que la sesión vence sin uso: lo primero entre 1 h desde la última actividad y el vencimiento del token. */
export function idleDeadlineMs(lastActivityMs: number, tokenExpSeconds: number | null): number {
  const byIdle = lastActivityMs + SSO_IDLE_MS;
  return typeof tokenExpSeconds === "number" ? Math.min(byIdle, tokenExpSeconds * 1000) : byIdle;
}

/** Milisegundos que faltan si ya está en la ventana del aviso (los últimos 2 min); null si falta más o ya venció. */
export function warningMsLeft(deadlineMs: number, nowMs = Date.now()): number | null {
  const left = deadlineMs - nowMs;
  return left > 0 && left <= SSO_WARNING_MS ? left : null;
}

/** Momento en que el servidor corta la sesión del personal (8 h desde la entrada); null para tutores o si el token no lo trae. */
export function sessionCapDeadlineMs(payload: TokenPayload): number | null {
  const start = payload?.session_started_at;
  if (payload?.type !== "user" || typeof start !== "number" || !Number.isFinite(start)) return null;
  return start * 1000 + SSO_STAFF_SESSION_MS;
}

/** Milisegundos que faltan si ya está en la ventana del aviso del tope (los últimos 10 min); null si falta más o ya llegó. */
export function capNoticeMsLeft(capDeadlineMs: number, nowMs = Date.now()): number | null {
  const left = capDeadlineMs - nowMs;
  return left > 0 && left <= SSO_CAP_WARNING_MS ? left : null;
}

// Estado de los avisos para la interfaz. Aviso de inactividad: momento de vencimiento mientras esté visible (null si no).
// Aviso del tope de 8 h: momento del tope mientras esté en sus últimos 10 min (null si no).
let warningDeadline: number | null = null;
let capDeadline: number | null = null;
const warningListeners = new Set<() => void>();
function setWarning(deadline: number | null) {
  if (warningDeadline === deadline) return;
  warningDeadline = deadline;
  warningListeners.forEach((fn) => fn());
}
function setCapNotice(deadline: number | null) {
  if (capDeadline === deadline) return;
  capDeadline = deadline;
  warningListeners.forEach((fn) => fn());
}
export function getSsoWarningDeadline(): number | null {
  return warningDeadline;
}
export function getSsoCapDeadline(): number | null {
  return capDeadline;
}
export function subscribeSsoWarning(listener: () => void): () => void {
  warningListeners.add(listener);
  return () => { warningListeners.delete(listener); };
}

/** Renovar solo si hubo uso reciente y al token le queda poco. */
export function shouldRenew(remainingSeconds: number | null, lastActivityMs: number, nowMs = Date.now()): boolean {
  if (remainingSeconds === null || remainingSeconds <= 0) return false;
  if (nowMs - lastActivityMs > SSO_RENEW_ACTIVITY_WINDOW_MS) return false;
  return remainingSeconds < SSO_RENEW_BELOW_SECONDS;
}

function readLastActivity(): number {
  try {
    const raw = Number(localStorage.getItem(ACTIVITY_KEY));
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  } catch { return 0; }
}
function writeLastActivity(ms: number) {
  try { localStorage.setItem(ACTIVITY_KEY, String(ms)); } catch { /* sin almacenamiento: se usa solo la memoria */ }
}

/** Se llama al entrar por SSO: la entrada cuenta como uso y descarta cualquier marca de una sesión anterior. */
export function markSsoActivity(): void {
  writeLastActivity(Date.now());
}

/** Se llama al cerrar sesión a mano: borra la marca de uso para que no afecte a la siguiente entrada. */
export function clearSsoActivity(): void {
  try { localStorage.removeItem(ACTIVITY_KEY); } catch { /* nada */ }
}

let ending = false;
/** Esta pestaña vivió una sesión del Dashboard: si pierde el token por cualquier vía, también regresa al Dashboard. */
let startedAsSso = false;

export function wasSsoSession(): boolean {
  return startedAsSso;
}

const CONFIG_TIMEOUT_MS = 4000;

/**
 * Cierra la sesión local y regresa al Dashboard. Nunca deja a la persona en el inicio de sesión de EduPay:
 * la URL del Dashboard se guardó al entrar, así que el regreso es inmediato y no depende de la red. Solo si no está
 * guardada se consulta la configuración del servidor (con tope de tiempo) y, como último recurso, se va a la raíz.
 */
export async function endSsoSession(): Promise<void> {
  if (ending || typeof window === "undefined") return;
  ending = true;
  setWarning(null);
  setCapNotice(null);
  for (const key of ["auth_token", "auth_type", "auth_user", ACTIVITY_KEY]) {
    try { localStorage.removeItem(key); } catch { /* nada */ }
  }
  const stored = storedDashboardUrl();
  if (stored) { window.location.replace(stored); return; }
  let target = "/";
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), CONFIG_TIMEOUT_MS);
    try {
      const res = await fetch("/api/auth/sso/config", { cache: "no-store", signal: controller.signal });
      target = safeDashboardUrl(await res.json()) ?? target;
    } finally { window.clearTimeout(timer); }
  } catch { /* se queda en EduPay */ }
  window.location.replace(target);
}

export type RenewResult = "renewed" | "ended" | "error";

let renewing: Promise<RenewResult> | null = null;

/** Pide un token nuevo. 401 = la sesión terminó (inactividad, tope, baja o desvinculación): se cierra. */
export function renewSsoToken(): Promise<RenewResult> {
  if (renewing) return renewing;
  renewing = (async (): Promise<RenewResult> => {
    const token = localStorage.getItem("auth_token");
    if (!token || !isSsoToken(token)) return "error";
    try {
      const res = await fetch("/api/auth/sso/renew", { method: "POST", headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        // No pisa una sesión distinta (otra pestaña que ya cerró o volvió a entrar).
        if (data?.token && localStorage.getItem("auth_token") === token) localStorage.setItem("auth_token", data.token);
        return "renewed";
      }
      if (res.status === 401 || res.status === 403) { await endSsoSession(); return "ended"; }
    } catch { /* red caída: se reintenta en el siguiente ciclo */ }
    return "error";
  })().finally(() => { renewing = null; });
  return renewing;
}

/**
 * Para la conexión en vivo: el servidor la cierra (4001) cuando vence el token con el que se abrió.
 * Si la persona sigue en una sesión vigente, basta renovar y reconectar; si no, se cierra la sesión.
 */
export async function recoverRealtimeAfterExpiry(): Promise<"reconnect" | "ended"> {
  const result = await renewSsoToken();
  return result === "ended" ? "ended" : "reconnect";
}

// Permite que "Continuar" fuerce una evaluación inmediata del vigilante activo.
let keeperTick: (() => void) | null = null;

/**
 * "Continuar" del aviso de cierre: cuenta como uso, pide un token nuevo y reevalúa. Si la renovación falla
 * (red caída), el aviso se queda y la sesión termina en su hora; si el servidor dice que la sesión ya terminó, se cierra.
 */
export async function extendSsoSession(): Promise<RenewResult> {
  writeLastActivity(Date.now());
  const result = await renewSsoToken();
  keeperTick?.();
  return result;
}

/** Arranca el vigilante de la sesión SSO; devuelve la función que lo detiene. */
export function startSsoSessionKeeper(): () => void {
  if (typeof window === "undefined" || !isSsoSession()) return () => undefined;
  startedAsSso = true;

  // Una pestaña que se abre tras más de una hora sin uso no debe revivir la sesión.
  let last = readLastActivity();
  if (last === 0) { last = Date.now(); writeLastActivity(last); }
  if (isIdle(last)) { void endSsoSession(); return () => undefined; }

  let lastWritten = last;
  let timer: number | undefined;
  let stopped = false;

  /** Evalúa la sesión y devuelve en cuántos ms conviene volver a evaluar (null: ya no hace falta). */
  const evaluate = (): number | null => {
    if (!isSsoSession()) { setWarning(null); setCapNotice(null); return null; }
    const now = Date.now();
    const shared = readLastActivity();
    if (shared > last) last = shared;
    const token = localStorage.getItem("auth_token");
    const payload = decodeTokenPayload(token);
    const remaining = tokenRemainingSeconds(token, now);
    const cap = sessionCapDeadlineMs(payload);
    const idleDeadline = idleDeadlineMs(last, payload?.exp ?? null);
    const deadline = cap === null ? idleDeadline : Math.min(idleDeadline, cap);
    if (now >= deadline) { setWarning(null); setCapNotice(null); void endSsoSession(); return null; }

    // Si el tope es lo que vence primero (el servidor ya acortó el token hasta él), "Continuar" no serviría: solo el aviso del tope.
    const capBinds = cap !== null && idleDeadline >= cap - 1000;
    const inWarning = !capBinds && warningMsLeft(idleDeadline, now) !== null;
    const inCapNotice = cap !== null && capNoticeMsLeft(cap, now) !== null;
    setWarning(inWarning ? idleDeadline : null);
    setCapNotice(inCapNotice ? cap : null);
    // Con el token ya limitado por el tope, renovar no lo alarga: se evitan peticiones inútiles.
    if (!inWarning && !capBinds && shouldRenew(remaining, last, now)) void renewSsoToken();

    // Cada segundo mientras corre una cuenta regresiva; si no, cada 30 s o justo cuando empiece el aviso siguiente.
    if (inWarning) return 1000;
    const untilIdleWarning = capBinds ? Infinity : idleDeadline - SSO_WARNING_MS - now;
    const untilCap = cap === null ? Infinity : (inCapNotice ? cap - now : cap - SSO_CAP_WARNING_MS - now);
    return Math.min(TICK_MS, Math.max(1000, Math.min(untilIdleWarning, untilCap)));
  };

  const run = () => {
    if (stopped) return;
    const next = evaluate();
    if (next !== null) timer = window.setTimeout(run, next);
  };
  const tick = () => { window.clearTimeout(timer); run(); };
  keeperTick = tick;

  const onActivity = () => {
    // Con el aviso visible solo cuenta el botón "Continuar": un movimiento incidental no extiende la sesión.
    if (warningDeadline !== null) return;
    const now = Date.now();
    last = now;
    if (now - lastWritten >= ACTIVITY_WRITE_EVERY_MS) {
      lastWritten = now;
      writeLastActivity(now);
      tick();
    }
  };

  // Otra pestaña cerró la sesión (inactividad, tope o "Cerrar sesión"): esta también regresa al Dashboard, en lugar de
  // seguir sin token hasta su próxima petición. Una renovación o actividad en otra pestaña solo reevalúa (retira el aviso).
  const onStorage = (event: StorageEvent) => {
    if (event.key === "auth_token" && event.newValue === null) { void endSsoSession(); return; }
    if (event.key === "auth_token" || event.key === ACTIVITY_KEY) tick();
  };

  for (const type of ACTIVITY_EVENTS) window.addEventListener(type, onActivity, { passive: true });
  window.addEventListener("storage", onStorage);
  run();

  return () => {
    stopped = true;
    for (const type of ACTIVITY_EVENTS) window.removeEventListener(type, onActivity);
    window.removeEventListener("storage", onStorage);
    window.clearTimeout(timer);
    if (keeperTick === tick) keeperTick = null;
    setWarning(null);
    setCapNotice(null);
  };
}
