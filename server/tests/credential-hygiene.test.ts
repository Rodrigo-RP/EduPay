/**
 * TESTS — Credenciales y cuentas (paquete P7, parte sin decisión de producto: Q-02, Q-03, Q-20, Q-49 y Q-51)
 *
 * CH-01: el alta de alumno descarta id, username y password_hash del cuerpo (lista blanca) y toma campus y escuela de la sesión.
 * CH-02: las lecturas de alumnos hacia el navegador (listado del personal y cargos pendientes del tutor) no traen username ni password_hash.
 * CH-03: alta de usuario del personal: correo inválido 400, contraseña corta 400, correo repetido 409, alta válida 201.
 * CH-04: el cambio voluntario de contraseña del personal exige la política (12 caracteres, 72 bytes).
 * CH-05: el perfil del tutor rechaza correo vacío, sin formato o de otro tutor, y acepta uno válido.
 *
 * Requiere el servidor en localhost:5000, como el resto de pruebas de este directorio.
 */
import bcrypt from "bcrypt";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { pool } from "../db";
import { storage } from "../storage";
import jwt from "../test-support/session-jwt";
import { JWT_SECRET } from "../routes/shared";

const BASE = "http://localhost:5000";
const ts = Date.now();
const CURRENT_PASSWORD = "Contrasena-Actual-12";
let tenantId: number, campusId: number, adminId: number, staffId: number, studentId: number, guardianId: number, otherGuardianId: number, conceptId: number;
let adminToken: string, staffToken: string, guardianToken: string;

