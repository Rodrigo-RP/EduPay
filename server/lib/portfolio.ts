import { SCHOOL_TODAY_SQL } from "@shared/school-date";

/**
 * CARTERA — una sola definición para dashboards y reportes (paquete P8; definiciones confirmadas por Karla el 30-nov-2026).
 *
 * - **Cartera pendiente:** suma del saldo neto de los cargos abiertos. Saldo neto de un cargo = monto base menos beca, más recargo,
 *   menos lo aplicado (el mismo cálculo que `chargeBalance` en shared/charge-balance.ts y que usa el cobro).
 * - **Cargo abierto:** su estado no es pagado, cancelado, reestructurado ni condonado.
 * - **Cartera vencida:** la parte del saldo neto de cargos abiertos con vencimiento anterior a la fecha escolar de hoy; un cargo
 *   con pago parcial cuenta por lo que falta.
 * - **Alumno con adeudo:** alumno con saldo neto pendiente mayor a cero (venza o no).
 */

/** Estados que ya no forman parte de la cartera. */
export const CLOSED_CHARGE_STATES_SQL = "('pagado','cancelado','reestructurado','condonado')";

/**
 * Subconsulta: una fila por cargo abierto con su saldo neto (nunca negativo).
 * Columnas: charge_id, student_id, concept_id, ciclo_escolar, fecha_vencimiento, saldo_centavos.
 * Se usa como `FROM (${OPEN_BALANCES_SQL}) b JOIN students s ON s.id = b.student_id WHERE s.campus_id = $1`.
 */
export const OPEN_BALANCES_SQL = `
  SELECT c.id AS charge_id, c.student_id, c.concept_id, c.ciclo_escolar, c.fecha_vencimiento,
         GREATEST(
           ROUND(c.monto_base_centavos * (1 - COALESCE(c.beca_aplicada, 0)::numeric / 100))
             + COALESCE(c.recargo_aplicado_centavos, 0)
             - COALESCE((SELECT SUM(pa.amount_centavos) FROM payment_applications pa WHERE pa.charge_id = c.id), 0),
           0
         )::bigint AS saldo_centavos
    FROM charges c
   WHERE c.estado NOT IN ${CLOSED_CHARGE_STATES_SQL}`;

/** Condición SQL: el saldo ya venció (vencimiento anterior a hoy, fecha escolar de México). */
export const OVERDUE_SQL = (column = "b.fecha_vencimiento") => `${column}::date < ${SCHOOL_TODAY_SQL}`;

/**
 * Totales de cartera de un campus (y filtros opcionales por ciclo o nivel).
 * Devuelve pendiente, vencido y alumnos con adeudo, todos desde `OPEN_BALANCES_SQL`.
 */
export function portfolioTotalsSql(options: { ciclo?: boolean; nivel?: boolean } = {}): string {
  const filters = [
    options.ciclo ? "AND b.ciclo_escolar = $2" : "",
    options.nivel ? `AND UPPER(s.nivel_escolar) = UPPER($${options.ciclo ? 3 : 2})` : "",
  ].join(" ");
  return `
    SELECT COALESCE(SUM(b.saldo_centavos), 0)::bigint                                              AS pendiente_centavos,
           COALESCE(SUM(b.saldo_centavos) FILTER (WHERE ${OVERDUE_SQL()}), 0)::bigint              AS vencido_centavos,
           COUNT(DISTINCT b.student_id) FILTER (WHERE b.saldo_centavos > 0)::int                   AS alumnos_con_adeudo,
           COUNT(*) FILTER (WHERE b.saldo_centavos > 0)::int                                       AS cargos_abiertos,
           COUNT(*) FILTER (WHERE b.saldo_centavos > 0 AND ${OVERDUE_SQL()})::int                  AS cargos_vencidos
      FROM (${OPEN_BALANCES_SQL}) b
      JOIN students s ON s.id = b.student_id
     WHERE s.campus_id = $1 AND b.saldo_centavos > 0 ${filters}`;
}

/**
 * Una fila por alumno para el semáforo y el reporte de riesgo. El adeudo sale de `OPEN_BALANCES_SQL` agregado por alumno y la
 * tasa de pago de dos conteos separados: no se unen pagos, cargos y tutores en una sola consulta (eso multiplicaba el adeudo).
 *
 * Columnas: student_id, estudiante, nombre_familia, nivel, grado, grupo, adeudo_centavos, dias_vencido, tasa_pago_historica.
 * `$1` es el campus; `extraWhere` puede agregar filtros sobre `s` con sus propios parámetros.
 */
export function studentRiskSql(options: { nameExpr: string; extraWhere?: string; requireCharges?: boolean; limit: number }): string {
  return `
    WITH saldo AS (
      SELECT b.student_id,
             SUM(b.saldo_centavos)::bigint AS adeudo,
             MAX(GREATEST(0, ${SCHOOL_TODAY_SQL} - b.fecha_vencimiento::date)) FILTER (WHERE ${OVERDUE_SQL()})::int AS dias
        FROM (${OPEN_BALANCES_SQL}) b
       WHERE b.saldo_centavos > 0
       GROUP BY b.student_id
    ), cargos AS (
      SELECT c.student_id, COUNT(*) FILTER (WHERE c.created_at > NOW() - INTERVAL '6 months')::int AS n6m, COUNT(*)::int AS n
        FROM charges c GROUP BY c.student_id
    ), pagos AS (
      SELECT c.student_id, COUNT(p.id) FILTER (WHERE p.created_at > NOW() - INTERVAL '6 months')::int AS n6m
        FROM payments p JOIN charges c ON c.id = p.charge_id GROUP BY c.student_id
    )
    SELECT s.id AS student_id,
           ${options.nameExpr} AS estudiante,
           COALESCE((
             SELECT CONCAT(g.nombres, ' ', g.apellido_paterno)
               FROM student_guardian sg JOIN guardians g ON g.id = sg.guardian_id
              WHERE sg.student_id = s.id
              ORDER BY sg.es_responsable_pago DESC NULLS LAST, sg.guardian_id LIMIT 1
           ), '') AS nombre_familia,
           COALESCE(s.nivel_escolar, '') AS nivel,
           COALESCE(s.grado, '') AS grado,
           COALESCE(s.grupo, '') AS grupo,
           COALESCE(saldo.adeudo, 0)::bigint AS adeudo_centavos,
           COALESCE(saldo.dias, 0)::int AS dias_vencido,
           COALESCE(ROUND(COALESCE(pagos.n6m, 0)::numeric / NULLIF(cargos.n6m, 0) * 100), 0) AS tasa_pago_historica
      FROM students s
      LEFT JOIN saldo  ON saldo.student_id  = s.id
      LEFT JOIN cargos ON cargos.student_id = s.id
      LEFT JOIN pagos  ON pagos.student_id  = s.id
     WHERE s.campus_id = $1
       ${options.requireCharges ? "AND COALESCE(cargos.n, 0) > 0" : ""}
       ${options.extraWhere ?? ""}
     ORDER BY adeudo_centavos DESC, s.nombre_completo
     LIMIT ${options.limit}`;
}
