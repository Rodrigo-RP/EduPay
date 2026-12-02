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

type GradeLevel = "kinder" | "primaria" | "secundaria" | "preparatoria";

/** Nivel de una opción de grado de la pantalla ("4° Primaria", "7° (1° Secundaria)", "1° Semestre") o de un nivel escolar guardado. */
function gradeLevelOf(text: unknown): GradeLevel | null {
  const t = normalizeOption(text);
  if (/kinder|preescolar/.test(t)) return "kinder";
  if (/primaria/.test(t)) return "primaria";
  if (/secundaria/.test(t)) return "secundaria";
  if (/preparatoria|bachillerato|semestre/.test(t)) return "preparatoria";
  return null;
}

/** Número de un grado escrito como ordinal suelto ("1ro.", "2do.", "4to.", "7o.", "9°", "3"); null si trae otra cosa. */
export function ordinalGrade(value: unknown): number | null {
  const m = /^\s*(\d{1,2})\s*(?:°|º|o|ro|do|to|er|vo|mo|no|a)?\.?\s*$/i.exec(String(value ?? ""));
  return m ? Number(m[1]) : null;
}

/**
 * `true` si el grado guardado de un alumno corresponde a una opción de la lista de grados de la pantalla.
 * El Dashboard guarda "4to." o "7o." y la pantalla ofrece "4° Primaria" y "7° (1° Secundaria)": además de la igualdad sin
 * mayúsculas, se acepta el mismo número cuando el nivel del alumno es el de la opción. La secundaria admite el número
 * absoluto (7 a 9) y el de dentro del paréntesis (1 a 3).
 */
export function sameGrade(grade: unknown, nivel: unknown, option: string): boolean {
  if (sameOption(grade, option)) return true;
  const n = ordinalGrade(grade);
  if (n === null) return false;
  const optionLevel = gradeLevelOf(option);
  if (!optionLevel || optionLevel !== gradeLevelOf(nivel)) return false;
  return (option.match(/\d+/g) ?? []).map(Number).includes(n);
}

/** Opción de la lista que corresponde al grado guardado; si ninguna coincide, el valor tal cual. */
export function matchGrade(options: readonly string[], grade: unknown, nivel: unknown): string {
  return options.find((o) => sameGrade(grade, nivel, o)) ?? String(grade ?? "");
}
