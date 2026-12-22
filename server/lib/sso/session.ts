import { STAFF_SESSION_SECONDS } from "./../staff-session";
import { GUARDIAN_TOKEN_SECONDS } from "./../guardian-session-limits";
import type { SsoConfig } from "./config";

/**
 * Vida de un token de sesión por SSO, en segundos.
 *
 * Cada token dura como máximo `idleMinutes` (la inactividad tolerada). El SSO no impone un tope de duración
 * propio: mientras la persona use EduPay el token se renueva y la sesión solo termina por inactividad.
 * Lo único que acota es el límite general del sistema para el personal (8 h desde la entrada, ver staff-session.ts),
 * que también aplican el middleware y el WebSocket. Devuelve 0 cuando ese límite ya se alcanzó o el inicio es inválido.
 */
export function ssoTokenSeconds(
  kind: "user" | "guardian",
  sessionStartedAt: number,
  cfg: SsoConfig,
  nowSec = Math.floor(Date.now() / 1000),
): number {
  const absoluteCap = kind === "user" ? STAFF_SESSION_SECONDS : Number.POSITIVE_INFINITY;
  const idle = Math.min(cfg.idleMinutes * 60, kind === "user" ? STAFF_SESSION_SECONDS : GUARDIAN_TOKEN_SECONDS);
  if (!Number.isFinite(sessionStartedAt) || sessionStartedAt > nowSec + 30) return 0;
  const untilCap = sessionStartedAt + absoluteCap - nowSec;
  return Math.max(0, Math.min(idle, untilCap));
}
