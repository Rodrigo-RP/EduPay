/**
 * server/tests/firebase-bridge-personal-data.test.ts
 * Capa: Vitest contra PostgreSQL real desechable (marcador edupay:test).
 *
 * Datos personales del alumno desde el Dashboard (CURP, fecha de nacimiento, correo institucional), aplicados de verdad:
 *   PD-01  el simulacro cuenta cuántos alumnos recibirán datos y no escribe nada;
 *   PD-02  aplicar llena los campos vacíos de un alumno existente y no toca los que ya tenían valor;
 *   PD-03  un alumno nuevo nace con los datos que traiga el Dashboard;
 *   PD-04  repetir la sincronización no cambia nada (idempotente);
 *   PD-05  un dato con formato inválido no se guarda.
 * Usa una escuela propia que se borra al terminar.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "../db";
import { runFirebaseSync } from "../lib/firebase-bridge-sync";
import type { BridgePayload } from "../lib/firebase-bridge-plan";

const STAMP = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
const SCHOOL = `ESC_PD_${STAMP}`;
const CURP_A = "GOMC010101HDFRRNA1";
const CURP_B = "PEGJ900101HDFRRN09";
let tenantId = 0, campusId = 0, existingId = 0, manualId = 0;

const alumno = (uid: string, over: Record<string, unknown> = {}) => ({
  uid, estado: "activo", idEscuela: SCHOOL, nivel: "primaria", grado: "4to.", grupo: "A", turno: "Matutino",
  nombre: `Alumno ${uid}`, primerApellido: "Prueba", segundoApellido: "Datos", ...over,
});
const payload = (alumnos: unknown[]): BridgePayload => ({
  generadoEn: new Date().toISOString(), escuelas: [SCHOOL], alumnos,
  tutores: [{ uid: `t-${STAMP}`, estado: "activo", rol: "Padre de familia", idEscuela: SCHOOL, nombre: "Tutor", primerApellido: "Prueba", segundoApellido: null,
    email: `tutor.${STAMP}@example.invalid`, telefono: "4421234567", telefonoCasa: null }],
  vinculos: alumnos.map((a: any) => ({ tutorUid: `t-${STAMP}`, alumnoUid: a.uid, declaradoPorTutor: true, declaradoPorAlumno: false })),
  personal: [],
} as unknown as BridgePayload);
const row = async (id: number) => (await pool.query(
  `SELECT curp, to_char(fecha_nacimiento, 'YYYY-MM-DD') AS fecha_nacimiento, correo_institucional FROM students WHERE id = $1`, [id])).rows[0];

beforeAll(async () => {
  tenantId = Number((await pool.query(
    `INSERT INTO tenants (nombre_legal, rfc, firebase_id_escuela) VALUES ($1, 'XAXX010101000', $2) RETURNING id`, [`Escuela PD ${STAMP}`, SCHOOL])).rows[0].id);
  campusId = Number((await pool.query(`INSERT INTO campuses (nombre, tenant_id) VALUES ($1, $2) RETURNING id`, [`Campus PD ${STAMP}`, tenantId])).rows[0].id);
  await pool.query(`INSERT INTO firebase_campus_map (tenant_id, nivel, campus_id) VALUES ($1, 'primaria', $2)`, [tenantId, campusId]);
  // Alumno ya enlazado a Firebase, con los tres campos vacíos.
  existingId = Number((await pool.query(
    `INSERT INTO students (tenant_id, campus_id, nombres, apellido_paterno, nombre_completo, nivel_escolar, grado, grupo, turno, status)
     VALUES ($1,$2,'Existente','Prueba','Existente Prueba','primaria','4to.','A','Matutino','activo') RETURNING id`, [tenantId, campusId])).rows[0].id);
  await pool.query(`INSERT INTO firebase_students (tenant_id, firebase_uid, student_id) VALUES ($1, $2, $3)`, [tenantId, `exist-${STAMP}`, existingId]);
  // Alumno enlazado con datos ya capturados a mano.
  manualId = Number((await pool.query(
    `INSERT INTO students (tenant_id, campus_id, nombres, apellido_paterno, nombre_completo, nivel_escolar, grado, grupo, turno, status, curp, fecha_nacimiento, correo_institucional)
     VALUES ($1,$2,'Manual','Prueba','Manual Prueba','primaria','4to.','A','Matutino','activo',$3,'2014-05-05','manual@colegio.test') RETURNING id`, [tenantId, campusId, CURP_B])).rows[0].id);
  await pool.query(`INSERT INTO firebase_students (tenant_id, firebase_uid, student_id) VALUES ($1, $2, $3)`, [tenantId, `manual-${STAMP}`, manualId]);
  // El tutor ya vinculado a ambos, para que no haya altas de tutor ni de familia que estorben.
  const g = Number((await pool.query(
    `INSERT INTO guardians (tenant_id, campus_id, nombre_completo, email, tipo_guardian) VALUES ($1,$2,'Tutor Prueba',$3,'tutor') RETURNING id`,
    [tenantId, campusId, `tutor.${STAMP}@example.invalid`])).rows[0].id);
  await pool.query(`INSERT INTO external_identities (provider, subject, tenant_id, guardian_id) VALUES ('firebase', $1, $2, $3)`, [`t-${STAMP}`, tenantId, g]);
  for (const sid of [existingId, manualId]) await pool.query(`INSERT INTO student_guardian (student_id, guardian_id) VALUES ($1, $2)`, [sid, g]);
});

afterAll(async () => {
  if (tenantId) {
    await pool.query(`DELETE FROM student_guardian WHERE student_id IN (SELECT id FROM students WHERE tenant_id = $1)`, [tenantId]);
    await pool.query(`DELETE FROM family_students WHERE student_id IN (SELECT id FROM students WHERE tenant_id = $1)`, [tenantId]);
    await pool.query(`DELETE FROM firebase_students WHERE tenant_id = $1`, [tenantId]);
    await pool.query(`DELETE FROM students WHERE tenant_id = $1`, [tenantId]);
    await pool.query(`DELETE FROM families WHERE tenant_id = $1`, [tenantId]);
    await pool.query(`DELETE FROM guardians WHERE tenant_id = $1`, [tenantId]);
    await pool.query(`DELETE FROM firebase_campus_map WHERE tenant_id = $1`, [tenantId]);
    await pool.query(`DELETE FROM campuses WHERE tenant_id = $1`, [tenantId]);
    await pool.query(`DELETE FROM tenants WHERE id = $1`, [tenantId]);
  }
});

const datos = [
  alumno(`exist-${STAMP}`, { curp: CURP_A, fechaNacimiento: "2015-03-02", correoInstitucional: "Existente@Colegio.test" }),
  alumno(`manual-${STAMP}`, { curp: CURP_A, fechaNacimiento: "2015-03-02", correoInstitucional: "otro@colegio.test" }),
];

describe("Datos personales del alumno desde el Dashboard (PostgreSQL real)", () => {
  it("PD-01: el simulacro cuenta a quién se le llenarán datos y no escribe", async () => {
    const dry = await runFirebaseSync({ db: pool, tenantId, payload: payload(datos), apply: false });
    expect(dry.applied).toBe(false);
    expect(dry.report.studentsPersonalDataToFill).toBe(1);
    expect(dry.report.warnings.datoPersonalDistinto).toBe(3);
    expect(await row(existingId)).toEqual({ curp: null, fecha_nacimiento: null, correo_institucional: null });
  });

  it("PD-02: aplicar llena los vacíos y respeta lo capturado a mano", async () => {
    const applied = await runFirebaseSync({ db: pool, tenantId, payload: payload(datos), apply: true });
    expect(applied.applied).toBe(true);
    expect(await row(existingId)).toEqual({ curp: CURP_A, fecha_nacimiento: "2015-03-02", correo_institucional: "existente@colegio.test" });
    expect(await row(manualId)).toEqual({ curp: CURP_B, fecha_nacimiento: "2014-05-05", correo_institucional: "manual@colegio.test" });
  });

  it("PD-03: un alumno nuevo nace con los datos que traiga", async () => {
    const nuevo = alumno(`nuevo-${STAMP}`, { curp: "LOPA850315MJCPRN04", fechaNacimiento: "2016-07-08", correoInstitucional: "nuevo@colegio.test" });
    const applied = await runFirebaseSync({ db: pool, tenantId, payload: payload([...datos, nuevo]), apply: true });
    expect(applied.report.studentsToCreate).toBe(1);
    const fila = (await pool.query(
      `SELECT s.curp, to_char(s.fecha_nacimiento, 'YYYY-MM-DD') AS fecha_nacimiento, s.correo_institucional
         FROM students s JOIN firebase_students fs ON fs.student_id = s.id WHERE fs.tenant_id = $1 AND fs.firebase_uid = $2`, [tenantId, `nuevo-${STAMP}`])).rows[0];
    expect(fila).toEqual({ curp: "LOPA850315MJCPRN04", fecha_nacimiento: "2016-07-08", correo_institucional: "nuevo@colegio.test" });
  });

  it("PD-04: repetir la sincronización no cambia nada", async () => {
    const nuevo = alumno(`nuevo-${STAMP}`, { curp: "LOPA850315MJCPRN04", fechaNacimiento: "2016-07-08", correoInstitucional: "nuevo@colegio.test" });
    const otra = await runFirebaseSync({ db: pool, tenantId, payload: payload([...datos, nuevo]), apply: true });
    expect(otra.report.studentsToCreate).toBe(0);
    expect(otra.report.studentsPersonalDataToFill).toBe(0);
  });

  it("PD-05: un dato inválido no se guarda", async () => {
    await pool.query(`UPDATE students SET curp = NULL, correo_institucional = NULL WHERE id = $1`, [existingId]);
    const mala = [alumno(`exist-${STAMP}`, { curp: "XXX", fechaNacimiento: "2015-03-02", correoInstitucional: "sin-formato" }), datos[1]];
    const applied = await runFirebaseSync({ db: pool, tenantId, payload: payload(mala), apply: true });
    expect(applied.report.warnings).toMatchObject({ curpInvalidaEnPuente: 1, correoInstitucionalInvalidoEnPuente: 1 });
    const fila = await row(existingId);
    expect(fila.curp).toBeNull();
    expect(fila.correo_institucional).toBeNull();
  });
});
