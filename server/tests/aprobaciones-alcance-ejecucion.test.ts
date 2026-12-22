/**
 * TESTS — La ejecución de un cambio aprobado respeta la escuela de la solicitud (auditoría de consultas SQL, dic-2026)
 *
 * La solicitud valida al crearse que la entidad es de la escuela del solicitante, pero al ejecutar el cambio las
 * consultas filtraban solo por id. Si una solicitud quedara con un entity_id de otra escuela (fila alterada,
 * dato legado), el aprobador modificaría o borraría datos ajenos. Estas pruebas insertan esa solicitud a mano.
 *
 * AAE-01: aprobar modify_charge_amount / modify_payment_due_date / delete_charge sobre un cargo de otra escuela no
 *         cambia ni borra el cargo; la solicitud sigue pendiente (el cambio no se aplicó).
 * AAE-02: aprobar modify_price / delete_concept / modify_concept sobre un concepto de otra escuela no lo toca.
 * AAE-03: aprobar modify_scholarship sobre una beca de otra escuela no la toca.
 * AAE-04: el cambio sobre una entidad de la propia escuela sí se aplica (no se rompe el flujo legítimo).
 *
 * Requiere el servidor en localhost:5000 y una base desechable marcada edupay:test. Datos ficticios únicamente.
 */
import { SCHOOL_TODAY_SQL } from "../../shared/school-date";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { pool } from "../db";
import jwt from "../test-support/session-jwt";
import { JWT_SECRET } from "../routes/shared";

const BASE = "http://localhost:5000";
const ts = Date.now();
const HASH = "$2b$10$fakehashfortestonly000000000000000";

let t1: number, t2: number, campus1: number, campus2: number;
let requester: number, approver: number, approverToken: string;
let alumno1: number, alumno2: number, concepto1: number, concepto2: number;
const solicitudes: number[] = [];

async function mkUser(tenant: number, campus: number, role: string, tag: string) {
  return (await pool.query(
    `INSERT INTO users (tenant_id, campus_id, name, email, password_hash, role) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
    [tenant, campus, `AAE ${tag}`, `aae-${tag}-${ts}@test.com`, HASH, role])).rows[0].id as number;
}
async function mkCargo(tenant: number, alumno: number, concepto: number) {
  return (await pool.query(
    `INSERT INTO charges (tenant_id, student_id, concept_id, fecha_emision, fecha_vencimiento, monto_base_centavos, estado)
     VALUES ($1,$2,$3,${SCHOOL_TODAY_SQL},${SCHOOL_TODAY_SQL} + 30,100000,'pendiente') RETURNING id`,
    [tenant, alumno, concepto])).rows[0].id as number;
}
async function mkBeca(tenant: number, alumno: number) {
  return (await pool.query(
    `INSERT INTO scholarships (tenant_id, student_id, porcentaje, vigencia_inicio, vigencia_fin)
     VALUES ($1,$2,10,CURRENT_DATE,CURRENT_DATE + 30) RETURNING id`, [tenant, alumno])).rows[0].id as number;
}
async function solicitud(action: string, entityType: string, entityId: number, data: object) {
  const id = (await pool.query(
    `INSERT INTO pending_approvals (tenant_id, campus_id, action_type, action_description, requested_by, status, reason, requested_data, entity_type, entity_id)
     VALUES ($1,$2,$3,$4,$5,'pending','AAE',$6::jsonb,$7,$8) RETURNING id`,
    [t1, campus1, action, `AAE ${action}`, requester, JSON.stringify(data), entityType, entityId])).rows[0].id as number;
  solicitudes.push(id);
  return id;
}
async function aprobar(id: number) {
  const r = await fetch(`${BASE}/api/approvals/decision`, {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${approverToken}` },
    body: JSON.stringify({ approval_id: id, decision: "approved" }) });
  return { status: r.status, body: await r.json().catch(() => ({})) as any };
}
const estadoSolicitud = async (id: number) => (await pool.query(`SELECT status FROM pending_approvals WHERE id = $1`, [id])).rows[0].status as string;
const cargo = async (id: number) => (await pool.query(`SELECT monto_base_centavos, fecha_vencimiento FROM charges WHERE id = $1`, [id])).rows[0];
const concepto = async (id: number) => (await pool.query(`SELECT nombre, tipo, monto_centavos FROM concepts WHERE id = $1`, [id])).rows[0];

