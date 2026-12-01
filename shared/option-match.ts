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

/** Equivalencias de nivel que usa el Dashboard frente a las opciones de las pantallas. */
export const NIVEL_ALIASES: Record<string, string> = {
  preescolar: "Kinder",
  kinder: "Kinder",
  bachillerato: "Preparatoria",
  preparatoria: "Preparatoria",
};

/**
 * Devuelve la opción de la lista que corresponde a `value` (sin distinguir mayúsculas ni acentos, y con equivalencias opcionales).
 * Si ninguna coincide, devuelve el valor tal cual. Sirve para que un `Select` muestre un dato guardado como "primaria"
 * cuando sus opciones dicen "Primaria"; sin esto el campo se veía vacío aunque el dato sí existía.
 */
export function matchOption(options: readonly string[], value: unknown, aliases: Record<string, string> = {}): string {
  const raw = String(value ?? "");
  const found = options.find((option) => sameOption(option, raw));
  if (found) return found;
  const alias = aliases[normalizeOption(raw)];
  if (alias && options.includes(alias)) return alias;
  return raw;
}
