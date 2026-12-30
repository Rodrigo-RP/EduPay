/**
 * Pagos pendientes de CFDI y timbrado por lote.
 *
 * Reglas (FIS-01 a FIS-07 de docs/REVISION-PANTALLAS-BITACORA.md):
 *  - Solo se factura un pago con estado 'exitoso' y sin factura previa de ningún estado.
 *  - Una fila por pago: el receptor es el tutor que pagó (payments.guardian_id) y, si el
 *    pago no lo trae, el tutor responsable de pago del alumno.
 *  - El timbrado de cada pago corre bajo un candado de aviso de PostgreSQL (advisory lock):
 *    dos solicitudes simultáneas por el mismo pago no timbran dos veces.
 *  - La factura se inserta con INSERT simple. No se usa ON CONFLICT (payment_id): la tabla
 *    no tenía índice único y el INSERT fallaba después de que el proveedor ya había timbrado.
 *  - Los datos que la tabla rechazaría se validan ANTES de llamar al proveedor, para no
 *    timbrar un CFDI que luego no se pueda guardar.
 */
import type { Pool } from "pg";
import { schoolDateSQL } from "@shared/school-date";
import {
  ProviderNetworkError,
  ProviderStampError,
  ProviderValidationError,
  type InvoicingProvider,
} from "./invoicing-provider";

export const MAX_STAMP_BATCH = 100;
export const PENDING_LIST_LIMIT = 500;
const STAMP_LOCK_NAMESPACE = 7301;
const MAX_INT4 = 2147483647;

// Mismos valores que los CHECK de la tabla invoices.
const NIVELES_EDUCATIVOS = new Set([
  "Preescolar",
  "Primaria",
  "Secundaria",
  "Profesional técnico",
  "Bachillerato o su equivalente",
]);
const CURP_SAT = /^[A-Z][AEIOUX][A-Z]{2}[0-9]{6}[HMX][A-Z]{5}[0-9A-Z][0-9]$/;
const AUT_RVOE_MAX = 20;

export type StampMotivo =
  | "pago_no_encontrado"
  | "ya_tiene_factura"
  | "pago_no_exitoso"
  | "en_proceso"
  | "datos_iedu_incompletos"
  | "datos_invalidos"
  | "error_sat"
  | "error_red"
  | "timbrado_sin_registro"
  | "error_interno";

export interface StampItemResult {
  payment_id: number;
  status: "ok" | "error";
  uuid?: string;
  motivo?: StampMotivo;
}

export interface StampBatchResult {
  timbrados: number;
  errores: number;
  total: number;
  resultados: StampItemResult[];
}

type Queryable = Pick<Pool, "query" | "connect">;

/** Valida y normaliza payment_ids del cuerpo de la solicitud. */
export function parsePaymentIds(
  raw: unknown,
): { ok: true; ids: number[] } | { ok: false; message: string } {
  if (!Array.isArray(raw) || raw.length === 0) {
    return { ok: false, message: "No hay pagos seleccionados" };
  }
  const ids: number[] = [];
  for (const value of raw) {
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0 || value > MAX_INT4) {
      return { ok: false, message: "payment_ids debe contener solo enteros positivos" };
    }
    if (!ids.includes(value)) ids.push(value);
  }
  if (ids.length > MAX_STAMP_BATCH) {
    return { ok: false, message: `El lote admite hasta ${MAX_STAMP_BATCH} pagos por solicitud` };
  }
  return { ok: true, ids };
}

/**
 * Tutor que se factura: el del pago y, si no lo trae, el responsable de pago del alumno
 * (con desempate estable por id). Siempre una sola fila por pago.
 */
const GUARDIAN_LATERAL = `
  LEFT JOIN LATERAL (
    SELECT g.id, g.email, g.nombres, g.rfc
      FROM guardians g
     WHERE g.id = p.guardian_id
        OR g.id IN (SELECT sg0.guardian_id FROM student_guardian sg0 WHERE sg0.student_id = s.id)
     ORDER BY (g.id = p.guardian_id) DESC,
              COALESCE((SELECT sg1.es_responsable_pago FROM student_guardian sg1
                         WHERE sg1.student_id = s.id AND sg1.guardian_id = g.id), false) DESC,
              g.id
     LIMIT 1
  ) g ON true`;

