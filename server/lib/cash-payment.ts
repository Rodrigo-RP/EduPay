import { SCHOOL_TODAY_SQL } from "../../shared/school-date";
import { chargeBalance } from "../../shared/charge-balance";

type Queryable = { query: (text: string, params?: unknown[]) => Promise<{ rows: any[] }> };

/** Métodos que acepta la captura manual de un pago. Cualquier otro valor se rechaza. */
export const METODOS_PAGO_MANUAL = ["efectivo", "transferencia", "spei", "tarjeta"] as const;
export type MetodoPagoManual = (typeof METODOS_PAGO_MANUAL)[number];

/**
 * Cómo se decide el monto del cobro:
 * - exacto: el monto no puede exceder el saldo (pago manual con llave).
 * - con_cambio: lo que excede el saldo queda como saldo a favor de la familia (cobro en caja).
 * - saldo_completo: se cobra todo el saldo pendiente y no se manda monto (pagar-manual).
 */
export type ModoCobro = "exacto" | "con_cambio" | "saldo_completo";

/** Error de negocio de la captura de pagos, con el código HTTP que la ruta debe responder. */
/** `code` deja que cada ruta conserve su contrato HTTP anterior (p. ej. saldo cero: 422 en Caja, 409 en pagar-manual). */
export type CashPaymentErrorCode = "NO_ENCONTRADO" | "SALDO_CERO";

export class CashPaymentError extends Error {
  constructor(readonly status: number, message: string, readonly code?: CashPaymentErrorCode) {
    super(message);
  }
}

export interface CobroEfectivoInput {
  tenantId: number;
  campusId: number;
  chargeId: number;
  /** Si viene, el cargo debe ser de ese alumno. */
  studentId?: number;
  modo: ModoCobro;
  /** Obligatorio salvo en saldo_completo, donde se ignora. En centavos. */
  montoCentavos?: number;
  metodo: MetodoPagoManual;
  referencia: string | null;
}

export interface CobroEfectivoResultado {
  paymentId: number;
  /** Total que se recibió. */
  montoCobradoCentavos: number;
  /** Parte que se aplicó al cargo. */
  montoAplicadoCentavos: number;
  excedenteCentavos: number;
  saldoAnteriorCentavos: number;
  nuevoEstado: "pagado" | "parcial";
  charge: { student_id: number };
}

/**
 * Único punto donde se escribe un cobro manual: bloquea el cargo (de la escuela y campus de la sesión), calcula el
 * saldo real, inserta el pago y su aplicación, y actualiza el estado del cargo.
 *
 * Debe llamarse dentro de una transacción ya abierta, con el candado y la revisión del corte de caja hechos por la
 * ruta (porque la comprobación de repetición por llave va entre ambos y cambia según la ruta).
 */
export async function registrarCobroEfectivo(client: Queryable, input: CobroEfectivoInput): Promise<CobroEfectivoResultado> {
  const { tenantId, campusId, chargeId, studentId, modo, metodo, referencia } = input;

  const locked = await client.query(
    `SELECT c.id, c.student_id, c.monto_base_centavos, c.beca_aplicada, c.recargo_aplicado_centavos, c.estado
       FROM charges c
       JOIN students s ON s.id = c.student_id
      WHERE c.id = $1 AND c.tenant_id = $2 AND s.campus_id = $3
        AND ($4::int IS NULL OR c.student_id = $4)
      FOR UPDATE OF c`,
    [chargeId, tenantId, campusId, studentId ?? null],
  );
  const charge = locked.rows[0];
  if (!charge) throw new CashPaymentError(404, "Cargo no encontrado o no pertenece al alumno o campus indicado", "NO_ENCONTRADO");
  if (charge.estado === "pagado") throw new CashPaymentError(409, "El cargo ya está pagado");
  if (charge.estado === "cancelado") throw new CashPaymentError(422, "No se puede pagar un cargo cancelado");
  if (charge.estado === "reestructurado") {
    throw new CashPaymentError(422, "No se puede pagar un cargo reestructurado en un convenio; se cobran sus cuotas");
  }

  const applied = await client.query(
    `SELECT COALESCE(SUM(amount_centavos), 0)::bigint AS pagado FROM payment_applications WHERE charge_id = $1`,
    [chargeId],
  );
  // Mismo saldo que la tarjeta: monto menos beca, más recargo, menos lo ya aplicado.
  const saldo = chargeBalance({ ...charge, ya_pagado: applied.rows[0].pagado }).pendiente_centavos;
  if (saldo <= 0) throw new CashPaymentError(409, "El cargo ya tiene saldo cero", "SALDO_CERO");

  let cobrado: number;
  if (modo === "saldo_completo") {
    cobrado = saldo;
  } else {
    cobrado = Number(input.montoCentavos);
    if (!Number.isSafeInteger(cobrado) || cobrado <= 0) throw new CashPaymentError(400, "El monto debe ser mayor que cero");
    if (modo === "exacto" && cobrado > saldo) throw new CashPaymentError(409, "El monto excede el saldo pendiente real del cargo");
  }
  const aplicado = Math.min(cobrado, saldo);
  const excedente = cobrado - aplicado;
  const nuevoEstado = aplicado >= saldo ? "pagado" : "parcial";

  // El pago registra el total recibido (cuadre de caja); la aplicación, solo lo que cubre el cargo.
  const pay = await client.query(
    `INSERT INTO payments (tenant_id, charge_id, guardian_id, metodo, referencia_pasarela, monto_centavos, fecha_pago, estado)
     VALUES ($1, $2, NULL, $3, $4, $5, ${SCHOOL_TODAY_SQL}, 'exitoso') RETURNING id`,
    [tenantId, chargeId, metodo, referencia, cobrado],
  );
  const paymentId = Number(pay.rows[0].id);
  await client.query(
    `INSERT INTO payment_applications (payment_id, charge_id, amount_centavos, applied_at) VALUES ($1, $2, $3, NOW())`,
    [paymentId, chargeId, aplicado],
  );
  await client.query(`UPDATE charges SET estado = $2, updated_at = NOW() WHERE id = $1 AND tenant_id = $3`, [chargeId, nuevoEstado, tenantId]);

  if (excedente > 0) {
    if (modo !== "con_cambio") throw new CashPaymentError(500, "Excedente inesperado");
    const family = await client.query(`SELECT family_id FROM family_students WHERE student_id = $1 LIMIT 1`, [charge.student_id]);
    await client.query(
      `INSERT INTO family_credits (tenant_id, campus_id, family_id, student_id, payment_id, amount_centavos, origen, descripcion)
       VALUES ($1, $2, $3, $4, $5, $6, 'excedente_caja', $7)`,
      [
        tenantId, campusId, family.rows[0]?.family_id ?? null, charge.student_id, paymentId, excedente,
        `Cambio en cobro de caja — pago $${(cobrado / 100).toFixed(2)}, cargo $${(saldo / 100).toFixed(2)}`,
      ],
    );
  }

  return {
    paymentId, montoCobradoCentavos: cobrado, montoAplicadoCentavos: aplicado, excedenteCentavos: excedente,
    saldoAnteriorCentavos: saldo, nuevoEstado, charge: { student_id: Number(charge.student_id) },
  };
}
