import { SCHOOL_TODAY_SQL, schoolDate } from "@shared/school-date";
import type { Express } from "express";
import { registerGuardianInstitutionRoute } from "./guardian-institution";
import { centavos, pesosToCentavos } from "../lib/financial-input";
import { createHash } from "node:crypto";
import { settleConfirmedStripePaymentIntent } from "../lib/stripe-spei-settlement";
import type { StripePaymentIntentResult } from "../lib/stripe-card-settlement";
import { pool, db } from "../db";
import { enqueueAuditLog } from "../audit-retry";
import { eq, and, gte, lt, count } from "drizzle-orm";
import { storage } from "../storage";
import { authenticateToken, requireAuth, requireSuperAdmin, authenticateGuardian, checkCampusTenant, upload, esmRequire, JWT_SECRET, hasPermissionForUser} from "./shared";
import { MODULES, ACTIONS } from "@shared/permissions";
import { students, guardians, student_guardian, charges, payments, concepts, scholarships, invoices, payment_due_dates, payment_due_date_periods, payment_surcharge_rules, families, family_students, payment_applications, payment_events, institutional_credentials, institutional_info } from "@shared/schema";
import { insertPaymentSchema, insertChargeSchema } from "@shared/schema";
import { levelFromNivelEscolar } from "@shared/academic-levels";
import { DUE_DATE_MONTHS, validateConceptFields } from "../lib/config-input";
import { chargePeriodKey, isPeriodDuplicate, studentsWithPeriodCharge } from "../lib/charge-period";
import { wsManager } from "../websocket-manager";
import { seedAdmissionsData } from "../seed-admissions-data";
import * as XLSX from "xlsx";
import { z } from "zod/v4";
import bcrypt from "bcrypt";
import { NotificationSystem as ServerNotificationSystem } from '../notification-system';
import Stripe from "stripe";
import { getActiveStripeAccountForCampus } from "./campus-payment";
import { chargeBalance } from "../../shared/charge-balance";
import { resolveEffectiveScholarship } from "../lib/scholarship-engine";
import { parseProgressiveSurchargeTiers } from "../lib/surcharge-calculator";
import {
  billingPeriodForConcept,
  DueDateResolutionError,
  resolveConfiguredDueDate,
  usesConfiguredDueDate,
} from "../lib/due-date-resolver";
import { syncBlockReason } from "../lib/bridge-notify/freshness";
import { publicErrorMessage } from "../lib/public-error";

function sendDueDateResolutionError(res: any, error: unknown): boolean {
  if (!(error instanceof DueDateResolutionError)) return false;
  res.status(error.statusCode).json({ code: error.code, message: error.message });
  return true;
}

type CompleteSurchargePayload = {
  concepto_id: number | null;
  dias_gracia: number;
  tipo: "porcentaje" | "fijo" | "progresivo";
  porcentaje: string | null;
  monto_fijo_centavos: number | null;
  reglas_progresivas: string | null;
  monto_maximo_centavos: number | null;
  modo_acumulacion: "ninguno" | "incremento_fijo" | "compuesto";
  tipo_incremento_mensual: "monto" | "porcentaje" | null;
  incremento_mensual_centavos: number | null;
  incremento_mensual_porcentaje: string | null;
  fecha_inicio_acumulacion: string | null;
  aplica_fines_semana: boolean;
  aplica_festivos: boolean;
  activo: boolean;
};

function normalizeCompleteSurchargePayload(
  body: any,
  requireConcept = true,
): { value?: CompleteSurchargePayload; error?: string } {
  const hasConcept = body?.concepto_id !== undefined && body?.concepto_id !== null && body?.concepto_id !== "";
  const conceptId = hasConcept ? Number(body.concepto_id) : null;
  const graceDays = Number(body?.dias_gracia ?? 0);
  const typeMap: Record<string, CompleteSurchargePayload["tipo"]> = {
    porcentaje_fijo: "porcentaje",
    monto_fijo: "fijo",
    porcentaje_diario: "progresivo",
  };
  const tipo = typeMap[body?.tipo_calculo];

  if (requireConcept && (!Number.isSafeInteger(conceptId) || !conceptId || conceptId <= 0)) {
    return { error: "Selecciona un concepto válido" };
  }
  if (!requireConcept && hasConcept && (!Number.isSafeInteger(conceptId) || !conceptId || conceptId <= 0)) {
    return { error: "Selecciona un concepto válido" };
  }
  if (!tipo) return { error: "Tipo de cálculo inválido" };
  if (!Number.isSafeInteger(graceDays) || graceDays < 0) {
    return { error: "Los días de gracia deben ser un entero no negativo" };
  }

  const percentage = Number(body?.porcentaje_recargo);
  const fixedCents = body?.monto_fijo == null || body.monto_fijo === "" ? NaN : pesosToCentavos(body.monto_fijo, true);
  const maximumInput = body?.monto_maximo;
  const maximumCents = maximumInput === "" || maximumInput == null
    ? null
    : pesosToCentavos(maximumInput, true);

  if (tipo === "porcentaje" && (!Number.isFinite(percentage) || percentage < 0 || percentage > 100)) {
    return { error: "El porcentaje debe estar entre 0 y 100" };
  }
  if (tipo === "fijo" && (!Number.isSafeInteger(fixedCents) || fixedCents <= 0)) {
    return { error: "El monto fijo debe ser mayor a 0" };
  }
  if (maximumCents !== null && (!Number.isSafeInteger(maximumCents) || maximumCents <= 0)) {
    return { error: "El monto máximo debe ser mayor a 0" };
  }

  const progressiveTiers = tipo === "progresivo"
    ? parseProgressiveSurchargeTiers(body?.reglas_progresivas)
    : null;
  if (tipo === "progresivo" && !progressiveTiers) {
    return { error: "Define tramos progresivos válidos, sin traslapes" };
  }

  const mode = body?.modo_acumulacion ?? "ninguno";
  if (mode !== "ninguno" && mode !== "incremento_fijo" && mode !== "compuesto") {
    return { error: "Modo de acumulación inválido" };
  }
  const activationDate = body?.fecha_inicio_acumulacion;
  const validActivationDate = typeof activationDate === "string"
    && /^\d{4}-\d{2}-\d{2}$/.test(activationDate)
    && !Number.isNaN(new Date(`${activationDate}T12:00:00`).getTime());
  if (mode !== "ninguno" && !validActivationDate) {
    return { error: "La fecha de inicio es obligatoria para un recargo acumulable" };
  }

  const monthlyIncrementType = body?.tipo_incremento_mensual;
  const monthlyFixedCents = body?.incremento_mensual == null || body.incremento_mensual === ""
    ? NaN : pesosToCentavos(body.incremento_mensual, true);
  const monthlyPercentage = Number(body?.incremento_mensual_porcentaje);
  if (mode === "incremento_fijo") {
    if (monthlyIncrementType !== "monto" && monthlyIncrementType !== "porcentaje") {
      return { error: "Selecciona si el incremento mensual es por monto o porcentaje" };
    }
    if (monthlyIncrementType === "monto" && (!Number.isSafeInteger(monthlyFixedCents) || monthlyFixedCents <= 0)) {
      return { error: "El incremento mensual debe ser un monto mayor a 0" };
    }
    if (monthlyIncrementType === "porcentaje" && (!Number.isFinite(monthlyPercentage) || monthlyPercentage < 0 || monthlyPercentage > 100)) {
      return { error: "El incremento mensual porcentual debe estar entre 0 y 100" };
    }
  }
  if (mode === "compuesto" && tipo !== "porcentaje") {
    return { error: "El modo compuesto requiere un recargo base por porcentaje" };
  }

  return {
    value: {
      concepto_id: conceptId,
      dias_gracia: graceDays,
      tipo,

      porcentaje: tipo === "porcentaje" ? percentage.toFixed(2) : null,
      monto_fijo_centavos: tipo === "fijo" ? fixedCents : null,
      reglas_progresivas: progressiveTiers ? JSON.stringify(progressiveTiers) : null,
      monto_maximo_centavos: maximumCents,
      modo_acumulacion: mode,
      tipo_incremento_mensual: mode === "incremento_fijo" ? monthlyIncrementType : null,
      incremento_mensual_centavos: mode === "incremento_fijo" && monthlyIncrementType === "monto"
        ? monthlyFixedCents
        : null,
      incremento_mensual_porcentaje: mode === "incremento_fijo" && monthlyIncrementType === "porcentaje"
        ? monthlyPercentage.toFixed(2)
        : null,
      fecha_inicio_acumulacion: mode === "ninguno" ? null : activationDate,
      aplica_fines_semana: Boolean(body?.aplica_fines_semana),
      aplica_festivos: Boolean(body?.aplica_festivos),
      activo: body?.activo !== undefined ? Boolean(body.activo) : true,
    },
  };
}

function legacyPaymentConfigWriteGone(_req: any, res: any) {
  return res.status(410).json({
    code: "LEGACY_PAYMENT_CONFIG_ENDPOINT_GONE",
    message: "Este endpoint de configuración fue retirado para escritura. Usa /configuracion-pagos-completa.",
  });
}

/**
 * Subconjunto de la API de Stripe necesario para guardian/pagar.
 * Permite inyectar un mock en tests sin tocar el singleton global.
 */
export type StripeGuardianClient = {
  customers?: {
    create: (params: {
      name?: string;
      email?: string;
      phone?: string;
      metadata?: Record<string, string>;
    }) => Promise<{ id: string }>;
  };
  paymentIntents: {
    create: (params: {
      amount: number;
      currency: string;
      customer?: string;
      payment_method?: string;
      confirm?: boolean;
      payment_method_types?: Array<"customer_balance" | "card">;
      payment_method_options?: {
        customer_balance?: {
          funding_type: "bank_transfer";
          bank_transfer: { type: "mx_bank_transfer" };
        };
      };
      automatic_payment_methods?: { enabled: boolean; allow_redirects?: "always" | "never" };
      transfer_data?: { destination: string };
      application_fee_amount?: number;
      metadata?: Record<string, string>;
    }, options?: { idempotencyKey: string }) => Promise<StripePaymentIntentResult>;
    cancel: (id: string) => Promise<{ id: string }>;
  };
};

// SDK inicializado una sola vez por módulo (misma clave que campus-payment.ts).
const defaultStripeGuardian: StripeGuardianClient = new Stripe(
  process.env.STRIPE_SECRET_KEY!,
  { apiVersion: "2025-05-28.basil" as any }
) as unknown as StripeGuardianClient;