/** Condición de "pago sin CFDI": exitoso, de la escuela y sin factura de ningún estado. Una sola definición para la lista y el conteo. */
const SIN_CFDI_WHERE = `
  s.campus_id = $1 AND s.tenant_id = $2
  AND p.tenant_id = $2 AND ch.tenant_id = $2
  AND p.estado = 'exitoso'
  AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.payment_id = p.id)`;

/** Conteo total (sin el tope de la lista) para tableros y avisos. */
export async function countPaymentsWithoutCfdi(db: Queryable, campusId: number, tenantId: number): Promise<number> {
  const r = await db.query(
    `SELECT COUNT(*)::int AS cnt
       FROM payments p
       JOIN charges ch ON ch.id = p.charge_id
       JOIN students s ON s.id = ch.student_id
      WHERE ${SIN_CFDI_WHERE}`,
    [campusId, tenantId],
  );
  return Number((r.rows[0] as { cnt?: number } | undefined)?.cnt ?? 0);
}

export async function listPaymentsWithoutCfdi(
  db: Queryable,
  campusId: number,
  tenantId: number,
  mes?: string,
): Promise<{ pagos: Record<string, unknown>[]; total: number; truncated: boolean }> {
  const params: Array<number | string> = [campusId, tenantId];
  let filtroMes = "";
  if (mes) {
    filtroMes = ` AND TO_CHAR(${schoolDateSQL("p.created_at")}, 'YYYY-MM') = $3`;
    params.push(mes);
  }
  const rows = await db.query(
    `SELECT p.id, p.monto_centavos, p.created_at,
            CONCAT(s.nombres, ' ', s.apellido_paterno) AS estudiante,
            g.email, g.nombres AS guardian_nombre
       FROM payments p
       JOIN charges ch ON ch.id = p.charge_id
       JOIN students s ON s.id = ch.student_id
       ${GUARDIAN_LATERAL}
      WHERE ${SIN_CFDI_WHERE}${filtroMes}
      ORDER BY p.created_at DESC, p.id DESC
      LIMIT ${PENDING_LIST_LIMIT + 1}`,
    params,
  );
  const truncated = rows.rows.length > PENDING_LIST_LIMIT;
  const pagos = truncated ? rows.rows.slice(0, PENDING_LIST_LIMIT) : rows.rows;
  return { pagos, total: pagos.length, truncated };
}

export interface StampDeps {
  db: Queryable;
  provider: InvoicingProvider;
  config: { organizacion_id: string; uso_cfdi_default: string };
  campusId: number;
  tenantId: number;
  paymentIds: number[];
}

export async function stampPaymentBatch(deps: StampDeps): Promise<StampBatchResult> {
  const resultados: StampItemResult[] = [];
  let timbrados = 0;
  let errores = 0;
  for (const paymentId of deps.paymentIds) {
    const result = await stampOnePayment(deps, paymentId);
    if (result.status === "ok") timbrados++; else errores++;
    resultados.push(result);
  }
  return { timbrados, errores, total: deps.paymentIds.length, resultados };
}

async function stampOnePayment(deps: StampDeps, paymentId: number): Promise<StampItemResult> {
  const client = await deps.db.connect();
  try {
    const lock = await client.query(
      "SELECT pg_try_advisory_lock($1::int, $2::int) AS ok",
      [STAMP_LOCK_NAMESPACE, paymentId],
    );
    if (!lock.rows[0]?.ok) return { payment_id: paymentId, status: "error", motivo: "en_proceso" };
    try {
      return await stampLocked(deps, client, paymentId);
    } finally {
      await client.query("SELECT pg_advisory_unlock($1::int, $2::int)", [STAMP_LOCK_NAMESPACE, paymentId]);
    }
  } catch (err) {
    console.error(`[fiscal] error al timbrar payment_id=${paymentId}:`, (err as Error)?.message);
    return { payment_id: paymentId, status: "error", motivo: "error_interno" };
  } finally {
    client.release();
  }
}