beforeAll(async () => {
  t1 = (await pool.query(`INSERT INTO tenants (nombre_legal, rfc) VALUES ($1,$2) RETURNING id`, [`AAE T1 ${ts}`, `AE1${ts}`.slice(0, 13)])).rows[0].id;
  t2 = (await pool.query(`INSERT INTO tenants (nombre_legal, rfc) VALUES ($1,$2) RETURNING id`, [`AAE T2 ${ts}`, `AE2${ts}`.slice(0, 13)])).rows[0].id;
  campus1 = (await pool.query(`INSERT INTO campuses (nombre, tenant_id) VALUES ('AAE 1', $1) RETURNING id`, [t1])).rows[0].id;
  campus2 = (await pool.query(`INSERT INTO campuses (nombre, tenant_id) VALUES ('AAE 2', $1) RETURNING id`, [t2])).rows[0].id;
  requester = await mkUser(t1, campus1, "auxiliar_contable", "req");
  approver = await mkUser(t1, campus1, "administrador_general", "apr");
  approverToken = jwt.sign({ id: approver, email: `aae-apr-${ts}@test.com`, role: "administrador_general", campus_id: campus1, tenant_id: t1, password_version: 0 },
    JWT_SECRET, { expiresIn: "1h" });
  const mkAlumno = async (tenant: number, campus: number, tag: string) => (await pool.query(
    `INSERT INTO students (tenant_id, campus_id, nombres, apellido_paterno, nombre_completo, grado, grupo, id_referencia)
     VALUES ($1,$2,'AAE','Alumno',$3,'1','A',$4) RETURNING id`, [tenant, campus, `AAE Alumno ${tag} ${ts}`, `AAE-${tag}-${ts}`])).rows[0].id as number;
  const mkConcepto = async (tenant: number, campus: number) => (await pool.query(
    `INSERT INTO concepts (tenant_id, campus_id, nombre, tipo, periodicidad, monto_centavos)
     VALUES ($1,$2,'Colegiatura AAE','colegiatura','mensual',100000) RETURNING id`, [tenant, campus])).rows[0].id as number;
  alumno1 = await mkAlumno(t1, campus1, "1"); alumno2 = await mkAlumno(t2, campus2, "2");
  concepto1 = await mkConcepto(t1, campus1); concepto2 = await mkConcepto(t2, campus2);
});
afterAll(async () => {
  if (solicitudes.length) {
    await pool.query(`DELETE FROM approval_workflow_logs WHERE approval_id = ANY($1::int[])`, [solicitudes]);
    await pool.query(`DELETE FROM approval_notifications WHERE approval_id = ANY($1::int[])`, [solicitudes]);
    await pool.query(`DELETE FROM pending_approvals WHERE id = ANY($1::int[])`, [solicitudes]);
  }
  for (const t of [t1, t2]) {
    await pool.query(`DELETE FROM charges WHERE tenant_id = $1`, [t]);
    await pool.query(`DELETE FROM scholarships WHERE tenant_id = $1`, [t]);
    await pool.query(`DELETE FROM concepts WHERE tenant_id = $1`, [t]);
    await pool.query(`DELETE FROM students WHERE tenant_id = $1`, [t]);
    await pool.query(`DELETE FROM users WHERE tenant_id = $1`, [t]);
    await pool.query(`DELETE FROM campuses WHERE tenant_id = $1`, [t]);
    await pool.query(`DELETE FROM tenants WHERE id = $1`, [t]);
  }
});

describe("Aprobaciones: la ejecución no sale de la escuela de la solicitud", () => {
  it("AAE-01: cargo de otra escuela no se modifica ni se borra", async () => {
    const ajeno = await mkCargo(t2, alumno2, concepto2);
    const antes = await cargo(ajeno);
    for (const [accion, datos] of [
      ["modify_charge_amount", { amount: 1 }],
      ["modify_payment_due_date", { due_date: "2099-01-01" }],
      ["delete_charge", {}],
    ] as const) {
      const id = await solicitud(accion, "charge", ajeno, datos);
      const r = await aprobar(id);
      expect(r.status, `${accion} debe fallar`).toBeGreaterThanOrEqual(400);
      expect(await estadoSolicitud(id), `${accion} queda pendiente`).toBe("pending");
    }
    expect(await cargo(ajeno)).toEqual(antes);
  });

  it("AAE-02: concepto de otra escuela no se modifica ni se borra", async () => {
    const antes = await concepto(concepto2);
    for (const [accion, datos] of [
      ["modify_price", { amount: 1 }],
      ["modify_concept", { nombre: "Alterado", tipo: "otro" }],
      ["delete_concept", {}],
    ] as const) {
      const id = await solicitud(accion, "concept", concepto2, datos);
      const r = await aprobar(id);
      expect(r.status, `${accion} debe fallar`).toBeGreaterThanOrEqual(400);
      expect(await estadoSolicitud(id)).toBe("pending");
    }
    expect(await concepto(concepto2)).toEqual(antes);
  });

  it("AAE-03: beca de otra escuela no se modifica", async () => {
    const beca = await mkBeca(t2, alumno2);
    const id = await solicitud("modify_scholarship", "scholarship", beca, { percentage: 99 });
    const r = await aprobar(id);
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(await estadoSolicitud(id)).toBe("pending");
    expect(Number((await pool.query(`SELECT porcentaje FROM scholarships WHERE id = $1`, [beca])).rows[0].porcentaje)).toBe(10);
  });

  it("AAE-04: el cambio sobre una entidad propia sí se aplica", async () => {
    const propio = await mkCargo(t1, alumno1, concepto1);
    const id = await solicitud("modify_charge_amount", "charge", propio, { amount: 77700 });
    const r = await aprobar(id);
    expect(r.status).toBe(200);
    expect(Number((await cargo(propio)).monto_base_centavos)).toBe(77700);
    const becaPropia = await mkBeca(t1, alumno1);
    const id2 = await solicitud("modify_scholarship", "scholarship", becaPropia, { percentage: 25 });
    expect((await aprobar(id2)).status).toBe(200);
    expect(Number((await pool.query(`SELECT porcentaje FROM scholarships WHERE id = $1`, [becaPropia])).rows[0].porcentaje)).toBe(25);
  });
});