export async function registerGuardianRoutes(
  app: Express,
  stripeOverride?: StripeGuardianClient
): Promise<void> {
  registerGuardianInstitutionRoute(app);
  const sg = stripeOverride ?? defaultStripeGuardian;
  /**
   * POST /api/guardian/spei-intent
   *
   * Crea un PaymentIntent SPEI pendiente; NO marca cargos como pagados. El
   * webhook firmado payment_intent.succeeded completa después el mismo ledger
   * atómico que los otros pagos (payment_application + charges = pagado).
   *
   * Tarjeta conserva el flujo existente POST /api/guardian/pagar sin cambios.
   */
  app.post("/api/guardian/spei-intent", authenticateGuardian, async (req: any, res: any) => {
    try {
      const guardianId = Number(req.guardian.id);
      const tenantId = Number(req.guardian.tenant_id);
      const campusId = Number(req.guardian.campus_id);
      const { charge_ids } = req.body as { charge_ids?: unknown };

      if (!Array.isArray(charge_ids) || charge_ids.length === 0) {
        return res.status(400).json({ message: "Se requiere al menos un cargo" });
      }

      const uniqueChargeIds = Array.from(new Set(charge_ids.map(Number)));
      if (uniqueChargeIds.some((id) => !Number.isInteger(id) || id <= 0)) {
        return res.status(400).json({ message: "Los cargos seleccionados no son válidos" });
      }

      const stripeConnectAccountId = await getActiveStripeAccountForCampus(campusId, tenantId);
      if (!stripeConnectAccountId) {
        return res.status(409).json({
          message: "Tu plantel aún no tiene pagos por transferencia habilitados",
        });
      }

      // IDOR: todos los cargos deben corresponder al tutor autenticado. Calculamos
      // el monto de cada uno antes de la llamada remota; lo confirmamos de nuevo
      // con FOR UPDATE antes de persistir los pagos pendientes.
      const requestedCharges: Array<{ id: number; amount: number }> = [];
      for (const chargeId of uniqueChargeIds) {
        const charge = await storage.getChargeByGuardian(chargeId, guardianId);
        if (!charge) {
          return res.status(403).json({
            message: `Acceso denegado: el cargo ${chargeId} no pertenece a tus alumnos`,
          });
        }

        const balance = await pool.query(
          `SELECT c.monto_base_centavos, c.beca_aplicada, c.recargo_aplicado_centavos, c.estado,
                  COALESCE(SUM(pa.amount_centavos), 0)::bigint AS ya_pagado
             FROM charges c
             JOIN students s ON s.id = c.student_id
             LEFT JOIN payment_applications pa ON pa.charge_id = c.id
            WHERE c.id = $1 AND c.tenant_id = $2 AND s.tenant_id = $2 AND s.campus_id = $3
            GROUP BY c.id`,
          [chargeId, tenantId, campusId],
        );
        if (!balance.rows.length) {
          return res.status(404).json({ message: `Cargo ${chargeId} no encontrado` });
        }
        const row = balance.rows[0] as any;
        // Mismo saldo que la tarjeta: monto menos beca, más recargo, menos lo ya aplicado.
        const amount = chargeBalance(row).pendiente_centavos;
        if (amount <= 0) {
          return res.status(409).json({ message: `El cargo ${chargeId} ya no tiene saldo pendiente` });
        }
        requestedCharges.push({ id: chargeId, amount });
      }

      const guardianResult = await pool.query(
        `SELECT id, stripe_customer_id,
                COALESCE(nombre_completo, CONCAT_WS(' ', nombres, apellido_paterno, apellido_materno)) AS nombre,
                COALESCE(email, correo_institucional_familiar) AS email,
                COALESCE(telefono, celular) AS telefono
           FROM guardians
          WHERE id = $1`,
        [guardianId],
      );
      if (!guardianResult.rows.length) {
        return res.status(401).json({ message: "Tutor no encontrado" });
      }

      const guardian = guardianResult.rows[0] as {
        id: number;
        stripe_customer_id: string | null;
        nombre: string | null;
        email: string | null;
        telefono: string | null;
      };
      let customerId = guardian.stripe_customer_id;
      if (!customerId) {
        if (!sg.customers) {
          throw new Error("El cliente Stripe no soporta creación de Customers");
        }
        const customer = await sg.customers.create({
          name: guardian.nombre || undefined,
          email: guardian.email || undefined,
          phone: guardian.telefono || undefined,
          metadata: { guardian_id: String(guardianId) },
        });

        // El WHERE evita reemplazar el Customer persistido por una petición
        // concurrente. Si otra petición ganó, reutilizamos su id canónico.
        const persisted = await pool.query(
          `UPDATE guardians
              SET stripe_customer_id = $1, updated_at = NOW()
            WHERE id = $2 AND stripe_customer_id IS NULL
          RETURNING stripe_customer_id`,
          [customer.id, guardianId],
        );
        customerId =
          (persisted.rows[0] as { stripe_customer_id?: string } | undefined)?.stripe_customer_id ??
          (await pool.query(
            `SELECT stripe_customer_id FROM guardians WHERE id = $1`,
            [guardianId],
          )).rows[0]?.stripe_customer_id;
      }
      if (!customerId) {
        throw new Error("No se pudo asociar el Customer de Stripe al tutor");
      }

      const amount = requestedCharges.reduce((sum, charge) => sum + charge.amount, 0);
      const paymentIntent = await sg.paymentIntents.create({
        amount,
        currency: "mxn",
        customer: customerId,
        payment_method_types: ["customer_balance", "card"],
        payment_method_options: {
          customer_balance: {
            funding_type: "bank_transfer",
            bank_transfer: { type: "mx_bank_transfer" },
          },
        },
        transfer_data: { destination: stripeConnectAccountId },
        // Regla de negocio: EduPay no descuenta comisión transaccional.
        application_fee_amount: 0,
        metadata: {
          edupay_payment_flow: "spei_bank_transfer",
          guardian_id: String(guardianId),
          campus_id: String(campusId),
          tenant_id: String(tenantId),
          charge_ids: requestedCharges.map((charge) => charge.id).join(","),
        },
      });
      if (!paymentIntent.client_secret) {
        throw new Error("Stripe no devolvió el secreto del intento de pago");
      }

      // No sostenemos locks mientras hablamos con Stripe. La segunda lectura,
      // con FOR UPDATE, hace que no guardemos un intento para un saldo cambiado.
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const persistedAmounts: Array<{ chargeId: number; amount: number }> = [];
        for (const requested of [...requestedCharges].sort((a, b) => a.id - b.id)) {
          const locked = await client.query(
            `SELECT id, monto_base_centavos, beca_aplicada, recargo_aplicado_centavos, estado
               FROM charges
              WHERE id = $1 AND tenant_id = $2
              FOR UPDATE`,
            [requested.id, tenantId],
          );
          if (!locked.rows.length) {
            throw new Error(`Cargo ${requested.id} no encontrado al registrar SPEI`);
          }
          const row = locked.rows[0] as any;
          if (["pagado", "cancelado"].includes(row.estado)) {
            throw new Error(`El cargo ${requested.id} ya fue ${row.estado}`);
          }
          const applied = await client.query(
            `SELECT COALESCE(SUM(amount_centavos), 0)::bigint AS ya_pagado
               FROM payment_applications
              WHERE charge_id = $1`,
            [requested.id],
          );
          const actualAmount = chargeBalance({
            ...row,
            ya_pagado: (applied.rows[0] as { ya_pagado: string | number }).ya_pagado,
          }).pendiente_centavos;
          if (actualAmount !== requested.amount || actualAmount <= 0) {
            throw new Error(`El saldo del cargo ${requested.id} cambió; inicia el pago nuevamente`);
          }
          persistedAmounts.push({ chargeId: requested.id, amount: actualAmount });
        }

        const pending = await client.query(
          `SELECT charge_id
             FROM payments
            WHERE charge_id = ANY($1::int[]) AND estado = 'pendiente'
            FOR UPDATE`,
          [persistedAmounts.map((entry) => entry.chargeId)],
        );
        if (pending.rows.length) {
          throw new Error("Ya hay una transferencia pendiente para uno de los cargos seleccionados");
        }

        for (const entry of persistedAmounts) {
          await client.query(
            `INSERT INTO payments
               (tenant_id, charge_id, guardian_id, metodo, referencia_pasarela,
                monto_centavos, fecha_pago, estado)
             VALUES ($1, $2, $3, 'spei', $4, $5, ${SCHOOL_TODAY_SQL}, 'pendiente')`,
            [tenantId, entry.chargeId, guardianId, paymentIntent.id, entry.amount],
          );
        }
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        sg.paymentIntents.cancel(paymentIntent.id).catch((cancelError: any) =>
          console.error("[guardian/spei-intent] No se pudo cancelar PI:", cancelError.message),
        );
        throw error;
      } finally {
        client.release();
      }

      return res.status(201).json({
        payment_intent_id: paymentIntent.id,
        client_secret: paymentIntent.client_secret,
        status: paymentIntent.status,
        message: "Transferencia lista. Sigue las instrucciones de tu banco para completar el pago.",
      });
    } catch (error: any) {
      console.error("[guardian/spei-intent] No se pudo crear intento:", error.message);
      return res.status(422).json({
        message: publicErrorMessage(error, "No se pudo preparar la transferencia"),
      });
    }
  });

  // Guardian pagar alias — acepta array de charge_ids y procesa cada uno
  /**
   * POST /api/guardian/pagar
   *
   * Paga uno o varios cargos en un array de charge_ids.
   * Cada cargo se procesa en su propia transacción atómica:
   *   BEGIN → SELECT FOR UPDATE (lock) → saldo real → INSERT payment →
   *   INSERT payment_application → UPDATE charges → COMMIT
   * El lock con FOR UPDATE serializa requests concurrentes: si dos peticiones
   * llegan simultáneamente para el mismo cargo, la segunda leerá estado='pagado'
   * después de que la primera haga commit y recibirá 409.
   * No soporta pagos parciales: paga siempre el saldo pendiente completo.
   */
  app.post("/api/guardian/pagar", authenticateGuardian, async (req: any, res: any) => {
    try {
      const guardianId = req.guardian.id;
      const tenantId   = req.guardian.tenant_id;

      const { charge_ids, metodo_pago = "tarjeta", payment_method_id } = req.body;
      if (!charge_ids || !Array.isArray(charge_ids) || charge_ids.length === 0) {
        return res.status(400).json({ message: "Se requiere al menos un cargo" });
      }
      if (!charge_ids.every((id: unknown) => Number.isSafeInteger(id) && Number(id) > 0)) {
        return res.status(400).json({ message: "Los cargos deben ser identificadores válidos" });
      }
      if (metodo_pago !== "tarjeta" || typeof payment_method_id !== "string" || !payment_method_id.trim()) {
        return res.status(422).json({ message: "Pago con tarjeta no disponible por ahora. No se realizó ningún cobro." });
      }
      for (const id of charge_ids) {
        const owned = await storage.getChargeByGuardian(id, guardianId);
        if (!owned || Number(owned.tenant_id) !== Number(tenantId)) {
          return res.status(403).json({ message: "El cargo no pertenece a los alumnos de este tutor" });
        }
      }

      // ── Check Stripe Connect una vez por request (una query, todos los cargos) ───
      const guardianCampusId: number = req.guardian.campus_id;
      const stripeConnectAccountId = await getActiveStripeAccountForCampus(guardianCampusId, tenantId);
      if (!stripeConnectAccountId) {
        return res.status(422).json({ message: "Pago con tarjeta no disponible por ahora. Tu escuela aún no lo tiene habilitado. No se realizó ningún cobro." });
      }

      const results: {
        charge_id: number;
        payment_id: number | null;
        monto_centavos: number;
        cfdi: null;
        status: string;
        payment_intent_id: string;
        via_stripe_connect: boolean;
        needs_liquidacion_manual: boolean;
      }[] = [];

      for (const chargeId of Array.from(new Set<number>(charge_ids))) {
        // ── IDOR: el cargo debe pertenecer a un alumno del guardián (lectura, fuera de txn) ──
        const chargeOwned = await storage.getChargeByGuardian(chargeId, guardianId);
        if (!chargeOwned) {
          return res.status(403).json({
            message: `Acceso denegado: el cargo ${chargeId} no pertenece a los alumnos de este tutor`,
          });
        }
        const tenantIdLote = (chargeOwned as any).tenant_id ?? tenantId;

        // ── Stripe PaymentIntent ANTES de la transacción DB ─────────────────
        // Se crea fuera de la txn para no mantener locks DB durante red externa.
        let pi: StripePaymentIntentResult;
        let saldoPrevio: number;

          // Pre-leer saldo (optimista, sin lock) solo para el monto del PaymentIntent.
          // La txn DB lo reconfirma con FOR UPDATE antes de insertar el pago.
          const preRes = await pool.query(
            `SELECT c.monto_base_centavos, c.beca_aplicada, c.recargo_aplicado_centavos,
                    COALESCE(SUM(pa.amount_centavos), 0)::bigint AS ya_pagado
               FROM charges c
                JOIN students s ON s.id = c.student_id
               LEFT JOIN payment_applications pa ON pa.charge_id = c.id
               WHERE c.id = $1 AND c.tenant_id = $2 AND s.tenant_id = $2 AND s.campus_id = $3
              GROUP BY c.monto_base_centavos, c.beca_aplicada, c.recargo_aplicado_centavos`,
            [chargeId, tenantIdLote, guardianCampusId]
          );
          if (!preRes.rows.length) {
            return res.status(404).json({ message: `Cargo ${chargeId} no encontrado` });
          }
          const pre = preRes.rows[0] as any;
          saldoPrevio = chargeBalance(pre).pendiente_centavos;
          if (saldoPrevio <= 0) {
            return res.status(409).json({ message: `El cargo ${chargeId} ya tiene saldo cero` });
          }

          try {
            pi = await sg.paymentIntents.create({
              amount:   saldoPrevio,
              currency: "mxn",
              payment_method: payment_method_id as string,
              confirm:  true,
              // Requerido con confirm:true para no necesitar return_url.
              // allow_redirects:"never" garantiza que solo se usen métodos no-redirect
              // (tarjeta), que es el único método que soporta el portal de padres.
              automatic_payment_methods: { enabled: true, allow_redirects: "never" },
              transfer_data: { destination: stripeConnectAccountId! },
              // application_fee_amount = 0: decisión de arquitectura permanente.
              // Refereence monetiza con cuota SaaS por número de alumnos, facturada
              // directamente a la escuela y completamente fuera del flujo de Stripe Connect.
              // Cobrar comisión por transacción encarecería el producto al padre, lo que
              // contradice el modelo de negocio. Este campo NO es un placeholder olvidado.
              application_fee_amount: 0,
              metadata: {
                charge_id:   chargeId.toString(),
                guardian_id: guardianId.toString(),
                campus_id:   guardianCampusId.toString(),
                  tenant_id: tenantIdLote.toString(),
                  stripe_account_id: stripeConnectAccountId,
                  edupay_payment_flow: "guardian_card",
              },
            }, {
              idempotencyKey: createHash("sha256")
                .update(`guardian-card:${tenantIdLote}:${guardianId}:${chargeId}:${saldoPrevio}`)
                .digest("hex"),
            });
          } catch (stripeErr: any) {
            // Stripe rechazó: DB intacta, sin locks, sin transacciones abiertas.
            console.error(`[guardian/pagar] Stripe rechazó cargo ${chargeId}:`, stripeErr.message);
            return res.status(402).json({
              message:   "El pago fue rechazado por el procesador de pagos",
              charge_id: chargeId,
            });
          }
        const settlement = pi.status === "succeeded"
          ? await settleConfirmedStripePaymentIntent(pi, "sdk-response", JSON.stringify(pi))
          : null;
        const paymentId = settlement && "paymentIds" in settlement ? settlement.paymentIds[0] ?? null : null;
        if (pi.status === "succeeded" && paymentId === null) {
          throw new Error("Stripe confirmó el cobro pero no se pudo liquidar su ledger");
        }

        results.push({
          charge_id:                chargeId,
          payment_id:               paymentId,
          monto_centavos:           saldoPrevio,
          cfdi:                     null,
          status:                   pi.status,
          payment_intent_id:        pi.id,
          via_stripe_connect:       true,
          needs_liquidacion_manual: false,
        });
      }

      const confirmed = results.filter(result => result.payment_id !== null && result.status === "succeeded");
      if (confirmed.length) wsManager.notifyPaymentUpdate(confirmed[0], "create", {
        campus_id:  req.guardian.campus_id,
        tenant_id:  req.guardian.tenant_id,
        created_by: guardianId,
      });

      res.status(confirmed.length === results.length ? 200 : 202).json({
        success: confirmed.length === results.length,
        status: confirmed.length === results.length ? "succeeded" : results.find(result => result.status !== "succeeded")?.status,
        payments: results,
        message: confirmed.length === results.length
          ? `${confirmed.length} pago(s) confirmado(s)`
          : "El pago aún no está confirmado. No repitas el cobro; consulta su estado más tarde.",
      });
    } catch (error: any) {
      res.status(500).json({ message: "No se pudo confirmar el registro del pago. No repitas el cobro; consulta su estado más tarde." });
    }
  });

  // ADMISSIONS DATA SEEDING - ENDPOINT ESPECÍFICO
  app.post("/api/seed-admissions-data", authenticateToken, async (req, res) => {
    try {
      await seedAdmissionsData();
      res.json({ message: "Datos de admisiones generados exitosamente" });
    } catch (error: any) {
      res.status(500).json({ error: "Error generando datos de admisiones", details: "Ver logs del servidor" });
    }
  });

  // R5 RETIRADO — GET /api/charges/export eliminado (migrado a RPT-03)
  // Usar POST /api/reportes/cobranza/exportar (formato: 'excel' | 'pdf')
  // Implementación en server/routes/reportes-cobranza.ts

  // GENERATE CHARGES - ENDPOINT PARA GENERAR CARGOS CON CONFIGURACIÓN FLEXIBLE
  app.post("/api/charges/generate", authenticateToken, async (req: any, res: any) => {
    try {
      // Misma guarda que generar-mensual y cargos extraordinarios (Q-09, Q-39): la vista previa también la exige.
      if (!hasPermissionForUser(req.user, MODULES.CHARGES, ACTIONS.CREATE)) {
        return res.status(403).json({ message: "Sin permisos para generar cargos" });
      }
      const {
        concepto,
        tipo_generacion,
        nivel_academico,
        fecha_emision,
        fecha_vencimiento,
        aplicar_becas,
        incluir_recargos,
        dry_run,             // si true: calcula y devuelve preview sin crear nada en BD
        ciclo_escolar,       // ciclo opcional; por defecto el actual
        descripcion,         // para cargos extraordinarios
        monto_manual,        // monto en centavos para cargos extraordinarios manuales
        product_id,          // ID de producto del catálogo → precio derivado por nivel; gana sobre monto_manual
        student_id,          // alumno puntual opcional para cargos extraordinarios
        es_adeudo_migrado,   // bandera de adeudo heredado — exime de recargo sin importar el concepto
      } = req.body;
      const esAdeudoMigrado = !!es_adeudo_migrado;

      const userCampusId  = req.user.campus_id;
      const userTenantId  = req.user.tenant_id;
      const isDryRun      = !!dry_run;

      // Con SYNC_BLOCK_STALE_MINUTES definido no se crean cargos reales mientras los datos del Dashboard estén sin
      // confirmar (sincronización abortada, ausente o vencida): un cargo sobre un alumno o tutor desactualizado sale mal.
      // La vista previa (dry_run) no escribe nada y no se bloquea.
      if (!isDryRun) {
        const bloqueo = await syncBlockReason(pool, Number(userTenantId));
        if (bloqueo) return res.status(409).json({ message: bloqueo, code: "SYNC_STALE" });
      }

      // Validación básica de montos para cargos extraordinarios
      if (monto_manual !== undefined) {
        const montoNum = Number(monto_manual);
        if (!Number.isFinite(montoNum) || montoNum <= 0) {
          return res.status(400).json({ message: "El monto debe ser un número positivo mayor a cero" });
        }
      }

      // Validar fechas
      if (fecha_emision && fecha_vencimiento && fecha_vencimiento < fecha_emision) {
        return res.status(400).json({ message: "La fecha de vencimiento no puede ser anterior a la fecha de emisión" });
      }

      // ── Validar producto del catálogo (si viene product_id) ─────────────────
      // product_id gana sobre monto_manual: si ambos vienen, el precio del catálogo
      // se usa y monto_manual se ignora silenciosamente para evitar que un operador
      // pueda sobreescribir el precio oficial por error de UI.
      let productForPricing: any = null;
      if (product_id !== undefined && product_id !== null) {
        const productRow = await pool.query(
          `SELECT id, campus_id, tenant_id, nombre, categoria,
                  precio_kinder, precio_primaria, precio_secundaria, precio_bachillerato
           FROM products WHERE id = $1 AND campus_id = $2 AND tenant_id = $3`,
          [Number(product_id), userCampusId, userTenantId],
        );
        // Un producto de otro campus o de otra escuela responde igual que uno inexistente.
        if (productRow.rows.length === 0) {
          return res.status(404).json({ message: "Producto no encontrado en el catálogo" });
        }
        productForPricing = productRow.rows[0] as any;
      }

      // Resolver concepto: por nombre para cargos normales, o crear ad-hoc para extraordinarios
      let concept: any = null;
      if (concepto) {
        const allConcepts = await storage.getConceptsByCampus(userCampusId);
        concept = allConcepts.find((c: any) => c.nombre === concepto);
        if (!concept) return res.status(404).json({ message: "Concepto no encontrado" });
      } else if (descripcion && monto_manual && !isDryRun) {
        // Cargo extraordinario: crear un concepto ad-hoc para que los JOINs funcionen
        const montoNum = centavos(monto_manual);
        const existingConcept = await pool.query(
          `SELECT id FROM concepts WHERE campus_id = $1 AND nombre = $2 AND tipo = 'extra' LIMIT 1`,
          [userCampusId, descripcion]
        ).catch(() => ({ rows: [] }));
        if ((existingConcept.rows as any[]).length > 0) {
          concept = { id: (existingConcept.rows as any[])[0].id, monto_centavos: montoNum, tipo: "extra", periodicidad: "eventual" };
        } else {
          const newConcept = await pool.query(
            `INSERT INTO concepts (campus_id, tenant_id, nombre, tipo, periodicidad, monto_centavos, iva)
             VALUES ($1, $2, $3, 'extra', 'eventual', $4, false) RETURNING id`,
            [userCampusId, userTenantId, descripcion, montoNum]
          );
          concept = { id: (newConcept.rows as any[])[0].id, monto_centavos: montoNum, tipo: "extra", periodicidad: "eventual" };
        }
      }
      if (!concept && productForPricing && !isDryRun) {
        const existingConcept = await pool.query(
          `SELECT id, tipo, periodicidad, monto_centavos FROM concepts WHERE campus_id = $1 AND nombre = $2 LIMIT 1`,
          [userCampusId, productForPricing.nombre],
        );
        if (existingConcept.rows.length > 0) {
          concept = { id: (existingConcept.rows[0] as any).id };
        } else {
          const highestProductPrice = Math.max(
            Number(productForPricing.precio_kinder || 0),
            Number(productForPricing.precio_primaria || 0),
            Number(productForPricing.precio_secundaria || 0),
            Number(productForPricing.precio_bachillerato || 0),
          );
          const newConcept = await pool.query(
            `INSERT INTO concepts (campus_id, tenant_id, nombre, tipo, periodicidad, monto_centavos, iva)
             VALUES ($1, $2, $3, $4, 'unica', $5, false)
             RETURNING id`,
            [
              userCampusId,
              userTenantId,
              productForPricing.nombre,
              String(productForPricing.categoria || "OTROS").toLowerCase(),
              highestProductPrice,
            ],
          );
          concept = { id: (newConcept.rows[0] as any).id, tipo: "extra", periodicidad: "unica" };
        }
      }

      // Filtrar alumnos
      const allStudents = await storage.getStudentsByCampus(userCampusId);
      let targetStudents = allStudents.filter((s: any) => s.status === 'activo');
      if (student_id !== undefined && student_id !== null && student_id !== "") {
        const targetStudent = targetStudents.find((student: any) => Number(student.id) === Number(student_id));
        if (!targetStudent) {
          return res.status(404).json({ message: "Alumno activo no encontrado en este campus" });
        }
        targetStudents = [targetStudent];
      } else if (nivel_academico && String(nivel_academico).toLowerCase() !== "todos") {
        const requestedAcademicLevel = String(nivel_academico).toUpperCase();
        targetStudents = targetStudents.filter((student: any) => {
          return levelFromNivelEscolar(student.nivel_escolar) === requestedAcademicLevel;
        });
      }

      const chargesCreated: any[] = [];
      const chargesSummary: any[] = [];
      const defaultIssueDate = schoolDate();
      const issueDate = fecha_emision || defaultIssueDate;
      let resolvedDueDate: string | undefined;
      if (concept && usesConfiguredDueDate(concept.periodicidad)) {
        resolvedDueDate = (await resolveConfiguredDueDate(pool, {
          tenantId: userTenantId,
          campusId: userCampusId,
          conceptId: Number(concept.id),
          issueDate,
          billingPeriod: billingPeriodForConcept(concept.periodicidad, req.body, issueDate),
        })).dueDate;
      } else {
        resolvedDueDate = fecha_vencimiento;
      }
      if (!resolvedDueDate) {
        return res.status(422).json({
          message: "Este concepto requiere una fecha de vencimiento explícita",
        });
      }

      // Q-33/Q-37: un solo cargo por alumno, concepto y periodo (solo conceptos periódicos; los extraordinarios se repiten).
      const esExtraordinario = ["extra", "extraordinario"].includes(String(concept?.tipo ?? "").toLowerCase());
      const periodo = concept && !esExtraordinario
        ? chargePeriodKey(concept.periodicidad, { ...req.body, ciclo_escolar: ciclo_escolar ?? "" }, issueDate)
        : null;
      const alreadyIssued = periodo && concept?.id ? await studentsWithPeriodCharge(pool, Number(concept.id), periodo) : new Set<number>();
      const skippedWithoutLevel: any[] = [];
      let alreadyExisted = 0;

      for (const student of targetStudents) {
        // El nivel sale de nivel_escolar; solo hace falta para el precio del catálogo. Sin nivel se omite, no se cobra como Primaria.
        const academicLevel = levelFromNivelEscolar((student as any).nivel_escolar);
        if (productForPricing && !academicLevel) {
          skippedWithoutLevel.push({ student_id: student.id, student_name: (student as any).nombre_completo, nivel_escolar: (student as any).nivel_escolar ?? null });
          continue;
        }
        if (alreadyIssued.has(Number(student.id))) { alreadyExisted++; continue; }

        // Monto base
        // Si hay product_id, el precio del catálogo gana siempre; monto_manual se ignora.
        let baseAmount: number;
        if (productForPricing) {
          const nivelCol = `precio_${String(academicLevel).toLowerCase()}`;
          const precio = Number(productForPricing[nivelCol] ?? 0);
          if (!precio || precio <= 0) {
            return res.status(422).json({
              message: `El producto "${productForPricing.nombre}" no tiene precio configurado para el nivel ${academicLevel}`,
              nivel:      academicLevel,
              student_id: student.id,
            });
          }
          baseAmount = precio;
        } else {
          baseAmount = monto_manual
            ? centavos(monto_manual)
            : concept?.monto_centavos ?? 0;
        }

        // Beca real — precisión a 2 decimales para no perder centavos
        let discountPct     = 0;   // porcentaje exacto con 2 decimales
        let discountCentavos = 0;  // fuente de verdad para el monto descontado
        const chargeDate = fecha_emision || defaultIssueDate;
        const scholarship = aplicar_becas
          ? await resolveEffectiveScholarship(pool, {
              studentId: Number(student.id),
              campusId: Number(userCampusId),
              tenantId: Number(userTenantId),
              chargeDate,
              conceptType: concept?.tipo ?? productForPricing?.categoria ?? null,
            })
          : null;
        if (scholarship && scholarship.effectivePercentage > 0) {
          discountPct = scholarship.effectivePercentage;
          discountCentavos = Math.round(baseAmount * discountPct / 100);
        }

        // Exención de recargo para adeudos migrados: un charge importado de sistemas
        // anteriores hereda el importe original sin acumular mora adicional.
        // La bandera esAdeudoMigrado (req.body.es_adeudo_migrado) es ortogonal al
        // concept_id: el concepto puede seguir siendo 'Colegiatura Agosto' para CFDI
        // mientras la exención de recargo actúa independientemente.
        const lateFee = (incluir_recargos && !esAdeudoMigrado)
          ? Math.floor(baseAmount * 0.05)
          : 0;
        const finalAmount = baseAmount - discountCentavos + lateFee;

        chargesSummary.push({
          student_id:         student.id,
          student_name:       (student as any).nombre_completo,
          grade:              (student as any).grado,
          academic_level:     academicLevel,
          base_amount:        baseAmount,
          beca_porcentaje:    discountPct,
          descuento_centavos: discountCentavos,
          recargo_centavos:   lateFee,
          total_centavos:     finalAmount,
          tiene_beca:         discountCentavos > 0,
        });

        if (!isDryRun) {
          let charge: any;
          try {
          charge = await storage.createCharge({
            student_id:                student.id,
            concept_id:                concept?.id ?? null,
            tenant_id:                 userTenantId ?? (student as any).tenant_id,
            ciclo_escolar:             ciclo_escolar || (() => { const [y, m] = schoolDate().split("-").map(Number); return m >= 8 ? `${y}-${y+1}` : `${y-1}-${y}`; })(),
            fecha_emision:             issueDate,
            fecha_vencimiento:         resolvedDueDate,
            monto_base_centavos:       baseAmount,
            beca_aplicada:             discountPct.toFixed(2),
            recargo_aplicado_centavos: lateFee,
            estado:                    "pendiente",
            es_adeudo_migrado:         esAdeudoMigrado,
            periodo,
          });
          } catch (insertError: any) {
            if (!isPeriodDuplicate(insertError)) throw insertError;
            alreadyExisted++;
            chargesSummary.pop();
            continue;
          }
          if (scholarship?.scholarshipId && discountPct > 0) {
            await pool.query(
              `INSERT INTO charge_scholarship_applications
                (charge_id, scholarship_id, tenant_id, effective_percentage, source)
               VALUES ($1,$2,$3,$4,$5)
               ON CONFLICT (charge_id, scholarship_id) DO NOTHING`,
              [charge.id, scholarship.scholarshipId, userTenantId, discountPct, scholarship.source],
            );
          }
          chargesCreated.push(charge);
        }
      }

      if (!isDryRun && chargesCreated.length > 0) {
        wsManager.notifyPaymentUpdate({
          charge_generation: true,
          charges_created: chargesCreated.length,
          concepto: concepto || descripcion,
          nivel_academico,
        }, 'create', {
          campus_id: userCampusId,
          tenant_id: userTenantId,
          created_by: req.user.id,
        });
      }

      const totalCentavos = chargesSummary.reduce((s, c) => s + c.total_centavos, 0);
      const conBeca       = chargesSummary.filter(c => c.tiene_beca).length;

      const response: any = {
        dry_run: isDryRun,
        total_alumnos:  chargesSummary.length,
        ya_existian:    alreadyExisted,
        omitidos_sin_nivel: skippedWithoutLevel,
        total_centavos: totalCentavos,
        alumnos_con_beca: conBeca,
        concepto:       concepto || descripcion || "Cargo manual",
        tipo_generacion,
        nivel_academico,
        summary: chargesSummary,
      };
      if (!isDryRun) {
        response.charges_created = chargesCreated.length;
        response.message = `Se generaron ${chargesCreated.length} cargos exitosamente`;
      }

      res.status(isDryRun ? 200 : 201).json(response);

    } catch (error: any) {
      if (sendDueDateResolutionError(res, error)) return;
      console.error("Error generating charges:", error);
      res.status(500).json({ message: "Error al generar cargos" });
    }
  });

  // INSTITUTIONAL CREDENTIALS ROUTES
  // Get institutional credentials for current user
  app.get("/api/profile/institutional-credentials", authenticateToken, async (req, res) => {
    try {
      const userId = (req as any).user.id;
      const campusId = (req as any).user.campus_id;
      
      const credentials = await db.select()
        .from(institutional_credentials)
        .where(and(
          eq(institutional_credentials.user_id, userId),
          eq(institutional_credentials.campus_id, campusId),
          eq(institutional_credentials.is_active, true)
        ));
      
      // Don't return encrypted passwords
      const safeCredentials = credentials.map(cred => ({
        ...cred,
        password_encrypted: undefined
      }));
      
      res.json(safeCredentials);
    } catch (error: any) {
      console.error("Error fetching institutional credentials:", error);
      res.status(500).json({ message: "Error fetching credentials" });
    }
  });

  // Create new institutional credential
  app.post("/api/profile/institutional-credentials", authenticateToken, async (req, res) => {
    try {
      const userId = (req as any).user.id;
      const campusId = (req as any).user.campus_id;
      const { credential_type, credential_name, username, password, expiration_date } = req.body;
      
      // Encrypt password if provided
      let password_encrypted = null;
      if (password) {
        password_encrypted = await bcrypt.hash(password, 12);
      }
      
      const credential = await db.insert(institutional_credentials).values({
        user_id: userId,
        campus_id: campusId,
        credential_type,
        credential_name,
        username,
        password_encrypted,
        expiration_date: expiration_date || null,
      }).returning();
      
      // Don't return encrypted password
      const safeCredential = {
        ...credential[0],
        password_encrypted: undefined
      };
      
      res.status(201).json(safeCredential);
    } catch (error: any) {
      console.error("Error creating institutional credential:", error);
      res.status(500).json({ message: "Error creating credential" });
    }
  });

  // Update institutional credential
  app.put("/api/profile/institutional-credentials/:id", authenticateToken, async (req, res) => {
    try {
      const userId = (req as any).user.id;
      const credentialId = parseInt(req.params.id);
      const { credential_type, credential_name, username, password, expiration_date } = req.body;
      
      // Check if credential belongs to user
      const existing = await db.select()
        .from(institutional_credentials)
        .where(and(
          eq(institutional_credentials.id, credentialId),
          eq(institutional_credentials.user_id, userId)
        ));
      
      if (existing.length === 0) {
        return res.status(404).json({ message: "Credential not found" });
      }
      
      // Prepare update data
      const updateData: any = {
        credential_type,
        credential_name,
        username,
        expiration_date: expiration_date || null,
        updated_at: new Date(),
      };
      
      // Only update password if provided
      if (password) {
        updateData.password_encrypted = await bcrypt.hash(password, 12);
      }
      
      const updated = await db.update(institutional_credentials)
        .set(updateData)
        .where(eq(institutional_credentials.id, credentialId))
        .returning();
      
      // Don't return encrypted password
      const safeCredential = {
        ...updated[0],
        password_encrypted: undefined
      };
      
      res.json(safeCredential);
    } catch (error: any) {
      console.error("Error updating institutional credential:", error);
      res.status(500).json({ message: "Error updating credential" });
    }
  });

  // Delete institutional credential
  app.delete("/api/profile/institutional-credentials/:id", authenticateToken, async (req, res) => {
    try {
      const userId = (req as any).user.id;
      const credentialId = parseInt(req.params.id);
      
      // Check if credential belongs to user
      const existing = await db.select()
        .from(institutional_credentials)
        .where(and(
          eq(institutional_credentials.id, credentialId),
          eq(institutional_credentials.user_id, userId)
        ));
      
      if (existing.length === 0) {
        return res.status(404).json({ message: "Credential not found" });
      }
      
      await db.delete(institutional_credentials)
        .where(eq(institutional_credentials.id, credentialId));
      
      res.json({ message: "Credential deleted successfully" });
    } catch (error: any) {
      console.error("Error deleting institutional credential:", error);
      res.status(500).json({ message: "Error deleting credential" });
    }
  });

  // INSTITUTIONAL INFO ROUTES
  
  // Get institutional info by campus
  app.get("/api/profile/institutional-info", authenticateToken, async (req, res) => {
    try {
      const campusId = (req as any).user.campus_id;
      
      const institutionalInfoData = await db.select()
        .from(institutional_info)
        .where(eq(institutional_info.campus_id, campusId));
      
      res.json(institutionalInfoData);
    } catch (error: any) {
      console.error("Error fetching institutional info:", error);
      res.status(500).json({ message: "Error fetching institutional info" });
    }
  });

  // Create or update institutional info for a section
  app.post("/api/profile/institutional-info", authenticateToken, async (req, res) => {
    try {
      // ── Guard de rol ──────────────────────────────────────────────────────
      if (!hasPermissionForUser((req as any).user, MODULES.SETTINGS, ACTIONS.CONFIGURE)) {
        return res.status(403).json({ message: "Sin permisos para modificar la información institucional" });
      }

      const campusId = (req as any).user.campus_id;
      const { seccion_educativa, rfc, cct } = req.body;
      
      // Check if record exists for this campus and section
      const existing = await db.select()
        .from(institutional_info)
        .where(and(
          eq(institutional_info.campus_id, campusId),
          eq(institutional_info.seccion_educativa, seccion_educativa)
        ));
      
      if (existing.length > 0) {
        // Update existing record
        const updated = await db.update(institutional_info)
          .set({ rfc, cct, updated_at: new Date() })
          .where(and(
            eq(institutional_info.campus_id, campusId),
            eq(institutional_info.seccion_educativa, seccion_educativa)
          ))
          .returning();
        
        res.json(updated[0]);
      } else {
        // Create new record
        const created = await db.insert(institutional_info)
          .values({
            campus_id: campusId,
            seccion_educativa,
            rfc,
            cct,
          })
          .returning();
        
        res.status(201).json(created[0]);
      }
    } catch (error: any) {
      console.error("Error saving institutional info:", error);
      res.status(500).json({ message: "Error saving institutional info" });
    }
  });

  // Update institutional info for a section
  app.put("/api/profile/institutional-info/:id", authenticateToken, async (req, res) => {
    try {
      // ── Guard de rol ──────────────────────────────────────────────────────
      if (!hasPermissionForUser((req as any).user, MODULES.SETTINGS, ACTIONS.CONFIGURE)) {
        return res.status(403).json({ message: "Sin permisos para modificar la información institucional" });
      }

      const campusId = (req as any).user.campus_id;
      const infoId = parseInt(req.params.id);
      const { seccion_educativa, rfc, cct } = req.body;
      
      // Check if record belongs to user's campus
      const existing = await db.select()
        .from(institutional_info)
        .where(and(
          eq(institutional_info.id, infoId),
          eq(institutional_info.campus_id, campusId)
        ));
      
      if (existing.length === 0) {
        return res.status(404).json({ message: "Información institucional no encontrada" });
      }
      
      // campus_id incluido en WHERE para defensa en profundidad (pre-check + WHERE)
      const updated = await db.update(institutional_info)
        .set({ seccion_educativa, rfc, cct, updated_at: new Date() })
        .where(and(
          eq(institutional_info.id, infoId),
          eq(institutional_info.campus_id, campusId)
        ))
        .returning();
      
      res.json(updated[0]);
    } catch (error: any) {
      console.error("Error updating institutional info:", error);
      res.status(500).json({ message: "Error updating institutional info" });
    }
  });

  // Delete institutional info
  app.delete("/api/profile/institutional-info/:id", authenticateToken, async (req, res) => {
    try {
      // ── Guard de rol ──────────────────────────────────────────────────────
      if (!hasPermissionForUser((req as any).user, MODULES.SETTINGS, ACTIONS.CONFIGURE)) {
        return res.status(403).json({ message: "Sin permisos para modificar la información institucional" });
      }

      const campusId = (req as any).user.campus_id;
      const infoId = parseInt(req.params.id);
      
      // Check if record belongs to user's campus
      const existing = await db.select()
        .from(institutional_info)
        .where(and(
          eq(institutional_info.id, infoId),
          eq(institutional_info.campus_id, campusId)
        ));
      
      if (existing.length === 0) {
        return res.status(404).json({ message: "Información institucional no encontrada" });
      }
      
      // campus_id incluido en WHERE para defensa en profundidad
      await db.delete(institutional_info)
        .where(and(
          eq(institutional_info.id, infoId),
          eq(institutional_info.campus_id, campusId)
        ));
      
      res.json({ message: "Información institucional eliminada correctamente" });
    } catch (error: any) {
      console.error("Error deleting institutional info:", error);
      res.status(500).json({ message: "Error deleting institutional info" });
    }
  });

  // Get credential expiration notifications
  app.get("/api/profile/credential-notifications", authenticateToken, async (req, res) => {
    try {
      const userId = (req as any).user.id;
      const campusId = (req as any).user.campus_id;
      
      const notifications = await ServerNotificationSystem.checkExpiringCredentials(userId, campusId);
      res.json(notifications);
    } catch (error: any) {
      console.error("Error fetching credential notifications:", error);
      res.status(500).json({ message: "Error fetching notifications" });
    }
  });

  // Get notification statistics
  app.get("/api/profile/notification-stats", authenticateToken, async (req, res) => {
    try {
      const userId = (req as any).user.id;
      const campusId = (req as any).user.campus_id;
      
      const stats = await ServerNotificationSystem.getNotificationStats(userId, campusId);
      res.json(stats);
    } catch (error: any) {
      console.error("Error fetching notification stats:", error);
      res.status(500).json({ message: "Error fetching stats" });
    }
  });

  // Mark notification as seen
  app.post("/api/profile/credential-notifications/:id/seen", authenticateToken, async (req, res) => {
    try {
      const credentialId = parseInt(req.params.id);
      await ServerNotificationSystem.markNotificationSeen(credentialId);
      res.json({ message: "Notification marked as seen" });
    } catch (error: any) {
      console.error("Error marking notification as seen:", error);
      res.status(500).json({ message: "Error marking notification" });
    }
  });

  // ========================================
  // PAYMENT CONFIGURATION ROUTES
  // ========================================

  // Get payment due dates configuration - ALWAYS FRESH DATA  
  app.get("/api/payment-config/due-dates", (req, res, next) => {
    // Force no caching for this route
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.set('ETag', '');
    next();
  }, authenticateToken, async (req, res) => {
    try {
      if (!hasPermissionForUser((req as any).user, MODULES.SETTINGS, ACTIONS.READ)) {
        return res.status(403).json({ message: "Sin permisos para ver configuración de fechas de vencimiento" });
      }
      const campusId = Number((req as any).user?.campus_id);
      const tenantId = (req as any).user?.tenant_id;
      if (!Number.isSafeInteger(campusId) || campusId <= 0) {
        return res.status(400).json({ message: "Campus requerido" });
      }
      if (!await checkCampusTenant(campusId, tenantId, res)) return;

      const dueDates = await db
        .select()
        .from(payment_due_dates)
        .where(tenantId
          ? and(eq(payment_due_dates.campus_id, campusId), eq(payment_due_dates.tenant_id, tenantId))
          : eq(payment_due_dates.campus_id, campusId));

      res.json(dueDates.map(dueDate => ({
        ...dueDate,
        mes_aplicacion: typeof dueDate.mes_aplicacion === "string"
          ? dueDate.mes_aplicacion.replace(/&quot;/g, "\"")
          : dueDate.mes_aplicacion,
      })));
    } catch (error: any) {
      console.error("Error fetching payment due dates:", error);
      res.status(500).json({ message: "Error fetching due dates" });
    }
  });

  // Payment Configuration - Complete System Endpoints
  
  // Get all concepts
  app.get("/api/concepts", authenticateToken, async (req, res) => {
    try {
      if (!hasPermissionForUser((req as any).user, MODULES.CONCEPTS, ACTIONS.READ)) {
        return res.status(403).json({ message: "Sin permisos para ver conceptos" });
      }
      const campusId = Number((req as any).user?.campus_id);
      const tenantId = (req as any).user?.tenant_id;
      if (!Number.isSafeInteger(campusId) || campusId <= 0) {
        return res.status(400).json({ message: "Campus requerido" });
      }
      if (!await checkCampusTenant(campusId, tenantId, res)) return;
      const conceptsList = await db
        .select()
        .from(concepts)
        .where(tenantId
          ? and(eq(concepts.campus_id, campusId), eq(concepts.tenant_id, tenantId))
          : eq(concepts.campus_id, campusId));
      
      res.json(conceptsList);
    } catch (error: any) {
      console.error("Error fetching concepts:", error);
      res.status(500).json({ message: "Error fetching concepts" });
    }
  });

  // Create new concept
  app.post("/api/concepts", authenticateToken, async (req: any, res) => {
    try {
      const role = req.user?.role;
      if (!hasPermissionForUser((req as any).user, MODULES.CONCEPTS, ACTIONS.CONFIGURE)) {
        return res.status(403).json({ message: "Sin permisos para gestionar conceptos" });
      }
      // campus_id y tenant_id SIEMPRE del JWT — nunca del body
      const campusId = req.user.campus_id;
      const tenantId = req.user.tenant_id;
      const { nombre, tipo, periodicidad, monto_centavos, iva } = req.body ?? {};
      // Q-24: datos obligatorios con forma válida (antes: sin nombre respondía 500).
      const conceptError = validateConceptFields({ nombre, tipo, periodicidad, monto_centavos, iva }, true);
      if (conceptError) return res.status(400).json({ message: conceptError });
      
      const [newConcept] = await db
        .insert(concepts)
        .values({
          campus_id: campusId,
          tenant_id: tenantId,
          nombre,
          tipo,
          periodicidad,
          monto_centavos,
          iva: iva !== undefined ? iva : false
        })
        .returning();
      
      res.status(201).json(newConcept);
    } catch (error: any) {
      console.error("Error creating concept:", error);
      res.status(500).json({ message: "Error creating concept" });
    }
  });

  // Update concept by id
  app.put("/api/concepts/:id", authenticateToken, async (req, res) => {
    try {
      const role = (req as any).user?.role;
      if (!hasPermissionForUser((req as any).user, MODULES.CONCEPTS, ACTIONS.CONFIGURE)) {
        return res.status(403).json({ message: "Sin permisos para gestionar conceptos" });
      }
      const campusId = (req as any).user.campus_id;
      const id = parseInt(req.params.id);
      if (!Number.isSafeInteger(id) || id <= 0) return res.status(400).json({ message: "ID de concepto inválido" });
      const { nombre, tipo, periodicidad, monto_centavos, iva } = req.body ?? {};
      const conceptError = validateConceptFields({ nombre, tipo, periodicidad, monto_centavos, iva }, false);
      if (conceptError) return res.status(400).json({ message: conceptError });
      // Q-24: solo se actualiza lo que viene; editar sin `iva` ya no lo borra.
      const changes: Record<string, unknown> = {};
      if (nombre !== undefined) changes.nombre = String(nombre).trim();
      if (tipo !== undefined) changes.tipo = tipo;
      if (periodicidad !== undefined) changes.periodicidad = periodicidad;
      if (monto_centavos !== undefined) changes.monto_centavos = monto_centavos;
      if (iva !== undefined) changes.iva = iva;
      if (Object.keys(changes).length === 0) return res.status(400).json({ message: "No hay cambios que guardar" });
      const [updated] = await db
        .update(concepts)
        .set(changes)
        .where(and(eq(concepts.id, id), eq(concepts.campus_id, campusId)))
        .returning();
      if (!updated) return res.status(404).json({ message: "Concepto no encontrado" });
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: "Error updating concept" });
    }
  });

  // Delete concept by id
  app.delete("/api/concepts/:id", authenticateToken, async (req, res) => {
    try {
      const role = (req as any).user?.role;
      if (!hasPermissionForUser((req as any).user, MODULES.CONCEPTS, ACTIONS.CONFIGURE)) {
        return res.status(403).json({ message: "Sin permisos para gestionar conceptos" });
      }
      const campusId = (req as any).user.campus_id;
      const id = parseInt(req.params.id);

      // Verificar que el concepto existe y pertenece al campus
      const [concepto] = await db
        .select({ id: concepts.id, nombre: concepts.nombre })
        .from(concepts)
        .where(and(eq(concepts.id, id), eq(concepts.campus_id, campusId)));

      if (!concepto) {
        return res.status(404).json({ message: "Concepto no encontrado" });
      }

      // --- Verificación de integridad referencial previa al DELETE ---
      // charges: FK real (concept_id). Sin pre-check, la DB rechaza con FK
      //   violation que el catch convertía en 500 opaco.
      // payment_due_dates / payment_surcharge_rules: referencia por nombre
      //   (texto libre, sin FK). Sin pre-check, el DELETE procede dejando
      //   registros huérfanos apuntando a un concepto inexistente.
      const [[{ n: nCargos }], [{ n: nFechas }], [{ n: nRecargos }]] =
        await Promise.all([
          db.select({ n: count() }).from(charges)
            .where(eq(charges.concept_id, id)),
          db.select({ n: count() }).from(payment_due_dates)
            .where(and(
              eq(payment_due_dates.concepto, concepto.nombre),
              eq(payment_due_dates.campus_id, campusId),
            )),
          db.select({ n: count() }).from(payment_surcharge_rules)
            .where(and(
              eq(payment_surcharge_rules.concepto, concepto.nombre),
              eq(payment_surcharge_rules.campus_id, campusId),
            )),
        ]);

      const totalDependientes = Number(nCargos) + Number(nFechas) + Number(nRecargos);

      if (totalDependientes > 0) {
        return res.status(409).json({
          message: `No se puede eliminar: ${totalDependientes} registro(s) dependen de este concepto`,
          dependientes: {
            cargos: Number(nCargos),
            fechas_vencimiento: Number(nFechas),
            reglas_recargo: Number(nRecargos),
            total: totalDependientes,
          },
        });
      }

      await db
        .delete(concepts)
        .where(and(eq(concepts.id, id), eq(concepts.campus_id, campusId)));
      res.json({ message: "Concepto eliminado" });
    } catch (error: any) {
      res.status(500).json({ message: "Error deleting concept" });
    }
  });

  // Get complete due dates configuration
  app.get("/api/payment-config/due-dates-complete", authenticateToken, async (req, res) => {
    try {
      const role = (req as any).user?.role;
      if (!hasPermissionForUser((req as any).user, MODULES.SETTINGS, ACTIONS.READ)) {
        return res.status(403).json({ message: "Sin permisos para ver configuración de fechas de vencimiento" });
      }
      const campusId = Number((req as any).user?.campus_id);
      const tenantId = (req as any).user?.tenant_id;
      if (!Number.isSafeInteger(campusId) || campusId <= 0) {
        return res.status(400).json({ message: "Campus requerido" });
      }
      if (!await checkCampusTenant(campusId, tenantId, res)) return;
      
      // Using left join to get concept names
      const dueDatesComplete = await db
        .select({
          id: payment_due_dates.id,
          concepto_id: payment_due_dates.concept_id,
          concepto_nombre: concepts.nombre,
          dia_vencimiento: payment_due_dates.dia_vencimiento,
          meses_aplicacion: payment_due_dates.mes_aplicacion,
          activo: payment_due_dates.activo
        })
        .from(payment_due_dates)
        .leftJoin(
          concepts,
          eq(payment_due_dates.concept_id, concepts.id),
        )
        .where(tenantId
          ? and(eq(payment_due_dates.campus_id, campusId), eq(payment_due_dates.tenant_id, tenantId))
          : eq(payment_due_dates.campus_id, campusId));
      
      // Parse meses_aplicacion from JSON string to array
      const processedData = dueDatesComplete.map(item => ({
        ...item,
        meses_aplicacion: typeof item.meses_aplicacion === 'string' 
          ? (item.meses_aplicacion === 'todos' ? ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'] : JSON.parse(item.meses_aplicacion))
          : item.meses_aplicacion || []
      }));
      
      res.json(processedData);
    } catch (error: any) {
      console.error("Error fetching complete due dates:", error);
      res.status(500).json({ message: "Error fetching due dates" });
    }
  });

  // Create complete due date
  app.post("/api/payment-config/due-dates-complete", authenticateToken, async (req, res) => {
    try {
      const role = (req as any).user?.role;
      if (!hasPermissionForUser((req as any).user, MODULES.SETTINGS, ACTIONS.CONFIGURE)) {
        return res.status(403).json({ message: "Sin permisos para gestionar fechas de vencimiento" });
      }
      const campusId = Number((req as any).user?.campus_id);
      const tenantId = (req as any).user?.tenant_id;
      if (!Number.isSafeInteger(campusId) || campusId <= 0) {
        return res.status(400).json({ message: "Campus requerido" });
      }
      if (!await checkCampusTenant(campusId, tenantId, res)) return;
      const { concepto_id, dia_vencimiento, meses_aplicacion, activo } = req.body ?? {};
      // Q-27: día 1 a 28, meses del año sin repetir y concepto válido (antes: sin meses respondía 500).
      if (!Number.isSafeInteger(Number(concepto_id)) || Number(concepto_id) <= 0) {
        return res.status(400).json({ message: "concepto_id es requerido" });
      }
      if (!Number.isInteger(dia_vencimiento) || dia_vencimiento < 1 || dia_vencimiento > 28) {
        return res.status(400).json({ message: "dia_vencimiento debe ser un entero de 1 a 28" });
      }
      if (!Array.isArray(meses_aplicacion) || meses_aplicacion.length === 0
        || !meses_aplicacion.every((m: unknown) => typeof m === "string" && DUE_DATE_MONTHS.includes(m))
        || new Set(meses_aplicacion).size !== meses_aplicacion.length) {
        return res.status(400).json({ message: "meses_aplicacion debe listar meses del año (en minúsculas) sin repetir" });
      }
      if (activo !== undefined && typeof activo !== "boolean") {
        return res.status(400).json({ message: "activo debe ser verdadero o falso" });
      }
      
      // Find the concept name by ID
      const [conceptData] = await db
        .select({ nombre: concepts.nombre })
        .from(concepts)
        .where(tenantId
          ? and(eq(concepts.id, concepto_id), eq(concepts.campus_id, campusId), eq(concepts.tenant_id, tenantId))
          : and(eq(concepts.id, concepto_id), eq(concepts.campus_id, campusId)))
        .limit(1);

      if (!conceptData) {
        return res.status(400).json({ message: "Concepto no encontrado" });
      }

      // Q-27: dos reglas activas del mismo concepto que comparten un mes harían fallar la emisión de cargos.
      if (activo !== false) {
        const existing = await db
          .select({ mes_aplicacion: payment_due_dates.mes_aplicacion })
          .from(payment_due_dates)
          .where(and(eq(payment_due_dates.concept_id, Number(concepto_id)), eq(payment_due_dates.campus_id, campusId), eq(payment_due_dates.activo, true)));
        const taken = new Set<string>();
        for (const row of existing) {
          const months = row.mes_aplicacion === "todos" ? DUE_DATE_MONTHS : (() => { try { return JSON.parse(row.mes_aplicacion) as string[]; } catch { return []; } })();
          months.forEach((m) => taken.add(m));
        }
        const overlapping = meses_aplicacion.filter((m: string) => taken.has(m));
        if (overlapping.length) {
          return res.status(409).json({ message: `Ya existe una fecha de vencimiento activa para este concepto en: ${overlapping.join(", ")}` });
        }
      }
      
      const [newDueDate] = await db
        .insert(payment_due_dates)
        .values({
          campus_id: campusId,
          tenant_id: tenantId ?? null,
          concept_id: Number(concepto_id),
          concepto: conceptData.nombre,
          dia_vencimiento,
          mes_aplicacion: meses_aplicacion.length === 12 ? 'todos' : JSON.stringify(meses_aplicacion),
          activo: activo !== undefined ? activo : true
        })
        .returning();
      
      res.status(201).json(newDueDate);
    } catch (error: any) {
      console.error("Error creating due date:", error);
      res.status(500).json({ message: "Error creating due date" });
    }
  });

  // Update complete due date
  app.put("/api/payment-config/due-dates-complete/:id", authenticateToken, async (req: any, res) => {
    try {
      const role = req.user?.role;
      if (!hasPermissionForUser((req as any).user, MODULES.SETTINGS, ACTIONS.CONFIGURE)) {
        return res.status(403).json({ message: "Sin permisos para gestionar fechas de vencimiento" });
      }
      const dueDateId = parseInt(req.params.id);
      if (!dueDateId || isNaN(dueDateId)) return res.status(400).json({ message: "ID inválido" });
      const campusId = req.user?.campus_id;
      const tenantId = req.user?.tenant_id;
      if (!campusId) return res.status(400).json({ message: "Campus requerido" });
      if (!await checkCampusTenant(Number(campusId), tenantId, res)) return;

      // Ownership check: el registro debe pertenecer al campus del usuario
      const [existing] = await db.select({ id: payment_due_dates.id })
        .from(payment_due_dates)
        .where(tenantId
          ? and(eq(payment_due_dates.id, dueDateId), eq(payment_due_dates.campus_id, campusId), eq(payment_due_dates.tenant_id, tenantId))
          : and(eq(payment_due_dates.id, dueDateId), eq(payment_due_dates.campus_id, campusId)))
        .limit(1);
      if (!existing) return res.status(404).json({ message: "Fecha de vencimiento no encontrada" });

      const { concepto_id, dia_vencimiento, meses_aplicacion, activo } = req.body;
      
      let conceptName = null;
      if (concepto_id) {
        const [conceptData] = await db
          .select({ nombre: concepts.nombre })
          .from(concepts)
          .where(tenantId
            ? and(eq(concepts.id, concepto_id), eq(concepts.campus_id, campusId), eq(concepts.tenant_id, tenantId))
            : and(eq(concepts.id, concepto_id), eq(concepts.campus_id, campusId)))
          .limit(1);
        if (conceptData) conceptName = conceptData.nombre;
      }
      
      const updateData: any = { updated_at: new Date() };
      if (conceptName) {
        updateData.concepto = conceptName;
        updateData.concept_id = Number(concepto_id);
      }
      if (dia_vencimiento) updateData.dia_vencimiento = dia_vencimiento;
      if (meses_aplicacion) updateData.mes_aplicacion = meses_aplicacion.length === 12 ? 'todos' : JSON.stringify(meses_aplicacion);
      if (activo !== undefined) updateData.activo = activo;
      
      const [updated] = await db
        .update(payment_due_dates)
        .set(updateData)
        .where(tenantId
          ? and(eq(payment_due_dates.id, dueDateId), eq(payment_due_dates.campus_id, campusId), eq(payment_due_dates.tenant_id, tenantId))
          : and(eq(payment_due_dates.id, dueDateId), eq(payment_due_dates.campus_id, campusId)))
        .returning();
      
      res.json(updated);
    } catch (error: any) {
      console.error("Error updating due date:", error);
      res.status(500).json({ message: "Error actualizando fecha de vencimiento" });
    }
  });

  // Delete complete due date
  app.delete("/api/payment-config/due-dates-complete/:id", authenticateToken, async (req: any, res) => {
    try {
      const role = req.user?.role;
      if (!hasPermissionForUser((req as any).user, MODULES.SETTINGS, ACTIONS.CONFIGURE)) {
        return res.status(403).json({ message: "Sin permisos para gestionar fechas de vencimiento" });
      }
      const dueDateId = parseInt(req.params.id);
      if (!dueDateId || isNaN(dueDateId)) return res.status(400).json({ message: "ID inválido" });
      const campusId = req.user?.campus_id;
      const tenantId = req.user?.tenant_id;
      if (!campusId) return res.status(400).json({ message: "Campus requerido" });
      if (!await checkCampusTenant(Number(campusId), tenantId, res)) return;

      const [deleted] = await db
        .delete(payment_due_dates)
        .where(tenantId
          ? and(eq(payment_due_dates.id, dueDateId), eq(payment_due_dates.campus_id, campusId), eq(payment_due_dates.tenant_id, tenantId))
          : and(eq(payment_due_dates.id, dueDateId), eq(payment_due_dates.campus_id, campusId)))
        .returning({ id: payment_due_dates.id });
      
      if (!deleted) return res.status(404).json({ message: "Fecha de vencimiento no encontrada" });
      res.json({ success: true });
    } catch (error: any) {
      console.error("Error deleting due date:", error);
      res.status(500).json({ message: "Error eliminando fecha de vencimiento" });
    }
  });

  app.get("/api/payment-config/due-date-periods", authenticateToken, async (req: any, res) => {
    try {
      if (!hasPermissionForUser(req.user, MODULES.SETTINGS, ACTIONS.READ)) {
        return res.status(403).json({ message: "Sin permisos para ver calendarios de vencimiento" });
      }
      const campusId = Number(req.user?.campus_id);
      const tenantId = Number(req.user?.tenant_id);
      if (!await checkCampusTenant(campusId, tenantId, res)) return;
      const rows = await db.select({
        id: payment_due_date_periods.id,
        concepto_id: payment_due_date_periods.concept_id,
        concepto_nombre: concepts.nombre,
        periodicidad: concepts.periodicidad,
        ciclo_escolar: payment_due_date_periods.ciclo_escolar,
        periodo_clave: payment_due_date_periods.periodo_clave,
        fecha_inicio: payment_due_date_periods.fecha_inicio,
        fecha_fin: payment_due_date_periods.fecha_fin,
        fecha_vencimiento: payment_due_date_periods.fecha_vencimiento,
        activo: payment_due_date_periods.activo,
      }).from(payment_due_date_periods)
        .innerJoin(concepts, eq(payment_due_date_periods.concept_id, concepts.id))
        .where(and(
          eq(payment_due_date_periods.tenant_id, tenantId),
          eq(payment_due_date_periods.campus_id, campusId),
        ));
      res.json(rows);
    } catch (error) {
      console.error("Error fetching long due-date periods:", error);
      res.status(500).json({ message: "Error consultando calendarios de vencimiento" });
    }
  });

  app.post("/api/payment-config/due-date-periods", authenticateToken, async (req: any, res) => {
    try {
      if (!hasPermissionForUser(req.user, MODULES.SETTINGS, ACTIONS.CONFIGURE)) {
        return res.status(403).json({ message: "Sin permisos para configurar calendarios de vencimiento" });
      }
      const campusId = Number(req.user?.campus_id);
      const tenantId = Number(req.user?.tenant_id);
      if (!await checkCampusTenant(campusId, tenantId, res)) return;
      const conceptId = Number(req.body?.concepto_id);
      // Q-28: un cuerpo vacío es un error de captura (400), no un fallo del servidor.
      if (!Number.isSafeInteger(conceptId) || conceptId <= 0) {
        return res.status(400).json({ message: "concepto_id es requerido" });
      }
      const [concept] = await db.select({
        id: concepts.id,
        periodicidad: concepts.periodicidad,
      }).from(concepts).where(and(
        eq(concepts.id, conceptId),
        eq(concepts.campus_id, campusId),
        eq(concepts.tenant_id, tenantId),
      )).limit(1);
      if (!concept || !["cuatrimestral", "semestral", "anual"].includes(String(concept.periodicidad).toLowerCase())) {
        return res.status(422).json({ message: "Selecciona un concepto cuatrimestral, semestral o anual" });
      }
      const periodoClave = String(req.body?.periodo_clave || "").trim();
      const cicloEscolar = String(req.body?.ciclo_escolar || "").trim();
      const fechaInicio = String(req.body?.fecha_inicio || "");
      const fechaFin = String(req.body?.fecha_fin || "");
      const fechaVencimiento = String(req.body?.fecha_vencimiento || "");
      if (
        !periodoClave || !cicloEscolar
        || !/^\d{4}-\d{2}-\d{2}$/.test(fechaInicio)
        || !/^\d{4}-\d{2}-\d{2}$/.test(fechaFin)
        || !/^\d{4}-\d{2}-\d{2}$/.test(fechaVencimiento)
        || fechaFin < fechaInicio
        || fechaVencimiento < fechaInicio
        || fechaVencimiento > fechaFin
      ) {
        return res.status(400).json({ message: "Completa un ciclo, periodo y rango de fechas válido" });
      }
      if (String(concept.periodicidad).toLowerCase() === "anual" && periodoClave !== "ANUAL") {
        return res.status(422).json({ message: "Los conceptos anuales deben usar periodo_clave ANUAL" });
      }
      const [created] = await db.insert(payment_due_date_periods).values({
        tenant_id: tenantId,
        campus_id: campusId,
        concept_id: conceptId,
        ciclo_escolar: cicloEscolar,
        periodo_clave: periodoClave,
        fecha_inicio: fechaInicio,
        fecha_fin: fechaFin,
        fecha_vencimiento: fechaVencimiento,
        activo: req.body?.activo !== false,
      }).returning();
      res.status(201).json(created);
    } catch (error: any) {
      if (error?.code === "23505") {
        return res.status(409).json({ message: "Ya existe una fecha para este concepto, ciclo y periodo" });
      }
      console.error("Error creating long due-date period:", error);
      res.status(500).json({ message: "Error guardando calendario de vencimiento" });
    }
  });

  app.put("/api/payment-config/due-date-periods/:id", authenticateToken, async (req: any, res) => {
    try {
      if (!hasPermissionForUser(req.user, MODULES.SETTINGS, ACTIONS.CONFIGURE)) {
        return res.status(403).json({ message: "Sin permisos para configurar calendarios de vencimiento" });
      }
      const campusId = Number(req.user?.campus_id);
      const tenantId = Number(req.user?.tenant_id);
      const id = Number(req.params.id);
      if (!await checkCampusTenant(campusId, tenantId, res)) return;
      const [existing] = await db.select().from(payment_due_date_periods).where(and(
        eq(payment_due_date_periods.id, id),
        eq(payment_due_date_periods.tenant_id, tenantId),
        eq(payment_due_date_periods.campus_id, campusId),
      )).limit(1);
      if (!existing) return res.status(404).json({ message: "Calendario no encontrado" });
      const values = {
        ciclo_escolar: String(req.body?.ciclo_escolar ?? existing.ciclo_escolar).trim(),
        periodo_clave: String(req.body?.periodo_clave ?? existing.periodo_clave).trim(),
        fecha_inicio: String(req.body?.fecha_inicio ?? existing.fecha_inicio),
        fecha_fin: String(req.body?.fecha_fin ?? existing.fecha_fin),
        fecha_vencimiento: String(req.body?.fecha_vencimiento ?? existing.fecha_vencimiento),
        activo: req.body?.activo === undefined ? existing.activo : Boolean(req.body.activo),
        updated_at: new Date(),
      };
      if (values.fecha_fin < values.fecha_inicio || values.fecha_vencimiento < values.fecha_inicio || values.fecha_vencimiento > values.fecha_fin) {
        return res.status(400).json({ message: "El vencimiento debe estar dentro del periodo configurado" });
      }
      const [updated] = await db.update(payment_due_date_periods).set(values).where(eq(payment_due_date_periods.id, id)).returning();
      res.json(updated);
    } catch (error: any) {
      if (error?.code === "23505") return res.status(409).json({ message: "Ya existe una fecha para este concepto, ciclo y periodo" });
      res.status(500).json({ message: "Error actualizando calendario de vencimiento" });
    }
  });

  app.delete("/api/payment-config/due-date-periods/:id", authenticateToken, async (req: any, res) => {
    if (!hasPermissionForUser(req.user, MODULES.SETTINGS, ACTIONS.CONFIGURE)) {
      return res.status(403).json({ message: "Sin permisos para configurar calendarios de vencimiento" });
    }
    // F2-03: un id no numérico lanzaba una excepción sin atrapar y la petición quedaba sin respuesta.
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id <= 0) return res.status(400).json({ message: "ID de calendario inválido" });
    try {
      const [deleted] = await db.delete(payment_due_date_periods).where(and(
        eq(payment_due_date_periods.id, id),
        eq(payment_due_date_periods.tenant_id, Number(req.user?.tenant_id)),
        eq(payment_due_date_periods.campus_id, Number(req.user?.campus_id)),
      )).returning({ id: payment_due_date_periods.id });
      if (!deleted) return res.status(404).json({ message: "Calendario no encontrado" });
      res.json({ success: true });
    } catch {
      res.status(500).json({ message: "Error eliminando calendario de vencimiento" });
    }
  });

  // Get complete surcharge rules
  app.get("/api/payment-config/surcharge-rules-complete", authenticateToken, async (req, res) => {
    try {
      if (!hasPermissionForUser((req as any).user, MODULES.SETTINGS, ACTIONS.READ)) {
        return res.status(403).json({ message: "Sin permisos para ver configuración de recargos" });
      }
      const campusId = Number((req as any).user?.campus_id);
      const tenantId = (req as any).user?.tenant_id;
      if (!Number.isSafeInteger(campusId) || campusId <= 0) {
        return res.status(400).json({ message: "Campus requerido" });
      }
      if (!await checkCampusTenant(campusId, tenantId, res)) return;
      
      const surchargeRulesComplete = await db
        .select({
          id: payment_surcharge_rules.id,
          concepto_id: payment_surcharge_rules.concept_id,
          concepto_nombre: concepts.nombre,
          dias_gracia: payment_surcharge_rules.dias_gracia,
          porcentaje_recargo: payment_surcharge_rules.porcentaje,
          monto_fijo: payment_surcharge_rules.monto_fijo_centavos,
          tipo_calculo: payment_surcharge_rules.tipo,
          reglas_progresivas: payment_surcharge_rules.reglas_progresivas,
          monto_maximo_centavos: payment_surcharge_rules.monto_maximo_centavos,
          modo_acumulacion: payment_surcharge_rules.modo_acumulacion,
          tipo_incremento_mensual: payment_surcharge_rules.tipo_incremento_mensual,
          incremento_mensual_centavos: payment_surcharge_rules.incremento_mensual_centavos,
          incremento_mensual_porcentaje: payment_surcharge_rules.incremento_mensual_porcentaje,
          fecha_inicio_acumulacion: payment_surcharge_rules.fecha_inicio_acumulacion,
          aplica_fines_semana: payment_surcharge_rules.aplica_fines_semana,
          aplica_festivos: payment_surcharge_rules.aplica_festivos,
          activo: payment_surcharge_rules.activo
        })
        .from(payment_surcharge_rules)
        .leftJoin(
          concepts,
          tenantId
            ? and(eq(payment_surcharge_rules.concept_id, concepts.id), eq(concepts.campus_id, campusId), eq(concepts.tenant_id, tenantId))
            : and(eq(payment_surcharge_rules.concept_id, concepts.id), eq(concepts.campus_id, campusId)),
        )
        .where(tenantId
          ? and(eq(payment_surcharge_rules.campus_id, campusId), eq(payment_surcharge_rules.tenant_id, tenantId))
          : eq(payment_surcharge_rules.campus_id, campusId));
      
      // Convert data and map types
      const processedData = surchargeRulesComplete.map(rule => {
        // Map database types to frontend types
        let frontendType = 'porcentaje_fijo';
        if (rule.tipo_calculo === 'porcentaje') frontendType = 'porcentaje_fijo';
        if (rule.tipo_calculo === 'fijo') frontendType = 'monto_fijo';
        if (rule.tipo_calculo === 'progresivo') frontendType = 'porcentaje_diario';

        return {
          ...rule,
          monto_fijo: rule.monto_fijo ? rule.monto_fijo / 100 : 0,
          monto_maximo: rule.monto_maximo_centavos ? rule.monto_maximo_centavos / 100 : "",
          modo_acumulacion: rule.modo_acumulacion,
          tipo_incremento_mensual: rule.tipo_incremento_mensual,
          incremento_mensual: rule.incremento_mensual_centavos ? rule.incremento_mensual_centavos / 100 : "",
          incremento_mensual_porcentaje: parseFloat(rule.incremento_mensual_porcentaje?.toString() || "0"),
          fecha_inicio_acumulacion: rule.fecha_inicio_acumulacion,
          reglas_progresivas: parseProgressiveSurchargeTiers(rule.reglas_progresivas) ?? [],
          porcentaje_recargo: parseFloat(rule.porcentaje_recargo?.toString() || '0'),
          tipo_calculo: frontendType
        };
      });
      
      res.json(processedData);
    } catch (error: any) {
      console.error("Error fetching complete surcharge rules:", error);
      res.status(500).json({ message: "Error fetching surcharge rules" });
    }
  });

  // Create complete surcharge rule
  app.post("/api/payment-config/surcharge-rules-complete", authenticateToken, async (req, res) => {
    try {
      const role = (req as any).user?.role;
      if (!hasPermissionForUser((req as any).user, MODULES.SETTINGS, ACTIONS.CONFIGURE)) {
        return res.status(403).json({ message: "Sin permisos para gestionar reglas de recargo" });
      }
      const campusId = Number((req as any).user.campus_id);
      const tenantId = Number((req as any).user.tenant_id);
      if (!await checkCampusTenant(campusId, tenantId, res)) return;
      const normalized = normalizeCompleteSurchargePayload(req.body);
      if (!normalized.value) return res.status(400).json({ message: normalized.error });
      const payload = normalized.value;
      const { concepto_id: ignoredConceptId, ...ruleValues } = payload;
      
      // The concept must belong to the caller's campus. Never infer this
      // relationship from a display name.
      const [conceptData] = await db
        .select({ nombre: concepts.nombre })
        .from(concepts)
        .where(and(eq(concepts.id, payload.concepto_id!), eq(concepts.campus_id, campusId)))
        .limit(1);

      if (!conceptData) {
        return res.status(400).json({ message: "Concepto no encontrado" });
      }

      if (payload.activo) {
        const conflict = await pool.query(
          `SELECT id FROM payment_surcharge_rules
            WHERE tenant_id = $1 AND campus_id = $2 AND concept_id = $3 AND activo = true
            LIMIT 1`,
          [tenantId, campusId, payload.concepto_id],
        );
        if (conflict.rowCount) {
          return res.status(409).json({ message: "Ya existe una regla activa para este concepto" });
        }
      }
      
      const [newRule] = await db
        .insert(payment_surcharge_rules)
        .values({
          campus_id: campusId,
          tenant_id: tenantId,
          concept_id: payload.concepto_id,
          concepto: conceptData.nombre,
          nombre: `Regla de recargo para ${conceptData.nombre}`,
          ...ruleValues,
        })
        .returning();
      
      // Map database type back to frontend type
      let frontendType = 'porcentaje_fijo';
      if (newRule.tipo === 'porcentaje') frontendType = 'porcentaje_fijo';
      if (newRule.tipo === 'fijo') frontendType = 'monto_fijo';
      if (newRule.tipo === 'progresivo') frontendType = 'porcentaje_diario';

      res.status(201).json({
        id: newRule.id,
        concepto_id: newRule.concept_id,
        concepto_nombre: conceptData.nombre,
        dias_gracia: newRule.dias_gracia,
        porcentaje_recargo: parseFloat(newRule.porcentaje?.toString() || '0'),
        monto_fijo: newRule.monto_fijo_centavos ? newRule.monto_fijo_centavos / 100 : 0,
        monto_maximo: newRule.monto_maximo_centavos ? newRule.monto_maximo_centavos / 100 : "",
        modo_acumulacion: newRule.modo_acumulacion,
        tipo_incremento_mensual: newRule.tipo_incremento_mensual,
        incremento_mensual: newRule.incremento_mensual_centavos ? newRule.incremento_mensual_centavos / 100 : "",
        incremento_mensual_porcentaje: parseFloat(newRule.incremento_mensual_porcentaje?.toString() || "0"),
        fecha_inicio_acumulacion: newRule.fecha_inicio_acumulacion,
        reglas_progresivas: parseProgressiveSurchargeTiers(newRule.reglas_progresivas) ?? [],
        aplica_fines_semana: newRule.aplica_fines_semana,
        aplica_festivos: newRule.aplica_festivos,
        tipo_calculo: frontendType,
        activo: newRule.activo
      });
    } catch (error: any) {
      console.error("Error creating surcharge rule:", error);
      res.status(500).json({ message: "Error creating surcharge rule" });
    }
  });

  // Update complete surcharge rule
  app.put("/api/payment-config/surcharge-rules-complete/:id", authenticateToken, async (req, res) => {
    try {
      const ruleId = parseInt(req.params.id);
      if (!ruleId || isNaN(ruleId)) return res.status(400).json({ message: "ID inválido" });

      // ── Guard de rol ──────────────────────────────────────────────────────
      if (!hasPermissionForUser((req as any).user, MODULES.SETTINGS, ACTIONS.CONFIGURE)) {
        return res.status(403).json({ message: "Sin permisos para configurar reglas de recargo" });
      }

      const campusId = (req as any).user?.campus_id;
      if (!campusId) return res.status(400).json({ message: "Campus requerido" });
      const tenantId = (req as any).user?.tenant_id;
      if (!await checkCampusTenant(Number(campusId), tenantId, res)) return;

      // ── Ownership check: la regla debe pertenecer al campus del solicitante ─
      // Sin esta verificación el UPDATE filtraría solo por id, permitiendo que
      // un admin de cualquier campus sobreescriba reglas de otro campus (IDOR).
      const [existing] = await db
        .select({
          id: payment_surcharge_rules.id,
          concept_id: payment_surcharge_rules.concept_id,
          concepto: payment_surcharge_rules.concepto,
        })
        .from(payment_surcharge_rules)
        .where(and(
          eq(payment_surcharge_rules.id, ruleId),
          eq(payment_surcharge_rules.campus_id, campusId)
        ))
        .limit(1);
      if (!existing) return res.status(404).json({ message: "Regla no encontrada" });

      const normalized = normalizeCompleteSurchargePayload(req.body, false);
      if (!normalized.value) return res.status(400).json({ message: normalized.error });
      const payload = normalized.value;
      const { concepto_id: ignoredConceptId, ...ruleValues } = payload;
      
      // Get concept name if provided
      const nextConceptId = payload.concepto_id ?? existing.concept_id;
      let conceptName = existing.concepto;
      if (nextConceptId) {
        const [conceptData] = await db
          .select({ nombre: concepts.nombre })
          .from(concepts)
          .where(and(eq(concepts.id, nextConceptId), eq(concepts.campus_id, campusId)))
          .limit(1);
        if (!conceptData) return res.status(400).json({ message: "Concepto no encontrado" });
        conceptName = conceptData.nombre;
      }

      if (payload.activo && nextConceptId) {
        const conflict = await pool.query(
          `SELECT id FROM payment_surcharge_rules
            WHERE campus_id = $1 AND concept_id = $2 AND activo = true AND id <> $3
            LIMIT 1`,
          [campusId, nextConceptId, ruleId],
        );
        if (conflict.rowCount) {
          return res.status(409).json({ message: "Ya existe una regla activa para este concepto" });
        }
      }
      const updateData = {
        ...ruleValues,
        concept_id: nextConceptId,
        concepto: conceptName,
        nombre: `Regla de recargo para ${conceptName}`,
        updated_at: new Date(),
      };
      
      const [updated] = await db
        .update(payment_surcharge_rules)
        .set(updateData)
        .where(and(
          eq(payment_surcharge_rules.id, ruleId),
          eq(payment_surcharge_rules.campus_id, campusId)
        ))
        .returning();
      
      // Map database type back to frontend type
      let frontendType = 'porcentaje_fijo';
      if (updated.tipo === 'porcentaje') frontendType = 'porcentaje_fijo';
      if (updated.tipo === 'fijo') frontendType = 'monto_fijo';
      if (updated.tipo === 'progresivo') frontendType = 'porcentaje_diario';

      res.json({
        id: updated.id,
        concepto_id: updated.concept_id,
        concepto_nombre: conceptName,
        dias_gracia: updated.dias_gracia,
        porcentaje_recargo: parseFloat(updated.porcentaje?.toString() || '0'),
        monto_fijo: updated.monto_fijo_centavos ? updated.monto_fijo_centavos / 100 : 0,
        monto_maximo: updated.monto_maximo_centavos ? updated.monto_maximo_centavos / 100 : "",
        modo_acumulacion: updated.modo_acumulacion,
        tipo_incremento_mensual: updated.tipo_incremento_mensual,
        incremento_mensual: updated.incremento_mensual_centavos ? updated.incremento_mensual_centavos / 100 : "",
        incremento_mensual_porcentaje: parseFloat(updated.incremento_mensual_porcentaje?.toString() || "0"),
        fecha_inicio_acumulacion: updated.fecha_inicio_acumulacion,
        reglas_progresivas: parseProgressiveSurchargeTiers(updated.reglas_progresivas) ?? [],
        aplica_fines_semana: updated.aplica_fines_semana,
        aplica_festivos: updated.aplica_festivos,
        tipo_calculo: frontendType,
        activo: updated.activo
      });
    } catch (error: any) {
      console.error("Error updating surcharge rule:", error);
      res.status(500).json({ message: "Error updating surcharge rule" });
    }
  });

  // Delete complete surcharge rule
  app.delete("/api/payment-config/surcharge-rules-complete/:id", authenticateToken, async (req: any, res) => {
    try {
      const ruleId = parseInt(req.params.id);
      if (!ruleId || isNaN(ruleId)) return res.status(400).json({ message: "ID inválido" });
      const campusId = req.user?.campus_id;
      const tenantId = req.user?.tenant_id;

      // ── Guard de rol ──────────────────────────────────────────────────────
      if (!hasPermissionForUser(req.user, MODULES.SETTINGS, ACTIONS.CONFIGURE)) {
        return res.status(403).json({ message: "Sin permisos para configurar reglas de recargo" });
      }
      if (!campusId) return res.status(400).json({ message: "Campus requerido" });
      if (!await checkCampusTenant(Number(campusId), tenantId, res)) return;

      const [deleted] = await db
        .delete(payment_surcharge_rules)
        .where(tenantId
          ? and(eq(payment_surcharge_rules.id, ruleId), eq(payment_surcharge_rules.campus_id, campusId), eq(payment_surcharge_rules.tenant_id, tenantId))
          : and(eq(payment_surcharge_rules.id, ruleId), eq(payment_surcharge_rules.campus_id, campusId)))
        .returning({ id: payment_surcharge_rules.id });
      
      if (!deleted) return res.status(404).json({ message: "Regla de recargo no encontrada" });
      res.json({ success: true });
    } catch (error: any) {
      console.error("Error deleting surcharge rule:", error);
      res.status(500).json({ message: "Error eliminando regla de recargo" });
    }
  });

  // Create payment due date configuration
  app.post("/api/payment-config/due-dates", authenticateToken, legacyPaymentConfigWriteGone, async (req, res) => {
    try {
      const campusId = (req as any).user?.campus_id;
      const { concepto, dia_vencimiento, mes_aplicacion, activo } = req.body;

      // Fix HTML entity encoding issue
      const cleanedMesAplicacion = typeof mes_aplicacion === 'string' 
        ? mes_aplicacion.replace(/&quot;/g, '"') 
        : mes_aplicacion;

      const dueDateData = {
        campus_id: campusId,
        concepto,
        dia_vencimiento: parseInt(dia_vencimiento) || dia_vencimiento,
        mes_aplicacion: Array.isArray(cleanedMesAplicacion) ? JSON.stringify(cleanedMesAplicacion) : cleanedMesAplicacion,
        activo: activo !== undefined ? activo : true
      };

      const createdDueDate = await storage.createPaymentDueDate(dueDateData);
      
      // Verify creation by querying database
      const verification = await db
        .select()
        .from(payment_due_dates)
        .where(eq(payment_due_dates.id, createdDueDate.id));
      
      res.status(201).json({ message: "Fecha de vencimiento creada correctamente", data: createdDueDate });
    } catch (error: any) {
      console.error("🚀 Error creating payment due date:", error);
      res.status(500).json({ message: "Error creating payment due date" });
    }
  });

  // Update payment due date configuration
  app.put("/api/payment-config/due-dates/:id", authenticateToken, legacyPaymentConfigWriteGone, async (req: any, res) => {
    try {
      const dueDateId = parseInt(req.params.id);
      if (!dueDateId || isNaN(dueDateId)) return res.status(400).json({ message: "ID inválido" });
      const campusId = req.user?.campus_id;
      if (!campusId) return res.status(400).json({ message: "Campus requerido" });

      // Ownership check: verificar que el registro pertenece al campus del usuario
      const [existing] = await db.select({ id: payment_due_dates.id })
        .from(payment_due_dates)
        .where(and(eq(payment_due_dates.id, dueDateId), eq(payment_due_dates.campus_id, campusId)))
        .limit(1);
      if (!existing) return res.status(404).json({ message: "Fecha de vencimiento no encontrada" });

      const { concepto, dia_vencimiento, mes_aplicacion, activo } = req.body;

      // Fix HTML entity encoding issue
      const cleanedMesAplicacion = typeof mes_aplicacion === 'string' 
        ? mes_aplicacion.replace(/&quot;/g, '"') 
        : mes_aplicacion;

      const updates = {
        concepto,
        dia_vencimiento: parseInt(dia_vencimiento) || dia_vencimiento,
        mes_aplicacion: Array.isArray(cleanedMesAplicacion) ? JSON.stringify(cleanedMesAplicacion) : cleanedMesAplicacion,
        activo: activo !== undefined ? activo : true
      };

      const updatedDueDate = await storage.updatePaymentDueDate(dueDateId, updates);
      
      if (!updatedDueDate) {
        return res.status(404).json({ message: "Fecha de vencimiento no encontrada" });
      }
      
      res.json({ message: "Fecha de vencimiento actualizada correctamente", data: updatedDueDate });
    } catch (error: any) {
      console.error("Error updating payment due date:", error);
      res.status(500).json({ message: "Error actualizando fecha de vencimiento" });
    }
  });

  // Delete payment due date configuration
  app.delete("/api/payment-config/due-dates/:id", authenticateToken, legacyPaymentConfigWriteGone, async (req: any, res) => {
    try {
      const dueDateId = parseInt(req.params.id);
      if (!dueDateId || isNaN(dueDateId)) return res.status(400).json({ message: "ID inválido" });
      const campusId = req.user?.campus_id;
      if (!campusId) return res.status(400).json({ message: "Campus requerido" });

      // Ownership check antes de delegar a storage
      const [existing] = await db.select({ id: payment_due_dates.id })
        .from(payment_due_dates)
        .where(and(eq(payment_due_dates.id, dueDateId), eq(payment_due_dates.campus_id, campusId)))
        .limit(1);
      if (!existing) return res.status(404).json({ message: "Fecha de vencimiento no encontrada" });

      const deleted = await storage.deletePaymentDueDate(dueDateId);
      if (!deleted) return res.status(404).json({ message: "Fecha de vencimiento no encontrada" });
      
      res.json({ message: "Fecha de vencimiento eliminada correctamente" });
    } catch (error: any) {
      console.error("Error deleting payment due date:", error);
      res.status(500).json({ message: "Error eliminando fecha de vencimiento" });
    }
  });

  // Get surcharge rules configuration
  app.get("/api/payment-config/surcharge-rules", authenticateToken, async (req, res) => {
    try {
      if (!hasPermissionForUser((req as any).user, MODULES.SETTINGS, ACTIONS.READ)) {
        return res.status(403).json({ message: "Sin permisos para ver configuración de recargos" });
      }
      const campusId = Number((req as any).user?.campus_id);
      const tenantId = (req as any).user?.tenant_id;
      if (!Number.isSafeInteger(campusId) || campusId <= 0) {
        return res.status(400).json({ message: "Campus requerido" });
      }
      if (!await checkCampusTenant(campusId, tenantId, res)) return;
      const rules = await db
        .select()
        .from(payment_surcharge_rules)
        .where(tenantId
          ? and(eq(payment_surcharge_rules.campus_id, campusId), eq(payment_surcharge_rules.tenant_id, tenantId))
          : eq(payment_surcharge_rules.campus_id, campusId));
      res.json(rules);
    } catch (error: any) {
      console.error("Error fetching surcharge rules:", error);
      res.status(500).json({ message: "Error fetching surcharge rules" });
    }
  });

  // Create surcharge rule
  app.post("/api/payment-config/surcharge-rules", authenticateToken, legacyPaymentConfigWriteGone, async (req, res) => {
    try {
      const campusId = (req as any).user.campus_id;
      const { 
        nombre, tipo, dias_gracia, porcentaje, monto_fijo_centavos, 
        reglas_progresivas, aplica_fines_semana, aplica_festivos, 
        monto_maximo_centavos, activo 
      } = req.body;
      
      const ruleData = {
        campus_id: campusId,
        nombre,
        tipo,
        concepto: nombre, // Use nombre as concepto for compatibility
        dias_gracia,
        porcentaje,
        monto_fijo_centavos,
        reglas_progresivas: reglas_progresivas ? JSON.stringify(reglas_progresivas) : null,
        aplica_fines_semana,
        aplica_festivos,
        monto_maximo_centavos,
        activo
      };

      const createdRule = await storage.createSurchargeRule(ruleData);
      res.status(201).json(createdRule);
    } catch (error: any) {
      console.error("Error creating surcharge rule:", error);
      res.status(500).json({ message: "Error creating surcharge rule" });
    }
  });

  // Update surcharge rule
  app.put("/api/payment-config/surcharge-rules/:id", authenticateToken, legacyPaymentConfigWriteGone, async (req: any, res) => {
    try {
      const ruleId = parseInt(req.params.id);
      if (!ruleId || isNaN(ruleId)) return res.status(400).json({ message: "ID inválido" });
      const campusId = req.user?.campus_id;
      if (!campusId) return res.status(400).json({ message: "Campus requerido" });

      // ── Guard de rol ──────────────────────────────────────────────────────
      if (!hasPermissionForUser(req.user, MODULES.SETTINGS, ACTIONS.CONFIGURE)) {
        return res.status(403).json({ message: "Sin permisos para configurar reglas de recargo" });
      }

      // Ownership check
      const [existing] = await db.select({ id: payment_surcharge_rules.id })
        .from(payment_surcharge_rules)
        .where(and(eq(payment_surcharge_rules.id, ruleId), eq(payment_surcharge_rules.campus_id, campusId)))
        .limit(1);
      if (!existing) return res.status(404).json({ message: "Regla de recargo no encontrada" });

      const { 
        nombre, tipo, dias_gracia, porcentaje, monto_fijo_centavos, 
        reglas_progresivas, aplica_fines_semana, aplica_festivos, 
        monto_maximo_centavos, activo 
      } = req.body;
      
      const updates = {
        nombre,
        tipo,
        dias_gracia,
        porcentaje,
        monto_fijo_centavos,
        reglas_progresivas: reglas_progresivas ? JSON.stringify(reglas_progresivas) : null,
        aplica_fines_semana,
        aplica_festivos,
        monto_maximo_centavos,
        activo
      };

      const updatedRule = await storage.updateSurchargeRule(ruleId, updates);
      if (!updatedRule) return res.status(404).json({ message: "Regla de recargo no encontrada" });
      res.json(updatedRule);
    } catch (error: any) {
      console.error("Error updating surcharge rule:", error);
      res.status(500).json({ message: "Error actualizando regla de recargo" });
    }
  });

  // Delete surcharge rule
  app.delete("/api/payment-config/surcharge-rules/:id", authenticateToken, legacyPaymentConfigWriteGone, async (req: any, res) => {
    try {
      const ruleId = parseInt(req.params.id);
      if (!ruleId || isNaN(ruleId)) return res.status(400).json({ message: "ID inválido" });
      const campusId = req.user?.campus_id;
      if (!campusId) return res.status(400).json({ message: "Campus requerido" });

      // ── Guard de rol ──────────────────────────────────────────────────────
      if (!hasPermissionForUser(req.user, MODULES.SETTINGS, ACTIONS.CONFIGURE)) {
        return res.status(403).json({ message: "Sin permisos para configurar reglas de recargo" });
      }

      // Ownership check
      const [existing] = await db.select({ id: payment_surcharge_rules.id })
        .from(payment_surcharge_rules)
        .where(and(eq(payment_surcharge_rules.id, ruleId), eq(payment_surcharge_rules.campus_id, campusId)))
        .limit(1);
      if (!existing) return res.status(404).json({ message: "Regla de recargo no encontrada" });

      const deleted = await storage.deleteSurchargeRule(ruleId);
      if (!deleted) return res.status(404).json({ message: "Regla de recargo no encontrada" });
      res.json({ message: "Regla de recargo eliminada correctamente" });
    } catch (error: any) {
      console.error("Error deleting surcharge rule:", error);
      res.status(500).json({ message: "Error eliminando regla de recargo" });
    }
  });

  // MIGRATION API ROUTES - Para que Refeerence pueda migrar EDUPAY desde Replit
  app.use('/api/migration', (await import('../replit-migration-api')).default);
}
