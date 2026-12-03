/**
 * server/tests/firebase-bridge-dual-identity.test.ts
 * Capa: Vitest contra PostgreSQL real desechable (marcador edupay:test).
 *
 * Personal que el Dashboard también lista como padre (migración 0013: una identidad puede apuntar a usuario y a tutor):
 *   DI-01  el simulacro lo avisa y no escribe;
 *   DI-02  aplicar crea el tutor y completa la identidad existente (usuario + tutor en la misma fila), sin error;
 *   DI-03  el vínculo con el alumno queda y repetir la sincronización no cambia nada;
 *   DI-04  la restricción sigue exigiendo al menos un destino.
 * Usa una escuela propia que se borra al terminar.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "../db";
import { runFirebaseSync } from "../lib/firebase-bridge-sync";
import type { BridgePayload } from "../lib/firebase-bridge-plan";

const STAMP = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
const SCHOOL = `ESC_DI_${STAMP}`;
const TUTOR_UID = `admin-padre-${STAMP}`;
const ALUMNO_UID = `alu-${STAMP}`;
let tenantId = 0, campusId = 0, userId = 0;

const payload = (): BridgePayload => ({
  generadoEn: new Date().toISOString(), escuelas: [SCHOOL],
  alumnos: [{ uid: ALUMNO_UID, estado: "activo", idEscuela: SCHOOL, nivel: "primaria", grado: "4to.", grupo: "A", turno: "Matutino",
    nombre: "Alumno", primerApellido: "Prueba", segundoApellido: "Doble" }],
  tutores: [{ uid: TUTOR_UID, estado: "activo", rol: "Padre de familia", idEscuela: SCHOOL, nombre: "Admin", primerApellido: "Padre", segundoApellido: null,
    email: `admin.padre.${STAMP}@example.invalid`, telefono: "4421234567", telefonoCasa: null }],
  vinculos: [{ tutorUid: TUTOR_UID, alumnoUid: ALUMNO_UID, declaradoPorTutor: true, declaradoPorAlumno: false }],
  personal: [],
} as unknown as BridgePayload);

const identity = async () => (await pool.query(
  `SELECT user_id, guardian_id FROM external_identities WHERE provider = 'firebase' AND subject = $1 AND tenant_id = $2`, [TUTOR_UID, tenantId])).rows;

beforeAll(async () => {
  tenantId = Number((await pool.query(
    `INSERT INTO tenants (nombre_legal, rfc, firebase_id_escuela) VALUES ($1, 'XAXX010101000', $2) RETURNING id`, [`Escuela DI ${STAMP}`, SCHOOL])).rows[0].id);
  campusId = Number((await pool.query(`INSERT INTO campuses (nombre, tenant_id) VALUES ($1, $2) RETURNING id`, [`Campus DI ${STAMP}`, tenantId])).rows[0].id);
  await pool.query(`INSERT INTO firebase_campus_map (tenant_id, nivel, campus_id) VALUES ($1, 'primaria', $2)`, [tenantId, campusId]);
  userId = Number((await pool.query(
    `INSERT INTO users (email, password_hash, name, role, tenant_id, is_active, is_super_admin)
     VALUES ($1, 'hash-no-usable', 'Admin Padre', 'administrador_general', $2, true, false) RETURNING id`, [`admin.padre.${STAMP}@example.invalid`, tenantId])).rows[0].id);
  // La identidad ya existe ligada solo al usuario, como la deja el SSO.
  await pool.query(`INSERT INTO external_identities (provider, subject, tenant_id, user_id) VALUES ('firebase', $1, $2, $3)`, [TUTOR_UID, tenantId, userId]);
  await pool.query(
    `INSERT INTO firebase_staff_candidates (tenant_id, firebase_uid, nombre_completo, email, rol_dashboard, registro_sep, estado, synced_at)
     VALUES ($1, $2, 'Admin Padre', $3, 'Administrativo', '[]'::jsonb, 'activo', now())`, [tenantId, TUTOR_UID, `admin.padre.${STAMP}@example.invalid`]);
});

afterAll(async () => {
  if (!tenantId) return;
  await pool.query(`DELETE FROM student_guardian WHERE student_id IN (SELECT id FROM students WHERE tenant_id = $1)`, [tenantId]);
  await pool.query(`DELETE FROM family_students WHERE student_id IN (SELECT id FROM students WHERE tenant_id = $1)`, [tenantId]);
  await pool.query(`DELETE FROM firebase_students WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM students WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM families WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM external_identities WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM guardians WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM firebase_campus_map WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM campuses WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM tenants WHERE id = $1`, [tenantId]);
});

describe("Personal que también es padre (identidad con usuario y tutor, PostgreSQL real)", () => {
  it("DI-01: el simulacro lo avisa y no escribe", async () => {
    const dry = await runFirebaseSync({ db: pool, tenantId, payload: payload(), apply: false });
    expect(dry.applied).toBe(false);
    expect(dry.report.guardiansToCreate).toBe(1);
    expect(dry.report.warnings.tutorEsUsuarioDelSistema).toBe(1);
    expect(await identity()).toEqual([{ user_id: userId, guardian_id: null }]);
  });

  it("DI-02: aplicar crea el tutor y completa la misma fila de identidad", async () => {
    const applied = await runFirebaseSync({ db: pool, tenantId, payload: payload(), apply: true });
    expect(applied.applied).toBe(true);
    const rows = await identity();
    expect(rows).toHaveLength(1);
    expect(rows[0].user_id).toBe(userId);
    expect(rows[0].guardian_id).not.toBeNull();
    const g = (await pool.query(`SELECT tenant_id, nombre_completo FROM guardians WHERE id = $1`, [rows[0].guardian_id])).rows[0];
    expect(Number(g.tenant_id)).toBe(tenantId);
  });

  it("DI-03: el vínculo con el alumno queda y repetir no cambia nada", async () => {
    const link = (await pool.query(
      `SELECT count(*)::int AS n FROM student_guardian sg JOIN firebase_students fs ON fs.student_id = sg.student_id
        WHERE fs.tenant_id = $1 AND fs.firebase_uid = $2 AND sg.guardian_id = (SELECT guardian_id FROM external_identities WHERE provider = 'firebase' AND subject = $3 AND tenant_id = $1)`,
      [tenantId, ALUMNO_UID, TUTOR_UID])).rows[0].n;
    expect(link).toBe(1);
    const again = await runFirebaseSync({ db: pool, tenantId, payload: payload(), apply: true });
    expect(again.report.guardiansToCreate).toBe(0);
    expect(again.report.linksToCreate).toBe(0);
    expect(await identity()).toHaveLength(1);
  });

  it("DI-04: una identidad sin usuario ni tutor sigue prohibida", async () => {
    await expect(pool.query(
      `INSERT INTO external_identities (provider, subject, tenant_id) VALUES ('firebase', $1, $2)`, [`vacia-${STAMP}`, tenantId],
    )).rejects.toThrow(/at_least_one_target/);
  });
});
