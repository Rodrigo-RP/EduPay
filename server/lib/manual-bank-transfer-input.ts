/**
 * Validación de la captura manual de un movimiento bancario (POST /api/caja/transferencia-manual), fase 2 (F2-01).
 * El monto lo valida `pesosToCentavos` en la ruta; aquí van los demás campos, con los límites de las columnas de
 * `bank_transactions` (tipo 10, referencia 255, CLABE 18, nombre 255) para que un dato malo sea 400 y no un 500.
 */
import { FinancialInputError, isoFinancialDate } from "./financial-input";

export type ManualBankTransfer = {
  fecha: string;
  descripcion: string;
  tipo: "credito" | "debito";
  referencia: string | null;
  clabe: string | null;
  nombre: string | null;
};

/** Texto sin caracteres de control (incluido el byte nulo, que PostgreSQL rechaza). Vacío o solo espacios cuenta como ausente. */
function text(value: unknown, label: string, max: number, required: boolean): string | null {
  if (value === undefined || value === null) {
    if (required) throw new FinancialInputError(`${label} es obligatoria.`);
    return null;
  }
  if (typeof value !== "string") throw new FinancialInputError(`${label}: escribe texto.`);
  const trimmed = value.trim();
  if (!trimmed) {
    if (required) throw new FinancialInputError(`${label} es obligatoria.`);
    return null;
  }
  if (trimmed.length > max) throw new FinancialInputError(`${label}: máximo ${max} caracteres.`);
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) throw new FinancialInputError(`${label}: contiene caracteres no permitidos.`);
  return trimmed;
}

/** `hoy` es la fecha escolar de hoy (AAAA-MM-DD). Un movimiento bancario no puede ser de una fecha que aún no ocurre. */
export function parseManualBankTransfer(body: unknown, hoy: string): ManualBankTransfer {
  const b = (typeof body === "object" && body !== null && !Array.isArray(body) ? body : {}) as Record<string, unknown>;

  let fecha = hoy;
  if (b.fecha !== undefined && b.fecha !== null && b.fecha !== "") {
    fecha = isoFinancialDate(b.fecha);
    if (fecha > hoy) throw new FinancialInputError("La fecha no puede ser posterior a hoy.");
  }

  const descripcion = text(b.descripcion, "La descripción", 255, true) as string;
  const referencia = text(b.referencia, "La referencia", 255, false);
  const nombre = text(b.nombre, "El nombre del ordenante", 255, false);

  const clabe = text(b.clabe, "La CLABE", 18, false);
  if (clabe !== null && !/^\d{18}$/.test(clabe)) throw new FinancialInputError("La CLABE debe tener 18 dígitos.");

  let tipo: ManualBankTransfer["tipo"] = "credito";
  if (b.tipo !== undefined && b.tipo !== null && b.tipo !== "") {
    const t = typeof b.tipo === "string" ? b.tipo.trim().toLowerCase() : "";
    if (t !== "credito" && t !== "debito") throw new FinancialInputError("El tipo debe ser credito o debito.");
    tipo = t;
  }

  return { fecha, descripcion, tipo, referencia, clabe, nombre };
}
