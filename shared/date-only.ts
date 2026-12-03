/**
 * Fecha sin hora ("AAAA-MM-DD") a partir de lo que entrega la API para una columna `date`.
 *
 * El servidor no define parser de tipos de `pg`, así que una columna `date` llega como
 * "2012-05-03T00:00:00.000Z". `<input type="date">` solo acepta "AAAA-MM-DD" y descarta
 * cualquier otro valor (queda vacío). Se toma el prefijo tal cual, sin pasar por `Date`,
 * para no mover el día por la zona horaria. Cualquier otra cosa devuelve "".
 */
export function dateOnly(value: unknown): string {
  const m = /^(\d{4}-\d{2}-\d{2})(?:$|[T ])/.exec(String(value ?? "").trim());
  return m ? m[1] : "";
}
