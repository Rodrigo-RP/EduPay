/**
 * TESTS — Cartera única en dashboards y reportes (paquete P8: Q-53 a Q-57)
 *
 * Definiciones (confirmadas por Karla, 30-nov-2026): cartera pendiente = saldo neto (monto menos beca, más recargo, menos lo aplicado)
 * de los cargos abiertos (no pagados, cancelados, reestructurados ni condonados); vencida = la parte con vencimiento anterior a hoy,
 * parciales incluidos; alumno con adeudo = saldo neto pendiente mayor a cero.
 *
 * Caso controlado, un campus propio (fechas relativas a hoy):
 *   A  vencido, 100000, sin pagos, 2 tutores y 3 pagos históricos      -> saldo 100000 vencido
 *   B  vencido, 100000 con beca 50%, recargo 10000, pago parcial 20000  -> saldo 40000 vencido
 *   C  por vencer en 20 días, 80000, sin pagos                          -> saldo 80000 no vencido
 *   D  alumno solo con cargos cancelado, reestructurado, condonado y pagado -> sin adeudo
 *   E  alumno inactivo con un cargo vencido de 30000                    -> saldo 30000 vencido (cuenta en cartera)
 *   Pendiente = 100000 + 40000 + 80000 + 30000 = 250000; vencido = 170000; alumnos con adeudo = 4 (A, B, C, E).
 *
 * IP-01: dashboard administrativo.  IP-02: consejo.  IP-03: contador.  IP-04: antigüedad.  IP-05: semáforo y reporte de riesgo
 * (A con 2 tutores y pagos históricos no multiplica el adeudo; B con pago parcial aparece).  IP-06: morosos.  IP-07: coinciden entre sí.
 *
 * Requiere el servidor en localhost:5000, como el resto de pruebas de este directorio.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { pool } from "../db";
import jwt from "../test-support/session-jwt";
import { JWT_SECRET } from "../routes/shared";
import { schoolDate } from "../../shared/school-date";

const BASE = "http://localhost:5000";
const ts = Date.now();
let tenantId: number, campusId: number, userId: number, conceptId: number;
let token: string;
const ids = {} as Record<"A" | "B" | "C" | "D" | "E", number>;

const addDays = (iso: string, days: number) => new Date(new Date(`${iso}T00:00:00Z`).getTime() + days * 86_400_000).toISOString().slice(0, 10);
const HOY = schoolDate();
const CICLO = (() => { const [y, m] = HOY.split("-").map(Number); return m >= 8 ? `${y}-${y + 1}` : `${y - 1}-${y}`; })();

async function get(path: string) {
  const r = await fetch(`${BASE}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}
async function student(tag: string, status = "activo") {
  return (await pool.query(
    `INSERT INTO students (tenant_id, campus_id, nombres, apellido_paterno, nombre_completo, nivel_escolar, grado, grupo, id_referencia, status)
     VALUES ($1,$2,$3,'Cartera',$4,'Primaria','3°','A',$5,$6) RETURNING id`,
    [tenantId, campusId, `IP${tag}`, `IP${tag} Cartera`, `IP-${tag}-${ts}`, status])).rows[0].id as number;
}
async function charge(studentId: number, o: { monto: number; venc: string; estado?: string; beca?: string; recargo?: number }) {
  return (await pool.query(
    `INSERT INTO charges (tenant_id, student_id, concept_id, ciclo_escolar, fecha_emision, fecha_vencimiento, monto_base_centavos, beca_aplicada, recargo_aplicado_centavos, estado)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
    [tenantId, studentId, conceptId, CICLO, addDays(HOY, -90), o.venc, o.monto, o.beca ?? "0.00", o.recargo ?? 0, o.estado ?? "pendiente"])).rows[0].id as number;
}
async function pay(chargeId: number, monto: number, estado = "parcial") {
  const p = (await pool.query(
    `INSERT INTO payments (tenant_id, charge_id, metodo, referencia_pasarela, monto_centavos, estado) VALUES ($1,$2,'efectivo',$3,$4,'exitoso') RETURNING id`,
    [tenantId, chargeId, `IP-${ts}-${chargeId}-${monto}`, monto])).rows[0].id;
  await pool.query(`INSERT INTO payment_applications (payment_id, charge_id, amount_centavos) VALUES ($1,$2,$3)`, [p, chargeId, monto]);
  await pool.query(`UPDATE charges SET estado = $2 WHERE id = $1`, [chargeId, estado]);
}

beforeAll(async () => {
  tenantId = (await pool.query(`INSERT INTO tenants (nombre_legal, rfc) VALUES ($1,$2) RETURNING id`, [`IP Tenant ${ts}`, `IP${ts}`.slice(0, 13)])).rows[0].id;
  campusId = (await pool.query(`INSERT INTO campuses (nombre, tenant_id) VALUES ($1,$2) RETURNING id`, [`Campus IP ${ts}`, tenantId])).rows[0].id;
  userId = (await pool.query(
    `INSERT INTO users (tenant_id, campus_id, name, email, password_hash, role)
     VALUES ($1,$2,'IP Admin',$3,'$2b$10$fakehashfortestonly000000000000000','administrador_general') RETURNING id`,
    [tenantId, campusId, `ip-${ts}@test.com`])).rows[0].id;
  token = jwt.sign({ id: userId, email: `ip-${ts}@test.com`, role: "administrador_general", campus_id: campusId, tenant_id: tenantId }, JWT_SECRET, { expiresIn: "1h" });
  conceptId = (await pool.query(
    `INSERT INTO concepts (tenant_id, campus_id, nombre, tipo, periodicidad, monto_centavos) VALUES ($1,$2,'Colegiatura IP','colegiatura','mensual',100000) RETURNING id`,
    [tenantId, campusId])).rows[0].id;

  ids.A = await student("A"); ids.B = await student("B"); ids.C = await student("C"); ids.D = await student("D"); ids.E = await student("E", "baja");
  const vencido = addDays(HOY, -30);
  const cA = await charge(ids.A, { monto: 100000, venc: vencido });
  for (const [i, g] of [1, 2].entries()) {
    const gid = (await pool.query(`INSERT INTO guardians (tenant_id, campus_id, nombre_completo, email) VALUES ($1,$2,$3,$4) RETURNING id`, [tenantId, campusId, `IP Tutor ${i + 1}`, `ip-t${g}-${ts}@test.com`])).rows[0].id;
    await pool.query(`INSERT INTO student_guardian (student_id, guardian_id) VALUES ($1,$2)`, [ids.A, gid]);
  }
  for (const m of [10000, 20000, 30000]) {
    const hist = await charge(ids.A, { monto: m, venc: addDays(HOY, -100), estado: "pagado" });
    await pay(hist, m, "pagado");
  }
  void cA;
  const cB = await charge(ids.B, { monto: 100000, venc: vencido, beca: "50.00", recargo: 10000 });
  await pay(cB, 20000, "parcial");
  await charge(ids.C, { monto: 80000, venc: addDays(HOY, 20) });
  await charge(ids.D, { monto: 50000, venc: vencido, estado: "cancelado" });
  await charge(ids.D, { monto: 60000, venc: vencido, estado: "reestructurado" });
  await charge(ids.D, { monto: 70000, venc: vencido, estado: "condonado" });
  await charge(ids.D, { monto: 90000, venc: vencido, estado: "pagado" });
  await charge(ids.E, { monto: 30000, venc: vencido });
});
afterAll(async () => {
  await pool.query(`DELETE FROM payment_applications WHERE charge_id IN (SELECT id FROM charges WHERE tenant_id = $1)`, [tenantId]);
  await pool.query(`DELETE FROM payments WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM charges WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM student_guardian WHERE student_id IN (SELECT id FROM students WHERE tenant_id = $1)`, [tenantId]);
  await pool.query(`DELETE FROM guardians WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM concepts WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM students WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM users WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM campuses WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM tenants WHERE id = $1`, [tenantId]);
});

const PENDIENTE = 250000, VENCIDO = 170000;

describe("Cartera única", () => {
  it("IP-01: dashboard administrativo: por cobrar, vencido, alumnos activos y con adeudo", async () => {
    const r = await get(`/api/admin/dashboard/${campusId}?ciclo=${CICLO}`);
    expect(r.status).toBe(200);
    const m = r.body.ciclo_metrics;
    expect(Number(m.por_cobrar)).toBe(PENDIENTE);
    expect(Number(m.vencido)).toBe(VENCIDO);
    expect(Number(m.alumnos_activos), "alumnos con status activo (A, B, C, D)").toBe(4);
    expect(Number(m.alumnos_con_adeudo), "A, B, C y E").toBe(4);
  });

  it("IP-02: consejo: pendiente y vencido reales; el vencido no es un porcentaje del pendiente", async () => {
    const r = await get(`/api/reportes/consejo`);
    expect(r.status).toBe(200);
    expect(Number(r.body.kpis.pendiente)).toBe(PENDIENTE);
    expect(Number(r.body.kpis.vencido)).toBe(VENCIDO);
    const top = r.body.top_deudores as any[];
    expect(top.map((t) => Number(t.adeudo_centavos))).toEqual([100000, 80000, 40000, 30000]);
  });

  it("IP-03: contador: pendiente, vencido y alumnos con saldo", async () => {
    const r = await get(`/api/dashboard/contador`);
    expect(r.status).toBe(200);
    expect(Number(r.body.financial_summary.total_pending)).toBe(PENDIENTE);
    expect(Number(r.body.financial_summary.total_overdue)).toBe(VENCIDO);
    expect(Number(r.body.financial_summary.students_with_balance)).toBe(4);
  });

  it("IP-04: antigüedad de saldos: total de la cartera", async () => {
    const r = await get(`/api/reportes/antiguedad-saldos`);
    expect(r.status).toBe(200);
    expect(Number(r.body.total_cartera_centavos)).toBe(PENDIENTE);
  });

  it("IP-05: semáforo y reporte de riesgo: el adeudo no se multiplica y el parcial aparece", async () => {
    const sem = (await get(`/api/riesgo/semaforo/${campusId}`)).body as any[];
    const rep = ((await get(`/api/reportes/riesgo`)).body.detalle ?? []) as any[];
    for (const [alumno, esperado] of [["A", 100000], ["B", 40000], ["C", 80000]] as const) {
      const fila = sem.filter((x) => x.student_id === ids[alumno]);
      expect(fila, `una sola fila de semáforo para ${alumno}`).toHaveLength(1);
      expect(Number(fila[0].adeudo_centavos), `semáforo ${alumno}`).toBe(esperado);
      const fr = rep.find((x) => Number(x.student_id) === ids[alumno]);
      expect(Number(fr?.adeudo_centavos), `riesgo ${alumno}`).toBe(esperado);
    }
    const b = sem.find((x) => x.student_id === ids.B);
    expect(b.semaforo, "con adeudo vencido no sale en verde").not.toBe("verde");
    expect(Number(b.dias_vencido)).toBe(30);
    const d = sem.find((x) => x.student_id === ids.D);
    expect(Number(d.adeudo_centavos), "cancelado, reestructurado, condonado y pagado no son adeudo").toBe(0);
  });

  it("IP-06: morosos: alumnos con saldo vencido, parciales incluidos", async () => {
    const r = await get(`/api/admin/cargos/morosos`);
    expect(r.status).toBe(200);
    expect((r.body as any[]).map((m) => Number(m.adeudo_centavos))).toEqual([100000, 40000, 30000]);
  });

  it("IP-08: los alias sin campusId (los que usa la interfaz) dan las mismas cifras", async () => {
    const sem = (await get(`/api/riesgo/semaforo`)).body as any[];
    for (const [alumno, esperado] of [["A", 100000], ["B", 40000], ["C", 80000]] as const) {
      const fila = sem.filter((x) => x.student_id === ids[alumno]);
      expect(fila, `una sola fila para ${alumno}`).toHaveLength(1);
      expect(Number(fila[0].adeudo_centavos), `alias semáforo ${alumno}`).toBe(esperado);
    }
    const dash = (await get(`/api/admin/dashboard`)).body;
    expect(Number(dash.total_pending), "alias del dashboard").toBe(PENDIENTE);
  });

  it("IP-09: Cuentas por cobrar suma números (no texto) y da la misma cartera", async () => {
    const r = await get(`/api/accounts-receivable`);
    expect(r.status).toBe(200);
    const filas = r.body as any[];
    for (const f of filas) {
      expect(typeof f.pendiente_pagar_centavos, "el saldo es un número").toBe("number");
      expect(typeof f.monto_inicial_centavos).toBe("number");
    }
    const total = filas.reduce((s, f) => s + f.pendiente_pagar_centavos, 0);
    expect(total, "total por cobrar").toBe(PENDIENTE);
    const deD = filas.filter((f) => f.student_id === ids.D);
    expect(deD.length).toBeGreaterThan(0);
    expect(deD.every((f) => f.pendiente_pagar_centavos === 0), "cancelado, reestructurado, condonado y pagado no se deben").toBe(true);
    const b = filas.find((f) => f.student_id === ids.B);
    expect(b.pendiente_pagar_centavos, "beca 50%, recargo 10000 y pago parcial 20000").toBe(40000);
  });

  it("IP-07: todas las pantallas coinciden en la cartera pendiente", async () => {
    const dash = Number((await get(`/api/admin/dashboard/${campusId}?ciclo=${CICLO}`)).body.ciclo_metrics.por_cobrar);
    const consejo = Number((await get(`/api/reportes/consejo`)).body.kpis.pendiente);
    const contador = Number((await get(`/api/dashboard/contador`)).body.financial_summary.total_pending);
    const antiguedad = Number((await get(`/api/reportes/antiguedad-saldos`)).body.total_cartera_centavos);
    expect(new Set([dash, consejo, contador, antiguedad]).size).toBe(1);
  });
});
