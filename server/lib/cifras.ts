/**
 * CIFRAS FINANCIERAS — definiciones de cobrado, tasa de cobro e índice de morosidad (decididas el 07-dic-2026,
 * ver docs/DECISIONES-CIFRAS-FINANCIERAS.md). La cartera pendiente y vencida vive en portfolio.ts.
 *
 * - **Cobrado:** suma de los pagos con estado 'exitoso'. Un pago parcial cuenta por lo pagado; uno pendiente o fallido no cuenta.
 * - **Tasa de cobro (%):** cobrado entre facturado del mismo periodo.
 * - **Índice de morosidad (%):** cartera vencida entre facturado del ciclo.
 * - **Mora (pesos):** la cartera vencida.
 */
import { schoolDate } from "@shared/school-date";

/** Condición SQL sobre un alias de `payments`: el pago ya entró (estado 'exitoso'). */
export const COBRADO_SQL = (alias = "p") => `${alias}.estado = 'exitoso'`;

/**
 * Día en que se pagó. `payments.fecha_pago` YA guarda el día escolar (medianoche, ver docs/INVENTARIO-FECHAS-REPORTES.md):
 * se usa `::date` y NO `schoolDateSQL`, que volvería a convertirlo y mostraría el día anterior.
 */
export const FECHA_PAGO_SQL = (alias = "p") => `${alias}.fecha_pago::date`;

const porcentaje = (parte: number, total: number): number => {
  if (!Number.isFinite(parte) || !Number.isFinite(total) || total <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((parte / total) * 100)));
};

/** Tasa de cobro en % entero (0 si no hay nada facturado). */
export const tasaCobro = (cobrado: number, facturado: number): number => porcentaje(cobrado, facturado);

/** Índice de morosidad en % entero: vencido entre facturado del ciclo (0 si no hay facturado; tope 100). */
export const indiceMorosidad = (vencido: number, facturadoCiclo: number): number => porcentaje(vencido, facturadoCiclo);

/** Ciclo escolar vigente ("2026-2027"): empieza en agosto, con la fecha escolar de México. */
export function cicloEscolarActual(hoy: string = schoolDate()): string {
  const [anio, mes] = hoy.split("-").map(Number);
  return mes >= 8 ? `${anio}-${anio + 1}` : `${anio - 1}-${anio}`;
}
