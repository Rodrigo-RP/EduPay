/**
 * Endurecimiento por escuela (tenant) ante filas con tenant_id nulo o de otra escuela.
 *
 * Contexto: students, guardians, charges, payments, bank_transactions y scholarships admiten tenant_id nulo. En producción
 * no hay ninguna fila así (conteo del 23-dic-2026), por lo que se puede exigir la coincidencia exacta sin ocultar datos
 * reales. Estas pruebas fijan que, si apareciera una fila sin escuela o de otra escuela, no se muestra ni se concilia.
 *
 *  TN-01..03  GET /api/guardian/dashboard no devuelve alumnos, cargos ni pagos con tenant nulo, y exige tenant en el token.
 *  TN-04..07  applyReconciliation() no concilia un movimiento o un cargo sin escuela / de otra escuela, y es atómica.
 *  TN-08      Las lecturas de la conciliación automática no toman movimientos sin escuela.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { pool, db } from "../db";
import { applyReconciliation } from "../routes/conciliacion";
import { tenants, campuses } from "../../shared/schema";
import jwt from "../test-support/session-jwt";
import { JWT_SECRET } from "../routes/shared";

const BASE = "http://localhost:5000";
const ts = Date.now().toString().slice(-7);

let tenantA = 0;
let tenantB = 0;
let campusId = 0;
let guardianId = 0;
let studentA = 0;
let studentNull = 0;
let conceptId = 0;
let familyId = 0;
let chargeVisible = 0;
let chargeNullTenant = 0;
let paymentVisible = 0;
let paymentNullTenant = 0;

const guardianToken = (over: Record<string, unknown> = {}) =>
  jwt.sign({ id: guardianId, tenant_id: tenantA, campus_id: campusId, type: "guardian", ...over }, JWT_SECRET, { expiresIn: "1h" });

async function mkCharge(student: number, tenant: number | null): Promise<number> {
  const r = await pool.query(
    `INSERT INTO charges
       (student_id, tenant_id, concept_id, ciclo_escolar, fecha_emision, fecha_vencimiento,
        monto_base_centavos, beca_aplicada, recargo_aplicado_centavos, estado)
     VALUES ($1,$2,$3,'2025-2026','2025-01-01','2026-12-31',100000,'0.00',0,'pendiente') RETURNING id`,
    [student, tenant, conceptId],
  );
  return Number(r.rows[0].id);
}

async function mkTx(tenant: number | null): Promise<number> {
  const r = await pool.query(
    `INSERT INTO bank_transactions
       (campus_id, tenant_id, fecha, descripcion, monto_centavos, tipo, referencia, estado_conciliacion)
     VALUES ($1,$2,CURRENT_DATE,'TN test',100000,'credito',$3,'pendiente') RETURNING id`,
    [campusId, tenant, `tn-${ts}-${Math.random().toString(36).slice(2, 8)}`],
  );
  return Number(r.rows[0].id);
}

const reconcile = (txId: number, chargeIds: number[]) => applyReconciliation({
  txId, chargeIds, score: 100, familyId: null, tenantId: tenantA, referencia: `REF-TN-${txId}`,
  clabe_ordenante: null, nombre_ordenante: null, monto_tx_centavos: 100000, userId: null,
});

const txState = async (id: number) =>
  (await pool.query(`SELECT estado_conciliacion, charge_id, payment_id FROM bank_transactions WHERE id=$1`, [id])).rows[0] as any;
const chargeState = async (id: number) => (await pool.query(`SELECT estado FROM charges WHERE id=$1`, [id])).rows[0].estado as string;
const paymentsOf = async (chargeIds: number[]) =>
  Number((await pool.query(`SELECT count(*) AS n FROM payments WHERE charge_id = ANY($1::int[])`, [chargeIds])).rows[0].n);

beforeAll(async () => {
  const [a] = await db.insert(tenants).values({ nombre_legal: `Test TN-A ${ts}`, rfc: `TNA${ts}` }).returning();
  const [b] = await db.insert(tenants).values({ nombre_legal: `Test TN-B ${ts}`, rfc: `TNB${ts}` }).returning();
  tenantA = a.id; tenantB = b.id;
  const [c] = await db.insert(campuses).values({ tenant_id: tenantA, nombre: `Campus TN ${ts}` }).returning();
  campusId = c.id;

  guardianId = Number((await pool.query(
    `INSERT INTO guardians (tipo_guardian, nombres, apellido_paterno, correo_institucional_familiar, email, nombre_completo, tenant_id, campus_id)
     VALUES ('padre','Tutor','TN',$1,$1,'Tutor TN Prueba',$2,$3) RETURNING id`,
    [`tutor-tn-${ts}@test.mx`, tenantA, campusId])).rows[0].id);

  const stu = await pool.query(
    `INSERT INTO students (campus_id, tenant_id, nombre_completo, id_referencia, status)
     VALUES ($1,$2,'Alumno TN Visible',$3,'activo'), ($1,NULL,'Alumno TN SinEscuela',$4,'activo') RETURNING id`,
    [campusId, tenantA, `TN-A-${ts}`, `TN-N-${ts}`]);
  studentA = Number(stu.rows[0].id); studentNull = Number(stu.rows[1].id);

  familyId = Number((await pool.query(
    `INSERT INTO families (tenant_id, campus_id, nombre, guardian_id_principal, status)
     VALUES ($1,$2,'Familia TN',$3,'activo') RETURNING id`, [tenantA, campusId, guardianId])).rows[0].id);
  await pool.query(`INSERT INTO family_students (family_id, student_id) VALUES ($1,$2)`, [familyId, studentA]);
  await pool.query(
    `INSERT INTO student_guardian (student_id, guardian_id, es_responsable_pago, porcentaje_responsabilidad)
     VALUES ($1,$3,true,'100.00'),($2,$3,true,'100.00')`, [studentA, studentNull, guardianId]);

  conceptId = Number((await pool.query(
    `INSERT INTO concepts (campus_id, tenant_id, nombre, tipo, periodicidad, monto_centavos)
     VALUES ($1,$2,'Colegiatura TN','colegiatura','mensual',100000) RETURNING id`, [campusId, tenantA])).rows[0].id);

  chargeVisible = await mkCharge(studentA, tenantA);
  chargeNullTenant = await mkCharge(studentA, null);
  const pay = (charge: number, tenant: number | null) => pool.query(
    `INSERT INTO payments (tenant_id, charge_id, guardian_id, metodo, monto_centavos, estado, fecha_pago)
     VALUES ($1,$2,$3,'efectivo',1000,'exitoso',NOW()) RETURNING id`, [tenant, charge, guardianId]);
  paymentVisible = Number((await pay(chargeVisible, tenantA)).rows[0].id);
  paymentNullTenant = Number((await pay(chargeNullTenant, null)).rows[0].id);
});

afterAll(async () => {
  const studentIds = [studentA, studentNull].filter(Boolean);
  const chargeIds = (await pool.query(`SELECT id FROM charges WHERE student_id = ANY($1::int[])`, [studentIds])).rows.map((r: any) => r.id);
  await pool.query(`DELETE FROM payment_applications WHERE charge_id = ANY($1::int[])`, [chargeIds]).catch(() => {});
  await pool.query(`DELETE FROM bank_transactions WHERE campus_id=$1`, [campusId]).catch(() => {});
  await pool.query(`DELETE FROM payments WHERE charge_id = ANY($1::int[]) OR guardian_id=$2`, [chargeIds, guardianId]).catch(() => {});
  await pool.query(`DELETE FROM charges WHERE id = ANY($1::int[])`, [chargeIds]).catch(() => {});
  await pool.query(`DELETE FROM concepts WHERE campus_id=$1`, [campusId]).catch(() => {});
  await pool.query(`DELETE FROM student_guardian WHERE guardian_id=$1`, [guardianId]).catch(() => {});
  await pool.query(`DELETE FROM family_students WHERE family_id=$1`, [familyId]).catch(() => {});
  await pool.query(`DELETE FROM families WHERE id=$1`, [familyId]).catch(() => {});
  await pool.query(`DELETE FROM students WHERE id = ANY($1::int[])`, [studentIds]).catch(() => {});
  await pool.query(`DELETE FROM guardians WHERE id=$1`, [guardianId]).catch(() => {});
  await pool.query(`DELETE FROM audit_log WHERE tenant_id = ANY($1::int[])`, [[tenantA, tenantB]]).catch(() => {});
  await pool.query(`DELETE FROM campuses WHERE id=$1`, [campusId]).catch(() => {});
  await pool.query(`DELETE FROM tenants WHERE id = ANY($1::int[])`, [[tenantA, tenantB]]).catch(() => {});
});

describe("GET /api/guardian/dashboard con filas sin escuela", () => {
  const getDashboard = async (token: string) => {
    const res = await fetch(`${BASE}/api/guardian/dashboard`, { headers: { Authorization: `Bearer ${token}` } });
    return { status: res.status, body: await res.json().catch(() => ({})) as any };
  };

  it("TN-01: no devuelve alumnos con tenant nulo", async () => {
    const { status, body } = await getDashboard(guardianToken());
    expect(status, JSON.stringify(body)).toBe(200);
    const ids = body.students.map((s: any) => s.id);
    expect(ids).toContain(studentA);
    expect(ids).not.toContain(studentNull);
  });

  it("TN-02: no devuelve cargos ni pagos con tenant nulo", async () => {
    const { body } = await getDashboard(guardianToken());
    const charges = body.pendingCharges.map((c: any) => c.id);
    expect(charges).toContain(chargeVisible);
    expect(charges).not.toContain(chargeNullTenant);
    const payments = body.paymentHistory.map((p: any) => p.id);
    expect(payments).toContain(paymentVisible);
    expect(payments).not.toContain(paymentNullTenant);
  });

  it("TN-03: un token de tutor sin tenant no ve nada (antes se devolvía todo sin filtrar)", async () => {
    const { status, body } = await getDashboard(guardianToken({ tenant_id: undefined }));
    expect(status).toBe(403);
    expect(JSON.stringify(body)).not.toContain(String(studentNull));
    expect(body.students).toBeUndefined();
  });
});

describe("applyReconciliation() con movimientos o cargos sin escuela / de otra escuela", () => {
  it("TN-04: un movimiento sin escuela no se concilia", async () => {
    const tx = await mkTx(null);
    const charge = await mkCharge(studentA, tenantA);
    expect(await reconcile(tx, [charge])).toBeNull();
    expect((await txState(tx)).estado_conciliacion).toBe("pendiente");
    expect(await chargeState(charge)).toBe("pendiente");
    expect(await paymentsOf([charge])).toBe(0);
  });

  it("TN-05: un movimiento de otra escuela no se concilia con cargos de esta", async () => {
    const tx = await mkTx(tenantB);
    const charge = await mkCharge(studentA, tenantA);
    expect(await reconcile(tx, [charge])).toBeNull();
    expect((await txState(tx)).estado_conciliacion).toBe("pendiente");
    expect(await chargeState(charge)).toBe("pendiente");
    expect(await paymentsOf([charge])).toBe(0);
  });

  it("TN-06: un cargo sin escuela no se paga y no deja pagado a ningún otro (todo o nada)", async () => {
    const tx = await mkTx(tenantA);
    const good = await mkCharge(studentA, tenantA);
    const orphan = await mkCharge(studentA, null);
    expect(await reconcile(tx, [good, orphan])).toBeNull();
    expect((await txState(tx)).estado_conciliacion).toBe("pendiente");
    expect(await chargeState(good)).toBe("pendiente");
    expect(await chargeState(orphan)).toBe("pendiente");
    expect(await paymentsOf([good, orphan])).toBe(0);
  });

  it("TN-07: control, con movimiento y cargo de la misma escuela sí concilia", async () => {
    const tx = await mkTx(tenantA);
    const charge = await mkCharge(studentA, tenantA);
    const pid = await reconcile(tx, [charge]);
    expect(pid).not.toBeNull();
    expect((await txState(tx)).estado_conciliacion).toBe("conciliado");
    expect(await chargeState(charge)).toBe("pagado");
    expect(await paymentsOf([charge])).toBe(1);
  });
});

describe("conciliación automática (POST /api/caja/ejecutar-conciliacion)", () => {
  // Campus propio con un solo cargo pendiente: así no hay ambigüedad de monto y el puntaje es predecible
  // (monto exacto = 70; con la CLABE de la familia confirmada 2 veces = 90, que se aplica sola).
  let campus2 = 0;
  let student2 = 0;
  let family2 = 0;
  let charge2 = 0;
  let actorId = 0;
  const clabe = `${ts}`.padEnd(18, "0");

  beforeAll(async () => {
    campus2 = Number((await pool.query(
      `INSERT INTO campuses (tenant_id, nombre) VALUES ($1,$2) RETURNING id`, [tenantA, `Campus TN2 ${ts}`])).rows[0].id);
    student2 = Number((await pool.query(
      `INSERT INTO students (campus_id, tenant_id, nombre_completo, id_referencia, status)
       VALUES ($1,$2,'Alumno TN2',$3,'activo') RETURNING id`, [campus2, tenantA, `TN2-${ts}`])).rows[0].id);
    family2 = Number((await pool.query(
      `INSERT INTO families (tenant_id, campus_id, nombre, guardian_id_principal, status)
       VALUES ($1,$2,'Familia TN2',$3,'activo') RETURNING id`, [tenantA, campus2, guardianId])).rows[0].id);
    await pool.query(`INSERT INTO family_students (family_id, student_id) VALUES ($1,$2)`, [family2, student2]);
    charge2 = await mkCharge(student2, tenantA);
    await pool.query(
      `INSERT INTO family_payment_sources (tenant_id, family_id, clabe, nombre_inferido, confirmaciones, primera_vez_at, ultima_vez_at)
       VALUES ($1,$2,$3,'Tutor TN',2,NOW(),NOW())`, [tenantA, family2, clabe]);
    actorId = Number((await pool.query(
      `INSERT INTO users (tenant_id, campus_id, name, email, password_hash, role, is_active)
       VALUES ($1,$2,'Actor TN',$3,'x','administrador_campus',true) RETURNING id`,
      [tenantA, campus2, `actor-tn-${ts}@test.internal`])).rows[0].id);
  });

  afterAll(async () => {
    await pool.query(`DELETE FROM payment_applications WHERE charge_id=$1`, [charge2]).catch(() => {});
    await pool.query(`DELETE FROM bank_transactions WHERE campus_id=$1`, [campus2]).catch(() => {});
    await pool.query(`DELETE FROM payments WHERE charge_id=$1`, [charge2]).catch(() => {});
    await pool.query(`DELETE FROM charges WHERE id=$1`, [charge2]).catch(() => {});
    await pool.query(`DELETE FROM family_payment_sources WHERE family_id=$1`, [family2]).catch(() => {});
    await pool.query(`DELETE FROM family_students WHERE family_id=$1`, [family2]).catch(() => {});
    await pool.query(`DELETE FROM families WHERE id=$1`, [family2]).catch(() => {});
    await pool.query(`DELETE FROM students WHERE id=$1`, [student2]).catch(() => {});
    await pool.query(`DELETE FROM audit_log WHERE user_id=$1`, [actorId]).catch(() => {});
    await pool.query(`DELETE FROM users WHERE id=$1`, [actorId]).catch(() => {});
    await pool.query(`DELETE FROM campuses WHERE id=$1`, [campus2]).catch(() => {});
  });

  // Cada caso parte de un estado limpio: cargo pendiente, sin pagos ni movimientos del campus.
  beforeEach(async () => {
    await pool.query(`DELETE FROM payment_applications WHERE charge_id=$1`, [charge2]);
    await pool.query(`DELETE FROM bank_transactions WHERE campus_id=$1`, [campus2]);
    await pool.query(`DELETE FROM payments WHERE charge_id=$1`, [charge2]);
    await pool.query(`UPDATE charges SET estado='pendiente' WHERE id=$1`, [charge2]);
  });

  const insertTx2 = async (tenant: number | null, withClabe: boolean) => Number((await pool.query(
    `INSERT INTO bank_transactions
       (campus_id, tenant_id, fecha, descripcion, monto_centavos, tipo, referencia, clabe_ordenante, estado_conciliacion)
     VALUES ($1,$2,CURRENT_DATE,'TN2 test',100000,'credito',$3,$4,'pendiente') RETURNING id`,
    [campus2, tenant, `tn2-${Math.random().toString(36).slice(2, 8)}`, withClabe ? clabe : null])).rows[0].id);

  const runAuto = async () => {
    const token = jwt.sign(
      { id: actorId, email: "tn@test.mx", role: "administrador_campus", campus_id: campus2, tenant_id: tenantA, type: "user" },
      JWT_SECRET, { expiresIn: "10m" });
    const res = await fetch(`${BASE}/api/caja/ejecutar-conciliacion`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
    return { status: res.status, body: await res.json().catch(() => ({})) as any };
  };

  it("TN-08a: control, un movimiento de la escuela con la CLABE confirmada sí se concilia solo", async () => {
    const tx = await insertTx2(tenantA, true);
    const { status, body } = await runAuto();
    expect(status, JSON.stringify(body)).toBe(200);
    expect(body.conciliados).toBe(1);
    expect((await txState(tx)).estado_conciliacion).toBe("conciliado");
    expect(await chargeState(charge2)).toBe("pagado");
  });

  it("TN-08b: un movimiento sin escuela con puntaje de auto-aplicación no se concilia", async () => {
    const tx = await insertTx2(null, true);
    const { status, body } = await runAuto();
    expect(status, JSON.stringify(body)).toBe(200);
    expect(body.conciliados).toBe(0);
    expect((await txState(tx)).estado_conciliacion).toBe("pendiente");
    expect(await chargeState(charge2)).toBe("pendiente");
    expect(await paymentsOf([charge2])).toBe(0);
  });

  it("TN-08c: un movimiento sin escuela no aparece ni como sugerencia", async () => {
    const tx = await insertTx2(null, false);
    const { status, body } = await runAuto();
    expect(status, JSON.stringify(body)).toBe(200);
    expect((body.sugerencias ?? []).map((x: any) => x.tx_id)).not.toContain(tx);
    expect((await txState(tx)).estado_conciliacion).toBe("pendiente");
  });
});
