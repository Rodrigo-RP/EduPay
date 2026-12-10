/**
 * Verificación de ID tokens de Google (OIDC) para los avisos servidor a servidor (Pub/Sub push y Cloud Scheduler).
 *
 * Sin dependencias nuevas: la firma RS256 se comprueba con `node:crypto` contra las llaves públicas de Google
 * (JWKS). Se exige: algoritmo RS256, firma válida, emisor de Google, audiencia EXACTA, vigencia (con 60 s de
 * tolerancia de reloj), correo verificado y que el correo esté en la lista permitida. Cualquier otra cosa se rechaza.
 */
import { createPublicKey, verify, type JsonWebKey } from "node:crypto";

export class OidcError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OidcError";
  }
}

export const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const GOOGLE_ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);
const CLOCK_TOLERANCE_SECONDS = 60;
const DEFAULT_JWKS_TTL_MS = 60 * 60 * 1000;
/** Si llega un `kid` desconocido se vuelve a pedir el JWKS, pero no más de una vez en este lapso (evita abuso). */
const UNKNOWN_KID_REFRESH_COOLDOWN_MS = 5 * 60 * 1000;

type FetchLike = (url: string) => Promise<{ ok: boolean; status: number; json(): Promise<unknown>; headers?: { get(name: string): string | null } }>;
interface Jwk extends JsonWebKey { kid?: string; alg?: string; kty?: string }

export interface OidcVerifierOptions {
  /** Audiencia exacta que debe traer el token (la URL base del servicio). */
  audience: string;
  /** Correos de cuenta de servicio autorizados. */
  allowedEmails: string[];
  fetchImpl?: FetchLike;
  now?: () => number;
  jwksUrl?: string;
}

export interface VerifiedToken { email: string; subject: string }

const decode = (part: string): Buffer => Buffer.from(part, "base64url");

export function createOidcVerifier(opts: OidcVerifierOptions) {
  const fetchImpl: FetchLike = opts.fetchImpl ?? (globalThis.fetch as unknown as FetchLike);
  const now = opts.now ?? Date.now;
  const allowed = new Set(opts.allowedEmails.map((e) => e.trim().toLowerCase()).filter(Boolean));
  let keys = new Map<string, Jwk>();
  let expiresAt = 0;
  let lastForcedRefresh = 0;

  async function loadKeys(): Promise<void> {
    const res = await fetchImpl(opts.jwksUrl ?? GOOGLE_JWKS_URL);
    if (!res.ok) throw new OidcError(`No se pudieron obtener las llaves de Google (HTTP ${res.status}).`);
    const body = (await res.json()) as { keys?: Jwk[] };
    if (!Array.isArray(body?.keys)) throw new OidcError("Las llaves de Google no tienen el formato esperado.");
    keys = new Map(body.keys.filter((k) => k.kid && k.kty === "RSA").map((k) => [String(k.kid), k]));
    const maxAge = /max-age=(\d+)/.exec(res.headers?.get("cache-control") ?? "")?.[1];
    expiresAt = now() + (maxAge ? Number(maxAge) * 1000 : DEFAULT_JWKS_TTL_MS);
  }

  async function keyFor(kid: string): Promise<Jwk> {
    if (now() >= expiresAt) await loadKeys();
    let key = keys.get(kid);
    if (!key && now() - lastForcedRefresh >= UNKNOWN_KID_REFRESH_COOLDOWN_MS) {
      lastForcedRefresh = now();
      await loadKeys();
      key = keys.get(kid);
    }
    if (!key) throw new OidcError("El token usa una llave desconocida.");
    return key;
  }

  return async function verifyBearer(authorization: string | undefined): Promise<VerifiedToken> {
    const match = /^Bearer ([A-Za-z0-9._-]+)$/.exec(authorization ?? "");
    if (!match) throw new OidcError("Falta el token de autorización.");
    const parts = match[1].split(".");
    if (parts.length !== 3) throw new OidcError("El token no tiene el formato de un JWT.");

    let header: any;
    let claims: any;
    try {
      header = JSON.parse(decode(parts[0]).toString("utf8"));
      claims = JSON.parse(decode(parts[1]).toString("utf8"));
    } catch {
      throw new OidcError("El token no se pudo leer.");
    }
    if (header?.alg !== "RS256" || typeof header?.kid !== "string") throw new OidcError("El token no usa RS256 con identificador de llave.");

    const jwk = await keyFor(header.kid);
    let valid = false;
    try {
      valid = verify("RSA-SHA256", Buffer.from(`${parts[0]}.${parts[1]}`), createPublicKey({ key: jwk, format: "jwk" }), decode(parts[2]));
    } catch {
      valid = false;
    }
    if (!valid) throw new OidcError("La firma del token no es válida.");

    if (!GOOGLE_ISSUERS.has(String(claims?.iss))) throw new OidcError("El token no fue emitido por Google.");
    if (claims?.aud !== opts.audience) throw new OidcError("La audiencia del token no corresponde a este servicio.");
    const nowSeconds = Math.floor(now() / 1000);
    if (typeof claims?.exp !== "number" || nowSeconds > claims.exp + CLOCK_TOLERANCE_SECONDS) throw new OidcError("El token venció.");
    if (typeof claims?.iat === "number" && claims.iat > nowSeconds + CLOCK_TOLERANCE_SECONDS) throw new OidcError("El token es de una fecha futura.");
    if (claims?.email_verified !== true || typeof claims?.email !== "string") throw new OidcError("El token no trae un correo verificado.");
    const email = claims.email.trim().toLowerCase();
    if (!allowed.has(email)) throw new OidcError("La cuenta del token no está autorizada.");
    return { email, subject: String(claims.sub ?? "") };
  };
}
