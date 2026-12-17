/** Validaciones de captura de la configuración (conceptos, vencimientos, calendario, datos institucionales) — paquete P9. */

export const DUE_DATE_MONTHS = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

/** RFC de persona moral (12) o física (13): letras, fecha de 6 dígitos y homoclave. */
export function isValidRfc(value: unknown): value is string {
  return typeof value === "string" && /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/i.test(value.trim());
}

/** Fecha de calendario AAAA-MM-DD que existe de verdad. */
export function isIsoCalendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

type ConceptFields = { nombre?: unknown; tipo?: unknown; periodicidad?: unknown; monto_centavos?: unknown; iva?: unknown };

/**
 * Periodicidades que el sistema sabe emitir o calendarizar. "unica" la usan los conceptos de cargos extraordinarios
 * que crea el propio servidor. Se compara sin distinguir mayúsculas porque la siembra y la importación guardan
 * "MENSUAL" y "Mensual"; lo que se guarda no se modifica.
 */
export const CONCEPT_PERIODICITIES = ["mensual", "anual", "eventual", "unica", "semestral", "cuatrimestral"] as const;

/**
 * Valida los campos de un concepto. Al crear (`required`) nombre, tipo, periodicidad y monto son obligatorios;
 * al editar solo se validan los que vienen. Devuelve el mensaje de error o `null`.
 */
export function validateConceptFields(fields: ConceptFields, required: boolean): string | null {
  const { nombre, tipo, periodicidad, monto_centavos, iva } = fields;
  // Sin caracteres de control (incluido el byte nulo, que PostgreSQL rechaza con un error de servidor).
  const text = (value: unknown, max: number) =>
    typeof value === "string" && value.trim().length > 0 && value.length <= max && !/[\u0000-\u001f\u007f]/.test(value);
  if (required || nombre !== undefined) {
    if (!text(nombre, 255)) return "El nombre del concepto es obligatorio (máximo 255 caracteres)";
  }
  if (required || tipo !== undefined) {
    if (!text(tipo, 50)) return "El tipo del concepto es obligatorio (máximo 50 caracteres)";
  }
  if (required || periodicidad !== undefined) {
    if (!text(periodicidad, 50)) return "La periodicidad del concepto es obligatoria";
    if (!(CONCEPT_PERIODICITIES as readonly string[]).includes((periodicidad as string).trim().toLowerCase())) {
      return `La periodicidad debe ser una de: ${CONCEPT_PERIODICITIES.join(", ")}`;
    }
  }
  if (required || monto_centavos !== undefined) {
    if (!Number.isSafeInteger(monto_centavos) || (monto_centavos as number) < 0) return "El monto debe ser un entero de centavos mayor o igual a cero";
  }
  if (iva !== undefined && typeof iva !== "boolean") return "iva debe ser verdadero o falso";
  return null;
}
