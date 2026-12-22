/**
 * TESTS — spei-intent solo cobra cargos del campus del tutor (auditoría de consultas SQL, dic-2026)
 *
 * El pago con tarjeta (/api/guardian/pagar) ya exige que el cargo sea de un alumno del campus del tutor, porque la
 * cuenta Stripe Connect que cobra es la de ese campus. spei-intent resolvía la cuenta del campus del tutor pero no
 * comparaba el campus del cargo: un cargo de un hermano inscrito en otro campus de la misma escuela se habría cobrado
 * a la cuenta del campus equivocado.
 *
 * SC-01: con Stripe habilitado en el campus del tutor, un cargo de un alumno de otro campus responde 404 (igual que
 *        /api/guardian/pagar) y no se llega a Stripe.
 *
 * Requiere el servidor en localhost:5000 y una base desechable marcada edupay:test. Datos ficticios únicamente.
 */
import { SCHOOL_TODAY_SQL } from "../../shared/school-date";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import crypto from "crypto";
import { pool } from "../db";

const BASE = "http://localhost:5000";
const ts = Date.now();
const rawToken = `sc-campus-${ts}`;

let tenantId: number, campusA: number, campusB: number, guardianId: number;
let alumnoA: number, alumnoB: number, conceptoB: number, cargoB: number, familyId: number;
let sessionToken = "";

beforeAll(async () => {
  tenantId = (await pool.query(`INSERT INTO tenants (nombre_legal, rfc) VALUES ($1,$2) RETURNING id`, [`SC T ${ts}`, `SC${ts}`.slice(0, 13)])).rows[0].id;
  campusA = (await pool.query(`INSERT INTO campuses (nombre, tenant_id) VALUES ($1,$2) RETURNING id`, [`SC A ${ts}`, tenantId])).rows[0].id;
  campusB = (await pool.query(`INSERT INTO campuses (nombre, tenant_id) VALUES ($1,$2) RETURNING id`, [`SC B ${ts}`, tenantId])).rows[0].id;
  await pool.query(
    `INSERT INTO campus_payment_config (campus_id, tenant_id, stripe_account_id, charges_enabled) VALUES ($1,$2,'acct_ficticia_sc',true)`,
    [campusA, tenantId]);
  guardianId = (await pool.query(
    `INSERT INTO guardians (tipo_guardian, nombres, apellido_paterno, email, correo_institucional_familiar, nombre_completo, tenant_id, campus_id)
     VALUES ('padre','Tutor','Ficticio',$1,$1,'Tutor Ficticio',$2,$3) RETURNING id`,
    [`sc-${ts}@test.mx`, tenantId, campusA])).rows[0].id;
  const mkAlumno = async (campus: number, tag: string) => (await pool.query(
    `INSERT INTO students (tenant_id, campus_id, nombres, apellido_paterno, nombre_completo, status)
     VALUES ($1,$2,$3,'Ficticio',$4,'activo') RETURNING id`, [tenantId, campus, tag, `${tag} Ficticio`])).rows[0].id as number;
  alumnoA = await mkAlumno(campusA, "HermanoA");
  alumnoB = await mkAlumno(campusB, "HermanoB");
  familyId = (await pool.query(
    `INSERT INTO families (tenant_id, campus_id, nombre, guardian_id_principal, status) VALUES ($1,$2,$3,$4,'activo') RETURNING id`,
    [tenantId, campusA, `Familia SC ${ts}`, guardianId])).rows[0].id;
  for (const s of [alumnoA, alumnoB]) {
    await pool.query(`INSERT INTO family_students (family_id, student_id) VALUES ($1,$2)`, [familyId, s]);
    await pool.query(`INSERT INTO student_guardian (student_id, guardian_id, es_responsable_pago, porcentaje_responsabilidad) VALUES ($1,$2,true,'100.00')`, [s, guardianId]);
  }
  conceptoB = (await pool.query(
    `INSERT INTO concepts (tenant_id, campus_id, nombre, tipo, periodicidad, monto_centavos) VALUES ($1,$2,'Colegiatura SC','colegiatura','mensual',100000) RETURNING id`,
    [tenantId, campusB])).rows[0].id;
  cargoB = (await pool.query(
    `INSERT INTO charges (tenant_id, student_id, concept_id, fecha_emision, fecha_vencimiento, monto_base_centavos, estado)
     VALUES ($1,$2,$3,${SCHOOL_TODAY_SQL},${SCHOOL_TODAY_SQL} + 30,100000,'pendiente') RETURNING id`, [tenantId, alumnoB, conceptoB])).rows[0].id;
  await pool.query(
    `INSERT INTO magic_link_tokens (tenant_id, guardian_id, token, expires_at, uses, max_uses) VALUES ($1,$2,$3,NOW() + INTERVAL '1 day',0,5)`,
    [tenantId, guardianId, crypto.createHash("sha256").update(rawToken).digest("hex")]);
  sessionToken = ((await (await fetch(`${BASE}/api/auth/magic/${rawToken}`)).json()) as any).token ?? "";
});
afterAll(async () => {
  await pool.query(`DELETE FROM payments WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM charges WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM concepts WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM magic_link_tokens WHERE guardian_id = $1`, [guardianId]);
  await pool.query(`DELETE FROM student_guardian WHERE guardian_id = $1`, [guardianId]);
  await pool.query(`DELETE FROM family_students WHERE family_id = $1`, [familyId]);
  await pool.query(`DELETE FROM families WHERE id = $1`, [familyId]);
  await pool.query(`DELETE FROM guardians WHERE id = $1`, [guardianId]);
  await pool.query(`DELETE FROM students WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM campus_payment_config WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM campuses WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM tenants WHERE id = $1`, [tenantId]);
});

describe("spei-intent y el campus del cargo", () => {
  it("SC-01: un cargo de un alumno de otro campus responde 404 y no se cobra", async () => {
    expect(sessionToken, "la liga debe canjearse").not.toBe("");
    const r = await fetch(`${BASE}/api/guardian/spei-intent`, {
      method: "POST", headers: { Authorization: `Bearer ${sessionToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ charge_ids: [cargoB] }) });
    const body = await r.json().catch(() => ({})) as any;
    expect(r.status, JSON.stringify(body)).toBe(404);
    const pagos = await pool.query(`SELECT COUNT(*)::int AS n FROM payments WHERE tenant_id = $1`, [tenantId]);
    expect(pagos.rows[0].n).toBe(0);
  });
});
