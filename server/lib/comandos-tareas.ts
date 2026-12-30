/**
 * Tareas del Centro de Comandos (CMD-01 de docs/REVISION-PANTALLAS-BITACORA.md).
 *
 * Cada conteo usa la misma definición que la pantalla a la que lleva y se calcula solo si el rol puede ver
 * ese módulo; sin permiso devuelve null (la pantalla muestra "Sin permiso", nunca un cero ni una palomita).
 * Todo va filtrado por campus y escuela. Los errores de base se propagan: no se devuelve un cero por un fallo.
 *
 *  - CFDI: pagos exitosos sin factura (igual que Fiscal y Contable).
 *  - SPEI: movimientos bancarios sin conciliar del campus (igual que Caja y banco).
 *  - Alumnos con 30+ días: alumnos con saldo abierto cuyo cargo vencido más antiguo tiene 30 días o más (cartera única).
 *  - Cuotas de convenio vencidas: cargos abiertos de un plan de pago activo con vencimiento anterior a hoy.
 *  - Becas por vencer: becas activas cuya vigencia termina entre hoy y el último día del mes (fecha escolar de México).
 */
import type { Pool } from "pg";
import { SCHOOL_TODAY_SQL } from "@shared/school-date";
import { OPEN_BALANCES_SQL, OVERDUE_SQL } from "./portfolio";
import { countPaymentsWithoutCfdi } from "./invoicing/stamp-batch";

type Queryable = Pick<Pool, "query" | "connect">;

export interface PermisosTareas {
  cfdi: boolean;
  spei: boolean;
  riesgo: boolean;
  planes: boolean;
  becas: boolean;
}

export interface ConteoTareas {
  cfdi_pendientes: number | null;
  spei_pendientes: number | null;
  deudores_criticos: number | null;
  cuotas_vencidas: number | null;
  becas_por_vencer: number | null;
}

/** Días de vencimiento a partir de los cuales un alumno cuenta como adeudo crítico. */
export const DIAS_ADEUDO_CRITICO = 30;

async function contar(db: Queryable, sql: string, params: Array<number | string>): Promise<number> {
  const r = await db.query(sql, params);
  return Number((r.rows[0] as { cnt?: number } | undefined)?.cnt ?? 0);
}

export async function contarTareasComandos(
  db: Queryable,
  campusId: number,
  tenantId: number,
  permisos: PermisosTareas,
): Promise<ConteoTareas> {
  const [cfdi, spei, deudores, cuotas, becas] = await Promise.all([
    permisos.cfdi ? countPaymentsWithoutCfdi(db, campusId, tenantId) : Promise.resolve(null),
    permisos.spei
      ? contar(
          db,
          `SELECT COUNT(*)::int AS cnt FROM bank_transactions
            WHERE campus_id = $1 AND tenant_id = $2 AND estado_conciliacion = 'pendiente'`,
          [campusId, tenantId],
        )
      : Promise.resolve(null),
    permisos.riesgo
      ? contar(
          db,
          `SELECT COUNT(DISTINCT b.student_id)::int AS cnt
             FROM (${OPEN_BALANCES_SQL}) b
             JOIN students s ON s.id = b.student_id
            WHERE s.campus_id = $1 AND s.tenant_id = $2
              AND b.saldo_centavos > 0
              AND ${SCHOOL_TODAY_SQL} - b.fecha_vencimiento::date >= $3`,
          [campusId, tenantId, DIAS_ADEUDO_CRITICO],
        )
      : Promise.resolve(null),
    permisos.planes
      ? contar(
          db,
          `SELECT COUNT(*)::int AS cnt
             FROM (${OPEN_BALANCES_SQL}) b
             JOIN charges c ON c.id = b.charge_id
             JOIN payment_plans pp ON pp.id = c.plan_id
             JOIN students s ON s.id = b.student_id
            WHERE s.campus_id = $1 AND s.tenant_id = $2
              AND pp.estado = 'activo'
              AND b.saldo_centavos > 0 AND ${OVERDUE_SQL()}`,
          [campusId, tenantId],
        )
      : Promise.resolve(null),
    permisos.becas
      ? contar(
          db,
          `SELECT COUNT(*)::int AS cnt
             FROM scholarships sc
             JOIN students s ON s.id = sc.student_id
            WHERE s.campus_id = $1 AND s.tenant_id = $2 AND sc.tenant_id = $2
              AND COALESCE(sc.estado, 'activa') = 'activa'
              AND sc.vigencia_fin >= ${SCHOOL_TODAY_SQL}
              AND sc.vigencia_fin <= (date_trunc('month', ${SCHOOL_TODAY_SQL}::timestamp) + INTERVAL '1 month' - INTERVAL '1 day')::date`,
          [campusId, tenantId],
        )
      : Promise.resolve(null),
  ]);
  return {
    cfdi_pendientes: cfdi,
    spei_pendientes: spei,
    deudores_criticos: deudores,
    cuotas_vencidas: cuotas,
    becas_por_vencer: becas,
  };
}
