/**
 * server/tests/firebase-bridge-alcance-escuela.test.ts
 * Capa: Vitest contra PostgreSQL real desechable (marcador edupay:test).
 *
 * Auditoría de consultas SQL (dic-2026): las escrituras de la sincronización con el Dashboard filtraban solo por id.
 * Si una fila de enlace (firebase_students o external_identities) de una escuela apuntara a un alumno o usuario de
 * otra, la sincronización lo modificaría. Estas pruebas crean ese enlace cruzado a mano.
 *
 *   BA-01  un alumno de otra escuela, enlazado por error, no cambia de grado, campus ni estatus;
 *   BA-02  un usuario de otra escuela, enlazado por error, no se desactiva aunque el Dashboard declare la baja;
 *   BA-03  el alumno y el usuario de la propia escuela sí se actualizan (el flujo legítimo sigue funcionando).
 *
 * Usa dos escuelas propias que se borran al terminar. Datos ficticios únicamente.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "../db";
import { runFirebaseSync } from "../lib/firebase-bridge-sync";
import type { BridgePayload } from "../lib/firebase-bridge-plan";

const STAMP = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
const SCHOOL = `ESC_BA_${STAMP}`;
const HASH = "$2b$10$fakehashfortestonly000000000000000";
let t1 = 0, t2 = 0, campus1 = 0, campus2 = 0, alumnoAjeno = 0, alumnoPropio = 0, usuarioAjeno = 0, usuarioPropio = 0;

const alumno = (uid: string, over: Record<string, unknown> = {}) => ({
  uid, estado: "activo", idEscuela: SCHOOL, nivel: "primaria", grado: "6to.", grupo: "B", turno: "Vespertino",
  nombre: `Alumno ${uid}`, primerApellido: "Prueba", segundoApellido: "Alcance", ...over,
});
const personal = (uid: string, over: Record<string, unknown> = {}) => ({
  uid, estado: "baja", idEscuela: SCHOOL, nombre: `Personal ${uid}`, primerApellido: "Prueba", segundoApellido: "Alcance",
  email: `${uid}@example.invalid`, rol: "Docente", departamento: "Primaria", ...over,
});
const payload = (alumnos: unknown[], personalRows: unknown[]): BridgePayload => ({
  generadoEn: new Date().toISOString(), escuelas: [SCHOOL], alumnos, tutores: [], vinculos: [], personal: personalRows,
} as unknown as BridgePayload);
const filaAlumno = async (id: number) => (await pool.query(`SELECT grado, grupo, turno, campus_id, tenant_id FROM students WHERE id = $1`, [id])).rows[0];
const activo = async (id: number) => (await pool.query(`SELECT is_active FROM users WHERE id = $1`, [id])).rows[0].is_active as boolean;

beforeAll(async () => {
  t1 = Number((await pool.query(`INSERT INTO tenants (nombre_legal, rfc, firebase_id_escuela) VALUES ($1,'XAXX010101000',$2) RETURNING id`, [`Escuela BA1 ${STAMP}`, SCHOOL])).rows[0].id);
  t2 = Number((await pool.query(`INSERT INTO tenants (nombre_legal, rfc) VALUES ($1,'XAXX010101000') RETURNING id`, [`Escuela BA2 ${STAMP}`])).rows[0].id);
  campus1 = Number((await pool.query(`INSERT INTO campuses (nombre, tenant_id) VALUES ($1,$2) RETURNING id`, [`Campus BA1 ${STAMP}`, t1])).rows[0].id);
  campus2 = Number((await pool.query(`INSERT INTO campuses (nombre, tenant_id) VALUES ($1,$2) RETURNING id`, [`Campus BA2 ${STAMP}`, t2])).rows[0].id);
  await pool.query(`INSERT INTO firebase_campus_map (tenant_id, nivel, campus_id) VALUES ($1,'primaria',$2)`, [t1, campus1]);
  const mkAlumno = async (tenant: number, campus: number, tag: string) => Number((await pool.query(
    `INSERT INTO students (tenant_id, campus_id, nombres, apellido_paterno, nombre_completo, nivel_escolar, grado, grupo, turno, status)
     VALUES ($1,$2,$3,'Prueba',$4,'primaria','2do.','A','Matutino','activo') RETURNING id`, [tenant, campus, tag, `${tag} Prueba`])).rows[0].id);
  alumnoAjeno = await mkAlumno(t2, campus2, "Ajeno");
  alumnoPropio = await mkAlumno(t1, campus1, "Propio");
  // Enlace cruzado: la escuela 1 apunta, por error, a un alumno de la escuela 2.
  await pool.query(`INSERT INTO firebase_students (tenant_id, firebase_uid, student_id) VALUES ($1,$2,$3)`, [t1, `ajeno-${STAMP}`, alumnoAjeno]);
  await pool.query(`INSERT INTO firebase_students (tenant_id, firebase_uid, student_id) VALUES ($1,$2,$3)`, [t1, `propio-${STAMP}`, alumnoPropio]);
  const mkUsuario = async (tenant: number, campus: number, tag: string) => Number((await pool.query(
    `INSERT INTO users (tenant_id, campus_id, name, email, password_hash, role, is_active) VALUES ($1,$2,$3,$4,$5,'asistente',true) RETURNING id`,
    [tenant, campus, `BA ${tag}`, `ba-${tag}-${STAMP}@test.com`, HASH])).rows[0].id);
  usuarioAjeno = await mkUsuario(t2, campus2, "ajeno");
  usuarioPropio = await mkUsuario(t1, campus1, "propio");
  await pool.query(`INSERT INTO external_identities (provider, subject, tenant_id, user_id) VALUES ('firebase',$1,$2,$3)`, [`pers-ajeno-${STAMP}`, t1, usuarioAjeno]);
  await pool.query(`INSERT INTO external_identities (provider, subject, tenant_id, user_id) VALUES ('firebase',$1,$2,$3)`, [`pers-propio-${STAMP}`, t1, usuarioPropio]);
});
afterAll(async () => {
  for (const t of [t1, t2]) {
    if (!t) continue;
    await pool.query(`DELETE FROM audit_log WHERE tenant_id = $1`, [t]);
    await pool.query(`DELETE FROM external_identities WHERE tenant_id = $1`, [t]);
    await pool.query(`DELETE FROM firebase_staff_candidates WHERE tenant_id = $1`, [t]);
    await pool.query(`DELETE FROM firebase_students WHERE tenant_id = $1`, [t]);
    await pool.query(`DELETE FROM family_students WHERE student_id IN (SELECT id FROM students WHERE tenant_id = $1)`, [t]);
    await pool.query(`DELETE FROM students WHERE tenant_id = $1`, [t]);
    await pool.query(`DELETE FROM families WHERE tenant_id = $1`, [t]);
    await pool.query(`DELETE FROM users WHERE tenant_id = $1`, [t]);
    await pool.query(`DELETE FROM firebase_campus_map WHERE tenant_id = $1`, [t]);
    await pool.query(`DELETE FROM campuses WHERE tenant_id = $1`, [t]);
    await pool.query(`DELETE FROM tenants WHERE id = $1`, [t]);
  }
});

describe("Sincronización con el Dashboard: las escrituras no salen de la escuela", () => {
  it("BA-01 y BA-02: un alumno y un usuario de otra escuela, enlazados por error, no se tocan", async () => {
    const antes = await filaAlumno(alumnoAjeno);
    const res = await runFirebaseSync({
      db: pool, tenantId: t1, apply: true, allowMassChanges: true,
      payload: payload(
        [alumno(`ajeno-${STAMP}`), alumno(`propio-${STAMP}`)],
        [personal(`pers-ajeno-${STAMP}`), personal(`pers-propio-${STAMP}`)]),
    });
    expect(res.applied).toBe(true);
    expect(await filaAlumno(alumnoAjeno)).toEqual(antes);
    expect(await activo(usuarioAjeno)).toBe(true);
  });

  it("BA-03: el alumno y el usuario propios sí se actualizan", async () => {
    const propio = await filaAlumno(alumnoPropio);
    expect(propio).toMatchObject({ grado: "6to.", grupo: "B", turno: "Vespertino", campus_id: campus1 });
    expect(await activo(usuarioPropio)).toBe(false);
  });
});
