/**
 * TESTS — Recargos y convenios (paquete P4 de docs/qa/plan-correcciones-2026-11.md)
 *
 * CRV-01 y CRV-02: un cargo vencido con pago parcial recibe recargo, calculado sobre lo que falta por pagar (Q-40);
 *                  un cargo pagado por completo no recibe recargo.
 * CRV-03: al crear un convenio de reestructuración, los cargos originales quedan "reestructurado" (no "cancelado"),
 *         las cuotas heredan el ciclo escolar y los originales dejan de ofrecerse para cobro (Q-41).
 * CRV-04: el ciclo escolar se deriva de la fecha (agosto a julio).
 *
 * CRV-03 requiere el servidor en localhost:5000, como el resto de pruebas de este directorio.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { pool } from "../db";
import jwt from "../test-support/session-jwt";
import { JWT_SECRET } from "../routes/shared";
import { applyMonthlySurcharges } from "../lib/surcharge-accrual";
import { schoolCycleForDate } from "../lib/charge-period";

const BASE = "http://localhost:5000";
const ts = Date.now();
let tenantId: number, campusId: number, userId: number, studentId: number, conceptId: number, token: string;

async function api(method: "GET" | "POST", path: string, body?: object) {
  const r = await fetch(`${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}
const charge = async (monto: number, venc: string, ciclo: string | null = "2026-2027") => (await pool.query(
  `INSERT INTO charges (tenant_id, student_id, concept_id, ciclo_escolar, fecha_emision, fecha_vencimiento, monto_base_centavos, beca_aplicada, recargo_aplicado_centavos, estado)
   VALUES ($1,$2,$3,$4,'2026-08-01',$5,$6,'0.00',0,'pendiente') RETURNING id`,
  [tenantId, studentId, conceptId, ciclo, venc, monto])).rows[0].id as number;
const row = async (id: number) => (await pool.query(`SELECT estado, recargo_aplicado_centavos FROM charges WHERE id = $1`, [id])).rows[0];
async function pagar(chargeId: number, monto: number) {
  const p = (await pool.query(
    `INSERT INTO payments (tenant_id, charge_id, metodo, monto_centavos, estado, referencia_pasarela)
     VALUES ($1,$2,'efectivo',$3,'exitoso',$4) RETURNING id`, [tenantId, chargeId, monto, `CRV-${ts}-${chargeId}`])).rows[0].id;
  await pool.query(`INSERT INTO payment_applications (payment_id, charge_id, amount_centavos) VALUES ($1,$2,$3)`, [p, chargeId, monto]);
  await pool.query(`UPDATE charges SET estado = 'parcial' WHERE id = $1`, [chargeId]);
}

beforeAll(async () => {
  tenantId = (await pool.query(`INSERT INTO tenants (nombre_legal, rfc) VALUES ($1,$2) RETURNING id`, [`CRV Tenant ${ts}`, `CRV${ts}`.slice(0, 13)])).rows[0].id;
  campusId = (await pool.query(`INSERT INTO campuses (nombre, tenant_id) VALUES ($1,$2) RETURNING id`, [`Campus CRV ${ts}`, tenantId])).rows[0].id;
  userId = (await pool.query(
    `INSERT INTO users (tenant_id, campus_id, name, email, password_hash, role)
     VALUES ($1,$2,'CRV',$3,'$2b$10$fakehashfortestonly000000000000000','administrador_campus') RETURNING id`,
    [tenantId, campusId, `crv-${ts}@test.com`])).rows[0].id;
  token = jwt.sign({ id: userId, email: `crv-${ts}@test.com`, role: "administrador_campus", campus_id: campusId, tenant_id: tenantId }, JWT_SECRET, { expiresIn: "1h" });
  studentId = (await pool.query(
    `INSERT INTO students (tenant_id, campus_id, nombres, apellido_paterno, nombre_completo, nivel_escolar, grado, grupo, id_referencia, status)
     VALUES ($1,$2,'CRV','Alumno',$3,'Primaria','3°','A',$4,'activo') RETURNING id`, [tenantId, campusId, `CRV ${ts}`, `CRV-${ts}`])).rows[0].id;
  conceptId = (await pool.query(
    `INSERT INTO concepts (tenant_id, campus_id, nombre, tipo, periodicidad, monto_centavos)
     VALUES ($1,$2,'Colegiatura CRV','colegiatura','mensual',100000) RETURNING id`, [tenantId, campusId])).rows[0].id;
  await pool.query(
    `INSERT INTO payment_surcharge_rules (campus_id, tenant_id, concept_id, concepto, nombre, tipo, dias_gracia, porcentaje, aplica_fines_semana, aplica_festivos, activo)
     VALUES ($1,$2,$3,'Colegiatura CRV','Regla CRV','porcentaje',0,'10.00',true,true,true)`, [campusId, tenantId, conceptId]);
});
afterAll(async () => {
  await pool.query(`DELETE FROM charge_surcharge_periods WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM payment_applications WHERE charge_id IN (SELECT id FROM charges WHERE tenant_id = $1)`, [tenantId]);
  await pool.query(`DELETE FROM payments WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM charges WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM payment_plans WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM payment_surcharge_rules WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM concepts WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM students WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM users WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM campuses WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM tenants WHERE id = $1`, [tenantId]);
});

describe("Recargos por mora", () => {
  it("CRV-01 y CRV-02: el parcial recibe recargo sobre lo pendiente; el pagado no", async () => {
    const sinPago = await charge(100000, "2026-09-10");
    const parcial = await charge(100000, "2026-09-10");
    await pagar(parcial, 20000);
    const pagado = await charge(100000, "2026-09-10");
    await pool.query(`UPDATE charges SET estado = 'pagado' WHERE id = $1`, [pagado]);

    const r = await applyMonthlySurcharges({ campusId, tenantId, asOf: "2026-09-20" });
    expect(r.actualizados).toBe(2);
    expect(Number((await row(sinPago)).recargo_aplicado_centavos)).toBe(10000);
    expect(Number((await row(parcial)).recargo_aplicado_centavos), "10% de lo que falta (80000)").toBe(8000);
    expect(Number((await row(pagado)).recargo_aplicado_centavos)).toBe(0);
    const otra = await applyMonthlySurcharges({ campusId, tenantId, asOf: "2026-09-20" });
    expect(otra.actualizados, "repetir el mismo mes no acumula").toBe(0);
    expect(Number((await row(parcial)).recargo_aplicado_centavos)).toBe(8000);
  });
});

describe("Convenios", () => {
  it("CRV-03: los originales quedan reestructurado, las cuotas heredan el ciclo y no se ofrecen para cobro", async () => {
    const c1 = await charge(60000, "2026-12-30", "2025-2026");
    const c2 = await charge(60000, "2026-12-30", "2026-2027");
    const antes = await api("GET", `/api/payments/manual-options?student_id=${studentId}`);
    expect(JSON.stringify(antes.body), "antes del convenio sí se ofrecen").toContain(String(c1));

    const r = await api("POST", "/api/planes-pago", { charge_ids: [c1, c2], numero_pagos: 3, fecha_inicio: "2026-12-01", frecuencia: "mensual", monto_inicial_centavos: 0 });
    expect(r.status).toBeLessThan(300);
    expect((await row(c1)).estado).toBe("reestructurado");
    expect((await row(c2)).estado).toBe("reestructurado");
    const cuotas = (await pool.query(`SELECT ciclo_escolar, monto_base_centavos FROM charges WHERE plan_id = $1`, [r.body.id])).rows;
    expect(cuotas).toHaveLength(3);
    expect(cuotas.every((c) => c.ciclo_escolar === "2026-2027"), "hereda el ciclo del origen más reciente").toBe(true);
    expect(cuotas.reduce((s, c) => s + Number(c.monto_base_centavos), 0)).toBe(120000);

    const despues = await api("GET", `/api/payments/manual-options?student_id=${studentId}`);
    const ofrecidos = JSON.stringify(despues.body);
    expect(ofrecidos.includes(`"charge_id":${c1}`) || ofrecidos.includes(`"id":${c1},`), "el original no se ofrece para cobro").toBe(false);
  });

  it("CRV-04: el ciclo escolar se deriva de la fecha", () => {
    expect(schoolCycleForDate("2026-12-01")).toBe("2026-2027");
    expect(schoolCycleForDate("2027-03-15")).toBe("2026-2027");
    expect(schoolCycleForDate("2026-07-31")).toBe("2025-2026");
    expect(schoolCycleForDate("2026-08-01")).toBe("2026-2027");
  });
});
