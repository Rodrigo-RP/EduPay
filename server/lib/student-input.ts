import { getTableColumns } from "drizzle-orm";
import { students } from "@shared/schema";

/**
 * Columnas de `students` que el cuerpo de una solicitud NUNCA puede fijar al crear un alumno (Q-20):
 * identidad y credenciales (`id`, `username`, `password_hash`), pertenencia (`campus_id`, `tenant_id`, que salen de la sesión),
 * el nombre calculado y las marcas de tiempo.
 */
const BLOCKED = new Set(["id", "username", "password_hash", "campus_id", "tenant_id", "nombre_completo", "created_at", "updated_at"]);
const ALLOWED = new Set(Object.keys(getTableColumns(students)).filter((name) => !BLOCKED.has(name)));

/** Lista blanca: devuelve solo las columnas permitidas del cuerpo; el resto se descarta en silencio. */
export function pickStudentCreateFields(body: unknown): Record<string, unknown> {
  const picked: Record<string, unknown> = {};
  if (!body || typeof body !== "object" || Array.isArray(body)) return picked;
  for (const [key, value] of Object.entries(body as Record<string, unknown>)) {
    if (ALLOWED.has(key)) picked[key] = value;
  }
  return picked;
}

/** Lista de columnas de `students` sin credenciales para SQL directo (en lugar de `SELECT *`): `username` y `password_hash` no salen (Q-49). */
export const STUDENT_PUBLIC_COLUMNS_SQL = Object.entries(getTableColumns(students))
  .filter(([key]) => key !== "username" && key !== "password_hash")
  .map(([, column]) => `"${column.name}"`)
  .join(", ");