async function stampLocked(
  deps: StampDeps,
  client: { query: Pool["query"] },
  paymentId: number,
): Promise<StampItemResult> {
  const { config, campusId, tenantId, provider } = deps;
  const found = await client.query(
    `SELECT p.id, p.estado, p.monto_centavos,
            s.curp AS curp_alumno, s.nivel_educativo AS nivel_edu_alumno,
            g.rfc AS rfc_receptor, g.nombres AS nombre_receptor,
            ii.cct, ii.rvoe,
            EXISTS (SELECT 1 FROM invoices i WHERE i.payment_id = p.id) AS ya_facturado
       FROM payments p
       JOIN charges c ON c.id = p.charge_id
       JOIN students s ON s.id = c.student_id
       ${GUARDIAN_LATERAL}
       LEFT JOIN institutional_info ii ON ii.campus_id = s.campus_id
         AND ii.seccion_educativa = UPPER(SPLIT_PART(s.nivel_escolar, ' ', 1))
      WHERE p.id = $1 AND s.campus_id = $2
        AND p.tenant_id = $3 AND c.tenant_id = $3 AND s.tenant_id = $3
      LIMIT 1`,
    [paymentId, campusId, tenantId],
  );
  const pago = found.rows[0] as Record<string, any> | undefined;
  if (!pago) return { payment_id: paymentId, status: "error", motivo: "pago_no_encontrado" };
  if (pago.ya_facturado) return { payment_id: paymentId, status: "error", motivo: "ya_tiene_factura" };
  if (pago.estado !== "exitoso") return { payment_id: paymentId, status: "error", motivo: "pago_no_exitoso" };

  const autRvoe: string = String(pago.rvoe || pago.cct || "");
  if (
    !pago.curp_alumno || !CURP_SAT.test(String(pago.curp_alumno)) ||
    !pago.nivel_edu_alumno || !NIVELES_EDUCATIVOS.has(String(pago.nivel_edu_alumno)) ||
    autRvoe.length > AUT_RVOE_MAX
  ) {
    return { payment_id: paymentId, status: "error", motivo: "datos_iedu_incompletos" };
  }

  const claveProdServ = pago.nivel_edu_alumno === "Bachillerato o su equivalente" ? "86121600" : "86121500";
  // La forma de pago y el receptor genérico siguen fijos hasta que el cliente responda P-38.
  const formaPago = "01";
  const usoCfdi = config.uso_cfdi_default;
  let result;
  try {
    result = await provider.timbrar(config.organizacion_id, {
      rfc_receptor: pago.rfc_receptor || "XAXX010101000",
      nombre_receptor: pago.nombre_receptor || "Público en General",
      uso_cfdi: usoCfdi,
      regimen_fiscal_receptor: "605",
      forma_pago: formaPago,
      metodo_pago: "PUE" as const,
      monto_centavos: Number(pago.monto_centavos),
      concepto_descripcion: "Servicios de educación",
      clave_prod_serv: claveProdServ,
      clave_unidad: "E48",
      curp_alumno: pago.curp_alumno,
      nivel_educativo: pago.nivel_edu_alumno,
      aut_rvoe: autRvoe,
      payment_id: paymentId,
    });
  } catch (err) {
    return {
      payment_id: paymentId,
      status: "error",
      motivo: err instanceof ProviderValidationError ? "datos_invalidos"
        : err instanceof ProviderStampError ? "error_sat"
        : err instanceof ProviderNetworkError ? "error_red"
        : "error_interno",
    };
  }

  try {
    await client.query(
      `INSERT INTO invoices
         (payment_id, uuid_cfdi, xml_content, pdf_base64, estado, tenant_id,
          curp_alumno, nivel_educativo, aut_rvoe, uso_cfdi, forma_pago, clave_prod_serv, clave_unidad)
       VALUES ($1,$2,$3,$4,'emitido',$5,$6,$7,$8,$9,$10,$11,'E48')`,
      [paymentId, result.uuid, result.xml_content, result.pdf_base64, tenantId,
       pago.curp_alumno, pago.nivel_edu_alumno, autRvoe || null, usoCfdi, formaPago, claveProdServ],
    );
  } catch (err) {
    // El proveedor ya timbró: se deja constancia (sin datos personales) para recuperarlo a mano.
    console.error(
      `[fiscal] CFDI timbrado sin registro local payment_id=${paymentId} uuid=${result.uuid}:`,
      (err as Error)?.message,
    );
    return { payment_id: paymentId, status: "error", motivo: "timbrado_sin_registro", uuid: result.uuid };
  }
  return { payment_id: paymentId, status: "ok", uuid: result.uuid };
}
