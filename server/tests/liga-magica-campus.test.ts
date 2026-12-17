/**
 * TESTS — El token del tutor que entra por liga mágica lleva su campus (auditoría de consultas SQL, dic-2026)
 *
 * LM-01: canjear la liga devuelve un JWT con campus_id (el del tutor), igual que el login con contraseña y el SSO,
 *        y la respuesta incluye ese campus en el objeto guardian.
 * LM-02: renovar ese token (POST /api/auth/refresh) conserva el campus_id.
 * LM-03: con ese token, POST /api/guardian/spei-intent llega a la consulta del campus y responde 409 porque el plantel
 *        no tiene pagos por transferencia habilitados. Antes el campus llegaba como NaN a PostgreSQL y el tutor recibía
 *        un 422 con el texto del error de la base ("invalid input syntax for type integer").
 *
 * Requiere el servidor en localhost:5000 y una base desechable marcada edupay:test, como el resto de este directorio.
 * Datos ficticios únicamente.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import { pool } from "../db";

const BASE = "http://localhost:5000";
const ts = Date.now();
const rawToken = `lm-campus-${ts}`;

let tenantId: number, campusId: number, guardianId: number, studentId: number, familyId: number;
let sessionToken = "";
let canjeBody: any;

beforeAll(async () => {
  tenantId = (await pool.query(`INSERT INTO tenants (nombre_legal, rfc) VALUES ($1,$2) RETURNING id`, [`LM T ${ts}`, `LM${ts}`.slice(0, 13)])).rows[0].id;
  campusId = (await pool.query(`INSERT INTO campuses (nombre, tenant_id) VALUES ($1,$2) RETURNING id`, [`LM campus ${ts}`, tenantId])).rows[0].id;
  guardianId = (await pool.query(
    `INSERT INTO guardians (tipo_guardian, nombres, apellido_paterno, email, correo_institucional_familiar, nombre_completo, tenant_id, campus_id)
     VALUES ('padre','Tutor','Ficticio',$1,$1,'Tutor Ficticio',$2,$3) RETURNING id`,
    [`lm-${ts}@test.mx`, tenantId, campusId])).rows[0].id;
  studentId = (await pool.query(
    `INSERT INTO students (tenant_id, campus_id, nombres, apellido_paterno, nombre_completo, status)
     VALUES ($1,$2,'Alumno','Ficticio','Alumno Ficticio','activo') RETURNING id`, [tenantId, campusId])).rows[0].id;
  familyId = (await pool.query(
    `INSERT INTO families (tenant_id, campus_id, nombre, guardian_id_principal, status) VALUES ($1,$2,$3,$4,'activo') RETURNING id`,
    [tenantId, campusId, `Familia LM ${ts}`, guardianId])).rows[0].id;
  await pool.query(`INSERT INTO family_students (family_id, student_id) VALUES ($1,$2)`, [familyId, studentId]);
  await pool.query(
    `INSERT INTO student_guardian (student_id, guardian_id, es_responsable_pago, porcentaje_responsabilidad) VALUES ($1,$2,true,'100.00')`,
    [studentId, guardianId]);
  await pool.query(
    `INSERT INTO magic_link_tokens (tenant_id, guardian_id, token, expires_at, uses, max_uses)
     VALUES ($1,$2,$3,NOW() + INTERVAL '1 day',0,5)`,
    [tenantId, guardianId, crypto.createHash("sha256").update(rawToken).digest("hex")]);

  const r = await fetch(`${BASE}/api/auth/magic/${rawToken}`);
  canjeBody = await r.json();
  sessionToken = canjeBody.token ?? "";
});

afterAll(async () => {
  await pool.query(`DELETE FROM magic_link_tokens WHERE guardian_id = $1`, [guardianId]);
  await pool.query(`DELETE FROM student_guardian WHERE guardian_id = $1`, [guardianId]);
  await pool.query(`DELETE FROM family_students WHERE family_id = $1`, [familyId]);
  await pool.query(`DELETE FROM families WHERE id = $1`, [familyId]);
  await pool.query(`DELETE FROM guardians WHERE id = $1`, [guardianId]);
  await pool.query(`DELETE FROM students WHERE id = $1`, [studentId]);
  await pool.query(`DELETE FROM campuses WHERE id = $1`, [campusId]);
  await pool.query(`DELETE FROM tenants WHERE id = $1`, [tenantId]);
});

describe("Liga mágica: campus en la sesión del tutor", () => {
  it("LM-01: el token y la respuesta llevan el campus del tutor", () => {
    expect(sessionToken, "la liga debe canjearse").not.toBe("");
    const claims = jwt.decode(sessionToken) as any;
    expect(claims.type).toBe("guardian");
    expect(claims.tenant_id).toBe(tenantId);
    expect(claims.campus_id).toBe(campusId);
    expect(canjeBody.guardian.campus_id).toBe(campusId);
  });

  it("LM-02: renovar el token conserva el campus", async () => {
    const r = await fetch(`${BASE}/api/auth/refresh`, { method: "POST", headers: { Authorization: `Bearer ${sessionToken}` } });
    const body: any = await r.json();
    expect(r.status).toBe(200);
    expect((jwt.decode(body.token) as any).campus_id).toBe(campusId);
  });

  it("LM-03: spei-intent con ese token llega a la consulta del campus (409, no 500)", async () => {
    const r = await fetch(`${BASE}/api/guardian/spei-intent`, {
      method: "POST",
      headers: { Authorization: `Bearer ${sessionToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ charge_ids: [1] }),
    });
    expect(r.status, JSON.stringify(await r.json().catch(() => ({})))).toBe(409);
  });
});
