/**
 * Comparación de opciones de filtro (nivel, grado, grupo, estatus) sin distinguir mayúsculas, acentos ni espacios sobrantes.
 *
 * Los alumnos que llegan del Dashboard traen `nivel_escolar` en minúsculas ("primaria") y las listas predefinidas de la pantalla de
 * Estudiantes están capitalizadas ("Primaria"): con una igualdad exacta, el filtro por nivel no encontraba a nadie.
 */
export function normalizeOption(value: unknown): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** `true` si ambos valores son la misma opción. Dos vacíos cuentan como iguales. */
export function sameOption(a: unknown, b: unknown): boolean {
  return normalizeOption(a) === normalizeOption(b);
}

/** Quita las opciones repetidas (aunque difieran en mayúsculas o acentos); conserva la primera escritura que aparece. */
export function dedupeOptions(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const key = normalizeOption(value);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return out;
}
