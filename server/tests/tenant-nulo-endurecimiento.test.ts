/**
 * Endurecimiento por escuela (tenant): filas de otra escuela y sesiones sin escuela.
 *
 * Contexto: hasta la migración 0015, students, guardians, charges, payments, bank_transactions y scholarships admitían
 * tenant_id nulo. Desde 0015 la base lo rechaza (NOT NULL, código 23502), de modo que el caso "fila sin escuela" ya no
 * puede existir; lo que sigue siendo verificable en la aplicación es que una fila de OTRA escuela no se muestra ni se
 * concilia, y que una sesión sin escuela no escribe.
 *
 *  TN-01..03  GET /api/guardian/dashboard no devuelve alumnos, cargos ni pagos de otra escuela, y exige tenant en el token.
 *  TN-04      La base rechaza tenant_id nulo en las seis tablas (23502).
 *  TN-05..07  applyReconciliation() no concilia un movimiento o un cargo de otra escuela, y es atómica.
 *  TN-08      La conciliación automática no toma movimientos de otra escuela.
 *  TN-09      Una sesión sin escuela recibe 403 en transferencia-manual, importar e importar-pdf.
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
let studentOtra = 0;
let conceptId = 0;
let familyId = 0;
let chargeVisible = 0;
let chargeOtraEscuela = 0;
let paymentVisible = 0;
let paymentOtraEscuela = 0;

const guardianToken = (over: Record<string, unknown> = {}) =>
  jwt.sign({ id: guardianId, tenant_id: tenantA, campus_id: campusId, type: "guardian", ...over }, JWT_SECRET, { expiresIn: "1h" });

async function mkCharge(student: number, tenant: number): Promise<number> {
  const r = await pool.query(
    `INSERT INTO charges
       (student_id, tenant_id, concept_id, ciclo_escolar, fecha_emision, fecha_vencimiento,
        monto_base_centavos, beca_aplicada, recargo_aplicado_centavos, estado)
     VALUES ($1,$2,$3,'2025-2026','2025-01-01','2026-12-31',100000,'0.00',0,'pendiente') RETURNING id`,
    [student, tenant, conceptId],
  );
  return Number(r.rows[0].id);
}

async function mkTx(tenant: number): Promise<number> {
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
     VALUES ($1,$2,'Alumno TN Visible',$3,'activo'), ($1,$5,'Alumno TN OtraEscuela',$4,'activo') RETURNING id`,
    [campusId, tenantA, `TN-A-${ts}`, `TN-O-${ts}`, tenantB]);
  studentA = Number(stu.rows[0].id); studentOtra = Number(stu.rows[1].id);

  familyId = Number((await pool.query(
    `INSERT INTO families (tenant_id, campus_id, nombre, guardian_id_principal, status)
     VALUES ($1,$2,'Familia TN',$3,'activo') RETURNING id`, [tenantA, campusId, guardianId])).rows[0].id);
  await pool.query(`INSERT INTO family_students (family_id, student_id) VALUES ($1,$2)`, [familyId, studentA]);
  await pool.query(
    `INSERT INTO student_guardian (student_id, guardian_id, es_responsable_pago, porcentaje_responsabilidad)
     VALUES ($1,$3,true,'100.00'),($2,$3,true,'100.00')`, [studentA, studentOtra, guardianId]);

  conceptId = Number((await pool.query(
    `INSERT INTO concepts (campus_id, tenant_id, nombre, tipo, periodicidad, monto_centavos)
     VALUES ($1,$2,'Colegiatura TN','colegiatura','mensual',100000) RETURNING id`, [campusId, tenantA])).rows[0].id);

  chargeVisible = await mkCharge(studentA, tenantA);
  chargeOtraEscuela = await mkCharge(studentA, tenantB);
  const pay = (charge: number, tenant: number) => pool.query(
    `INSERT INTO payments (tenant_id, charge_id, guardian_id, metodo, monto_centavos, estado, fecha_pago)
     VALUES ($1,$2,$3,'efectivo',1000,'exitoso',NOW()) RETURNING id`, [tenant, charge, guardianId]);
  paymentVisible = Number((await pay(chargeVisible, tenantA)).rows[0].id);
  paymentOtraEscuela = Number((await pay(chargeOtraEscuela, tenantB)).rows[0].id);
});

afterAll(async () => {
  const studentIds = [studentA, studentOtra].filter(Boolean);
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

describe("GET /api/guardian/dashboard con filas de otra escuela", () => {
  const getDashboard = async (token: string) => {
    const res = await fetch(`${BASE}/api/guardian/dashboard`, { headers: { Authorization: `Bearer ${token}` } });
    return { status: res.status, body: await res.json().catch(() => ({})) as any };
  };

  it("TN-01: no devuelve alumnos de otra escuela", async () => {
    const { status, body } = await getDashboard(guardianToken());
    expect(status, JSON.stringify(body)).toBe(200);
    const ids = body.students.map((s: any) => s.id);
    expect(ids).toContain(studentA);
    expect(ids).not.toContain(studentOtra);
  });

  it("TN-02: no devuelve cargos ni pagos de otra escuela", async () => {
    const { body } = await getDashboard(guardianToken());
    const charges = body.pendingCharges.map((c: any) => c.id);
    expect(charges).toContain(chargeVisible);
    expect(charges).not.toContain(chargeOtraEscuela);
    const payments = body.paymentHistory.map((p: any) => p.id);
    expect(payments).toContain(paymentVisible);
    expect(payments).not.toContain(paymentOtraEscuela);
  });

  it("TN-03: un token de tutor sin tenant no ve nada (antes se devolvía todo sin filtrar)", async () => {
    const { status, body } = await getDashboard(guardianToken({ tenant_id: undefined }));
    expect(status).toBe(403);
    expect(JSON.stringify(body)).not.toContain("TN OtraEscuela");
    expect(body.students).toBeUndefined();
  });
});

describe("tenant_id es NOT NULL en las seis tablas (migración 0015)", () => {
  const columnas = ["students", "guardians", "charges", "payments", "bank_transactions", "scholarships"];

  it("TN-04a: information_schema marca tenant_id como no nulable", async () => {
    const r = await pool.query(
      `SELECT table_name, is_nullable FROM information_schema.columns
        WHERE table_schema = 'public' AND column_name = 'tenant_id' AND table_name = ANY($1::text[])`, [columnas]);
    expect(r.rows.map((x: any) => x.table_name).sort()).toEqual([...columnas].sort());
    for (const row of r.rows) expect(row.is_nullable, row.table_name).toBe("NO");
  });

  it("TN-04b: insertar con tenant_id nulo falla con 23502", async () => {
    const intentos: Record<string, { sql: string; params: unknown[] }> = {
      students: { sql: `INSERT INTO students (campus_id, tenant_id, nombre_completo, id_referencia) VALUES ($1,NULL,'TN nulo',$2)`, params: [campusId, `TN-X-${ts}`] },
      guardians: { sql: `INSERT INTO guardians (tenant_id, nombre_completo, email) VALUES (NULL,'TN nulo',$1)`, params: [`tn-nulo-${ts}@test.mx`] },
      charges: { sql: `INSERT INTO charges (student_id, tenant_id, concept_id, ciclo_escolar, fecha_emision, fecha_vencimiento, monto_base_centavos, estado)
                        VALUES ($1,NULL,$2,'2025-2026','2025-01-01','2026-12-31',100,'pendiente')`, params: [studentA, conceptId] },
      payments: { sql: `INSERT INTO payments (tenant_id, charge_id, guardian_id, metodo, monto_centavos, estado, fecha_pago)
                        VALUES (NULL,$1,$2,'efectivo',100,'exitoso',NOW())`, params: [chargeVisible, guardianId] },
      bank_transactions: { sql: `INSERT INTO bank_transactions (campus_id, tenant_id, fecha, descripcion, monto_centavos, tipo, estado_conciliacion)
                        VALUES ($1,NULL,CURRENT_DATE,'TN nulo',100,'credito','pendiente')`, params: [campusId] },
      scholarships: { sql: `INSERT INTO scholarships (student_id, tenant_id, porcentaje, vigencia_inicio, vigencia_fin) VALUES ($1,NULL,10,'2025-01-01','2026-12-31')`, params: [studentA] },
    };
    expect(Object.keys(intentos).sort()).toEqual([...columnas].sort());
    for (const [tabla, { sql, params }] of Object.entries(intentos)) {
      // Cada intento corre en su propia transacción para no dejar nada ni ensuciar la conexión.
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const err = await client.query(sql, params as any[]).then(() => null, (e: any) => e);
        expect(err, `${tabla}: debía rechazar tenant_id nulo`).not.toBeNull();
        expect(err.code, `${tabla}: ${err?.message}`).toBe("23502");
        expect(err.column, tabla).toBe("tenant_id");
      } finally {
        await client.query("ROLLBACK").catch(() => {});
        client.release();
      }
    }
  });
});

describe("applyReconciliation() con movimientos o cargos de otra escuela", () => {

  it("TN-05: un movimiento de otra escuela no se concilia con cargos de esta", async () => {
    const tx = await mkTx(tenantB);
    const charge = await mkCharge(studentA, tenantA);
    expect(await reconcile(tx, [charge])).toBeNull();
    expect((await txState(tx)).estado_conciliacion).toBe("pendiente");
    expect(await chargeState(charge)).toBe("pendiente");
    expect(await paymentsOf([charge])).toBe(0);
  });

  it("TN-06: un cargo de otra escuela no se paga y no deja pagado a ningún otro (todo o nada)", async () => {
    const tx = await mkTx(tenantA);
    const good = await mkCharge(studentA, tenantA);
    const orphan = await mkCharge(studentA, tenantB);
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

  const insertTx2 = async (tenant: number, withClabe: boolean) => Number((await pool.query(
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

  it("TN-08b: un movimiento de otra escuela con puntaje de auto-aplicación no se concilia", async () => {
    const tx = await insertTx2(tenantB, true);
    const { status, body } = await runAuto();
    expect(status, JSON.stringify(body)).toBe(200);
    expect(body.conciliados).toBe(0);
    expect((await txState(tx)).estado_conciliacion).toBe("pendiente");
    expect(await chargeState(charge2)).toBe("pendiente");
    expect(await paymentsOf([charge2])).toBe(0);
  });

  it("TN-08c: un movimiento de otra escuela no aparece ni como sugerencia", async () => {
    const tx = await insertTx2(tenantB, false);
    const { status, body } = await runAuto();
    expect(status, JSON.stringify(body)).toBe(200);
    expect((body.sugerencias ?? []).map((x: any) => x.tx_id)).not.toContain(tx);
    expect((await txState(tx)).estado_conciliacion).toBe("pendiente");
  });
});

describe("sesión sin escuela en la conciliación bancaria", () => {
  let actorId = 0;
  const sinEscuela = () => jwt.sign(
    { id: actorId, email: "tn9@test.mx", role: "administrador_campus", campus_id: campusId, type: "user" },
    JWT_SECRET, { expiresIn: "10m" });
  const MENSAJE = "Se requiere una escuela (tenant) en la sesión";
  const antes = async () => Number((await pool.query(`SELECT count(*) AS n FROM bank_transactions WHERE campus_id=$1`, [campusId])).rows[0].n);

  beforeAll(async () => {
    actorId = Number((await pool.query(
      `INSERT INTO users (tenant_id, campus_id, name, email, password_hash, role, is_active)
       VALUES ($1,$2,'Actor TN9',$3,'x','administrador_campus',true) RETURNING id`,
      [tenantA, campusId, `actor-tn9-${ts}@test.internal`])).rows[0].id);
  });
  afterAll(async () => {
    await pool.query(`DELETE FROM audit_log WHERE user_id=$1`, [actorId]).catch(() => {});
    await pool.query(`DELETE FROM users WHERE id=$1`, [actorId]).catch(() => {});
  });

  it("TN-09a: POST /api/caja/transferencia-manual responde 403 y no registra nada", async () => {
    const n0 = await antes();
    const res = await fetch(`${BASE}/api/caja/transferencia-manual`, {
      method: "POST", headers: { Authorization: `Bearer ${sinEscuela()}`, "Content-Type": "application/json" },
      body: JSON.stringify({ monto: 100, fecha: "2025-01-01", descripcion: "TN9 test", tipo: "credito" }),
    });
    const body = await res.json().catch(() => ({})) as any;
    expect(res.status, JSON.stringify(body)).toBe(403);
    expect(body.message).toBe(MENSAJE);
    expect(await antes()).toBe(n0);
  });

  it("TN-09b: POST /api/conciliacion/importar responde 403 y no registra nada", async () => {
    const n0 = await antes();
    const res = await fetch(`${BASE}/api/conciliacion/importar`, {
      method: "POST", headers: { Authorization: `Bearer ${sinEscuela()}`, "Content-Type": "application/json" },
      body: JSON.stringify({ transacciones: [{ fecha: "2025-01-01", descripcion: "TN9 test", monto: 100, tipo: "credito", referencia: `tn9-${ts}` }] }),
    });
    const body = await res.json().catch(() => ({})) as any;
    expect(res.status, JSON.stringify(body)).toBe(403);
    expect(body.message).toBe(MENSAJE);
    expect(await antes()).toBe(n0);
  });

  it("TN-09c: POST /api/conciliacion/importar-pdf responde 403 y no registra nada", async () => {
    const n0 = await antes();
    // El preflight interpreta el archivo ANTES de autenticar, así que se manda un XML Santander mínimo y válido (ficticio).
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4"><cfdi:Addenda>
<Santander:addendaECB xmlns:Santander="http://www.santander.com.mx/schemas/xsd/addendaECB">
<Santander:EstadoDeCuentaBancario version="1.0" numeroCuenta="99887700001" nombreCliente="COLEGIO PRUEBA" periodo="2026-08-31">
<Santander:Movimientos><Santander:MovimientoECB IdMovto="TN9-${ts}" fecha="2026-08-14" descripcion="ABONO TRANSFERENCIA SPEI PRUEBA" importe="100.00" monMov="MXN" /></Santander:Movimientos>
</Santander:EstadoDeCuentaBancario></Santander:addendaECB></cfdi:Addenda></cfdi:Comprobante>`;
    const form = new FormData();
    form.append("pdf", new Blob([xml], { type: "application/xml" }), "estado.xml");
    const res = await fetch(`${BASE}/api/conciliacion/importar-pdf?banco=Santander`, {
      method: "POST", headers: { Authorization: `Bearer ${sinEscuela()}` }, body: form,
    });
    const body = await res.json().catch(() => ({})) as any;
    expect(res.status, JSON.stringify(body)).toBe(403);
    expect(body.message).toBe(MENSAJE);
    expect(await antes()).toBe(n0);
  });
});