async function api(token: string, method: "GET" | "POST" | "PUT", path: string, body?: object) {
  const r = await fetch(`${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}

beforeAll(async () => {
  const hash = await bcrypt.hash(CURRENT_PASSWORD, 4);
  tenantId = (await pool.query(`INSERT INTO tenants (nombre_legal, rfc) VALUES ($1,$2) RETURNING id`, [`CH Tenant ${ts}`, `CH${ts}`.slice(0, 13)])).rows[0].id;
  campusId = (await pool.query(`INSERT INTO campuses (nombre, tenant_id) VALUES ($1,$2) RETURNING id`, [`Campus CH ${ts}`, tenantId])).rows[0].id;
  adminId = (await pool.query(
    `INSERT INTO users (tenant_id, campus_id, name, email, password_hash, role) VALUES ($1,$2,'CH Admin',$3,$4,'administrador_general') RETURNING id`,
    [tenantId, campusId, `ch-admin-${ts}@test.com`, hash])).rows[0].id;
  staffId = (await pool.query(
    `INSERT INTO users (tenant_id, campus_id, name, email, password_hash, role) VALUES ($1,$2,'CH Staff',$3,$4,'administrador_campus') RETURNING id`,
    [tenantId, campusId, `ch-staff-${ts}@test.com`, hash])).rows[0].id;
  adminToken = jwt.sign({ id: adminId, email: `ch-admin-${ts}@test.com`, role: "administrador_general", campus_id: campusId, tenant_id: tenantId }, JWT_SECRET, { expiresIn: "1h" });
  staffToken = jwt.sign({ id: staffId, email: `ch-staff-${ts}@test.com`, role: "administrador_campus", campus_id: campusId, tenant_id: tenantId }, JWT_SECRET, { expiresIn: "1h" });

  studentId = (await pool.query(
    `INSERT INTO students (tenant_id, campus_id, nombres, apellido_paterno, nombre_completo, nivel_escolar, grado, grupo, id_referencia, status, username, password_hash)
     VALUES ($1,$2,'CH','Alumno',$3,'Primaria','3°','A',$4,'activo','alumno-ch','hash-de-alumno') RETURNING id`, [tenantId, campusId, `CH ${ts}`, `CH-${ts}`])).rows[0].id;
  guardianId = (await pool.query(
    `INSERT INTO guardians (tenant_id, campus_id, nombre_completo, email, password_hash) VALUES ($1,$2,'CH Tutor',$3,$4) RETURNING id`,
    [tenantId, campusId, `ch-tutor-${ts}@test.com`, hash])).rows[0].id;
  otherGuardianId = (await pool.query(
    `INSERT INTO guardians (tenant_id, campus_id, nombre_completo, email, password_hash) VALUES ($1,$2,'CH Otro tutor',$3,$4) RETURNING id`,
    [tenantId, campusId, `ch-otro-${ts}@test.com`, hash])).rows[0].id;
  await pool.query(`INSERT INTO student_guardian (student_id, guardian_id, es_responsable_pago) VALUES ($1,$2,true)`, [studentId, guardianId]);
  conceptId = (await pool.query(
    `INSERT INTO concepts (tenant_id, campus_id, nombre, tipo, periodicidad, monto_centavos) VALUES ($1,$2,'Colegiatura CH','colegiatura','mensual',100000) RETURNING id`,
    [tenantId, campusId])).rows[0].id;
  await pool.query(
    `INSERT INTO charges (tenant_id, student_id, concept_id, ciclo_escolar, fecha_emision, fecha_vencimiento, monto_base_centavos, beca_aplicada, recargo_aplicado_centavos, estado)
     VALUES ($1,$2,$3,'2026-2027','2026-12-01','2026-12-10',100000,'0.00',0,'pendiente')`, [tenantId, studentId, conceptId]);
  guardianToken = jwt.sign({ id: guardianId, email: `ch-tutor-${ts}@test.com`, campus_id: campusId, tenant_id: tenantId, type: "guardian" }, JWT_SECRET, { expiresIn: "1h" });
});
afterAll(async () => {
  await pool.query(`DELETE FROM charges WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM student_guardian WHERE student_id IN (SELECT id FROM students WHERE tenant_id = $1)`, [tenantId]);
  await pool.query(`DELETE FROM concepts WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM students WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM guardians WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM users WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM campuses WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM tenants WHERE id = $1`, [tenantId]);
});

describe("Alta de alumno", () => {
  it("CH-01: descarta id, username, password_hash, campus y escuela del cuerpo", async () => {
    const r = await api(adminToken, "POST", "/api/admin/students", {
      id: 999999, username: "qa-hack", password_hash: "hack", campus_id: 1, tenant_id: 1, nombre_completo: "Impuesto",
      nombres: "CH Nuevo", apellido_paterno: "Hack", nivel_escolar: "Primaria", grado: "2°", status: "activo",
    });
    expect(r.status).toBe(201);
    const row = (await pool.query(`SELECT id, username, password_hash, campus_id, tenant_id, nombre_completo FROM students WHERE id = $1`, [r.body.id])).rows[0];
    expect(row.id).not.toBe(999999);
    expect(row.username).toBeNull();
    expect(row.password_hash).toBeNull();
    expect(row.campus_id).toBe(campusId);
    expect(row.tenant_id).toBe(tenantId);
    expect(row.nombre_completo).toBe("CH Nuevo Hack");
    expect(r.body).not.toHaveProperty("password_hash", "hack");
  });
});

describe("Credenciales del alumno hacia el navegador", () => {
  it("CH-02: el listado del personal y los cargos del tutor no traen username ni password_hash", async () => {
    const lista = await api(adminToken, "GET", "/api/admin/students");
    expect(lista.status).toBe(200);
    const alumno = (lista.body as any[]).find((s) => s.id === studentId);
    expect(alumno).toBeTruthy();
    expect(alumno).not.toHaveProperty("password_hash");
    expect(alumno).not.toHaveProperty("username");
    expect(JSON.stringify(lista.body)).not.toContain("hash-de-alumno");

    const cargos = await storage.getPendingChargesByGuardian(guardianId);
    expect(cargos).toHaveLength(1);
    expect(cargos[0].student).not.toHaveProperty("password_hash");
    expect(cargos[0].student).not.toHaveProperty("username");
    expect(cargos[0].student.nombre_completo).toBe(`CH ${ts}`);

    // El historial de pagos (tablero del tutor y listado del campus) también incluye al alumno de cada cargo.
    const chargeId = cargos[0].id;
    await pool.query(
      `INSERT INTO payments (tenant_id, charge_id, guardian_id, metodo, monto_centavos, estado, referencia_pasarela)
       VALUES ($1,$2,$3,'efectivo',1000,'exitoso',$4)`, [tenantId, chargeId, guardianId, `CH-${ts}`]);
    const delTutor = await storage.getPaymentsByGuardian(guardianId);
    const delCampus = await storage.getPaymentsByCampus(campusId);
    for (const pago of [...delTutor, ...delCampus]) {
      expect(pago.charge.student).not.toHaveProperty("password_hash");
      expect(pago.charge.student).not.toHaveProperty("username");
    }
    expect(delTutor.length).toBeGreaterThan(0);
    await pool.query(`DELETE FROM payments WHERE tenant_id = $1`, [tenantId]);
  });
});

describe("Usuarios del personal", () => {
  const base = () => ({ name: "CH Nuevo", role: "asistente", password_hash: "Contrasena-Nueva-12" });
  it("CH-03: correo inválido, contraseña corta y correo repetido; alta válida", async () => {
    expect((await api(adminToken, "POST", "/api/users", { ...base(), email: "sin-formato" })).status).toBe(400);
    expect((await api(adminToken, "POST", "/api/users", { ...base(), email: `ch-corta-${ts}@test.com`, password_hash: "x" })).status).toBe(400);
    expect((await api(adminToken, "POST", "/api/users", { ...base(), email: `ch-corta-${ts}@test.com`, password_hash: "a".repeat(73) })).status).toBe(400);
    expect((await api(adminToken, "POST", "/api/users", { ...base(), email: `CH-STAFF-${ts}@test.com` })).status, "correo repetido").toBe(409);
    const ok = await api(adminToken, "POST", "/api/users", { ...base(), email: `ch-nuevo-${ts}@test.com` });
    expect(ok.status).toBe(201);
    expect(ok.body).not.toHaveProperty("password_hash");
  });

  it("CH-04: el cambio voluntario de contraseña exige la política", async () => {
    const corta = await api(staffToken, "PUT", "/api/profile/password", { currentPassword: CURRENT_PASSWORD, newPassword: "x" });
    expect(corta.status).toBe(400);
    const once = await api(staffToken, "PUT", "/api/profile/password", { currentPassword: CURRENT_PASSWORD, newPassword: "once-char-1" });
    expect(once.status, "11 caracteres").toBe(400);
    const larga = await api(staffToken, "PUT", "/api/profile/password", { currentPassword: CURRENT_PASSWORD, newPassword: "a".repeat(73) });
    expect(larga.status).toBe(400);
    const ok = await api(staffToken, "PUT", "/api/profile/password", { currentPassword: CURRENT_PASSWORD, newPassword: "Contrasena-Cambiada-12" });
    expect(ok.status).toBe(200);
  });
});

describe("Perfil del tutor", () => {
  it("CH-05: correo vacío, sin formato o de otro tutor se rechaza; uno válido se acepta", async () => {
    expect((await api(guardianToken, "PUT", "/api/guardian/profile", { email: "" })).status).toBe(400);
    expect((await api(guardianToken, "PUT", "/api/guardian/profile", { email: "no-es-correo" })).status).toBe(400);
    expect((await api(guardianToken, "PUT", "/api/guardian/profile", { email: `ch-otro-${ts}@test.com` })).status).toBe(409);
    expect((await api(guardianToken, "PUT", "/api/guardian/profile", { nombre_completo: "   " })).status).toBe(400);
    const ok = await api(guardianToken, "PUT", "/api/guardian/profile", { email: `ch-tutor-nuevo-${ts}@test.com` });
    expect(ok.status).toBe(200);
    expect((await pool.query(`SELECT email FROM guardians WHERE id = $1`, [guardianId])).rows[0].email).toBe(`ch-tutor-nuevo-${ts}@test.com`);
    expect(otherGuardianId).toBeGreaterThan(0);
  });
});
