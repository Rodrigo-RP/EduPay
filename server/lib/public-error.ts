/**
 * Mensajes de error que sí pueden llegar al cliente.
 *
 * Un error de PostgreSQL (o de Drizzle, que lo envuelve con el texto de la consulta y sus parámetros) describe tablas,
 * columnas y valores internos. Se registra en el servidor y al cliente le llega un mensaje genérico. Los demás errores
 * (los que el propio código lanza con un texto pensado para la persona usuaria) conservan su mensaje.
 */
export function isDatabaseError(error: unknown, depth = 0): boolean {
  if (!error || typeof error !== "object" || depth > 3) return false;
  const e = error as { name?: unknown; code?: unknown; severity?: unknown; routine?: unknown; cause?: unknown };
  if (e.name === "DrizzleQueryError" || e.name === "DatabaseError") return true;
  // node-postgres: código SQLSTATE de 5 caracteres junto con severity o routine.
  if (typeof e.code === "string" && /^[0-9A-Z]{5}$/.test(e.code) && (e.severity !== undefined || e.routine !== undefined)) return true;
  return isDatabaseError(e.cause, depth + 1);
}

/**
 * Errores del SDK de Stripe: su mensaje puede incluir fragmentos de la clave ("Invalid API Key provided: sk_test_***39c9")
 * o detalles de la cuenta. Solo el rechazo de una tarjeta (StripeCardError) tiene un texto pensado para la persona.
 */
export function isProviderError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { type?: unknown; name?: unknown };
  const kind = typeof e.type === "string" ? e.type : typeof e.name === "string" ? e.name : "";
  return kind.startsWith("Stripe") && kind !== "StripeCardError";
}

export function publicErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message && !isDatabaseError(error) && !isProviderError(error)) return error.message;
  return fallback;
}
