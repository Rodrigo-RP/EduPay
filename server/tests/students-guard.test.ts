/**
 * server/tests/students-guard.test.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * AUDITORÍA SEGURIDAD — U09: Gestión de Usuarios
 * CONTROL: STU — Guard de módulo STUDENTS en endpoints de alumnos
 *
 * Patrón: reproduce → bloqueo (403) → control positivo (2xx) → verificación DB
 *
 * NOTA (7-dic-2026): el alta (POST) y la edición (PATCH) de alumnos se retiraron de EduPay; responden 410.
 * Las pruebas de importación y lectura se conservan. Lo que sigue describe el estado histórico del guard.
 *
 * VULNERABILIDAD REPRODUCIDA (antes del fix):
 *   - GET  /api/students              → 200 para cualquier rol autenticado (sin guard)
 *   - POST /api/admin/students        → handler alcanzado sin permiso check (500/storage)
 *   - PATCH /api/admin/students/:id   → 200 para cualquier rol autenticado (sin guard)
 *   - POST /api/admin/students/import → 400 "sin archivo" (handler alcanzado, no 403)
 *
 * DECISIÓN DE ROLES (permissions.ts ROLE_PERMISSIONS, confirmada y extendida):
 *   administrador_general   → CREATE, READ, UPDATE, DELETE, IMPORT (+IMPORT añadido)
 *   administrador_campus    → CREATE, READ, UPDATE, IMPORT (+IMPORT añadido)
 *   admisiones              → CREATE, READ, UPDATE, IMPORT (ya tenía todos)
 *   asistente               → READ, UPDATE (secretaría: edita datos básicos; no crea)
 *   contador_general        → READ (necesita ver alumnos para reconciliar cargos)
 *   auxiliar_contable       → READ (ídem contador)
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import jwt from "../test-support/session-jwt";
import { pool } from "../db";
import { storage } from "../storage";

const BASE       = "http://localhost:5000";
import { JWT_SECRET } from "../routes/shared";

// ── Estado compartido ─────────────────────────────────────────────────────────

let tenantId    = 0;
let campusId    = 0;
let adminId     = 0;
let admisionesId = 0;
let asistenteId = 0;
let contadorId  = 0;
let auxiliarId  = 0;
let baseStudentId = 0;   // alumno pre-creado en DB para las pruebas de edición retirada

const TS = Date.now().toString().slice(-7);

let tokenAdmin      = "";
let tokenAdmisiones = "";
let tokenAsistente  = "";
let tokenContador   = "";
let tokenAuxiliar   = "";

function makeToken(userId: number, role: string): string {
  return jwt.sign(
    { id: userId, email: `u${userId}@stu${TS}.test`, role,
      campus_id: campusId, tenant_id: tenantId, type: "user" },
    JWT_SECRET,
    { expiresIn: "1h" }
  );
}

const STUDENT_BODY = {
  nombres         : "AlumnoSTU",
  apellido_paterno: "Guard",
  apellido_materno: "Test",
  nivel_escolar   : "primaria",
  grado           : "1",
  grupo           : "A",
  turno           : "matutino",
  status          : "activo",
};

// ── Setup ─────────────────────────────────────────────────────────────────────

beforeAll(async () => {
  const bcrypt = await import("bcrypt");
  const hash = await bcrypt.hash("TestGuard2025!", 10);

  const tRow = await pool.query(
    `INSERT INTO tenants (nombre_legal, rfc) VALUES ($1,$2) RETURNING id`,
    [`STUGuard ${TS}`, `STG${TS}`]
  );
  tenantId = tRow.rows[0].id;

  const cRow = await pool.query(
    `INSERT INTO campuses (tenant_id, nombre) VALUES ($1,$2) RETURNING id`,
    [tenantId, `Campus-STU-${TS}`]
  );
  campusId = cRow.rows[0].id;

  async function createUser(name: string, role: string, emailPrefix: string): Promise<number> {
    const r = await pool.query(
      `INSERT INTO users
         (tenant_id, campus_id, name, email, password_hash, role, is_active, custom_permissions)
       VALUES ($1,$2,$3,$4,$5,$6,true,'{}') RETURNING id`,
      [tenantId, campusId, name,
       `${emailPrefix}.${TS}@stu.test`, hash, role]
    );
    return r.rows[0].id as number;
  }

  adminId      = await createUser("Admin STU",      "administrador_campus", "admin");
  admisionesId = await createUser("Admisiones STU", "admisiones",           "admis");
  asistenteId  = await createUser("Asistente STU",  "asistente",            "asist");
  contadorId   = await createUser("Contador STU",   "contador_general",     "cont");
  auxiliarId   = await createUser("Auxiliar STU",   "auxiliar_contable",    "aux");

  tokenAdmin      = makeToken(adminId,      "administrador_campus");
  tokenAdmisiones = makeToken(admisionesId, "admisiones");
  tokenAsistente  = makeToken(asistenteId,  "asistente");
  tokenContador   = makeToken(contadorId,   "contador_general");
  tokenAuxiliar   = makeToken(auxiliarId,   "auxiliar_contable");

  // Alumno base: el alta por HTTP está retirada (los alumnos llegan del Dashboard), se inserta con storage.
  const base = await storage.createStudent({
    nombres: "Base", apellido_paterno: "Alumno", apellido_materno: "STUTest",
    nivel_escolar: "primaria", grado: "1", grupo: "A", turno: "matutino", status: "activo",
    campus_id: campusId, tenant_id: tenantId,
  } as any);
  baseStudentId = base.id;
});

// ── Teardown ──────────────────────────────────────────────────────────────────

afterAll(async () => {
  if (!tenantId) return;
  await pool.query(`DELETE FROM students WHERE tenant_id = $1`, [tenantId]).catch(() => {});
  await pool.query(`DELETE FROM users    WHERE tenant_id = $1`, [tenantId]).catch(() => {});
  await pool.query(`DELETE FROM campuses WHERE tenant_id = $1`, [tenantId]).catch(() => {});
  await pool.query(`DELETE FROM tenants  WHERE id = $1`,        [tenantId]).catch(() => {});
});

// ── Helpers HTTP ──────────────────────────────────────────────────────────────

async function postStudent(token: string) {
  return fetch(`${BASE}/api/admin/students`, {
    method : "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body   : JSON.stringify(STUDENT_BODY),
  });
}

async function patchStudent(token: string, id: number, body = { grupo: "B" }) {
  return fetch(`${BASE}/api/admin/students/${id}`, {
    method : "PATCH",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body   : JSON.stringify(body),
  });
}

async function getStudents(token: string, path = "/api/students") {
  return fetch(`${BASE}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

async function importStudents(token: string, withFile = false) {
  const fd = new FormData();
  if (withFile) {
    const csv = [
      "Nombre Completo,Nombres,Apellido Paterno,Apellido Materno,Nivel,Grado,Grupo,Turno",
      "Test Import,Import,Prueba,STU,primaria,1,A,matutino",
    ].join("\n");
    fd.append("file", new Blob([csv], { type: "text/csv" }), "students.csv");
  }
  return fetch(`${BASE}/api/admin/students/import`, {
    method : "POST",
    headers: { Authorization: `Bearer ${token}` },
    body   : fd,
  });
}

async function countStudents(): Promise<number> {
  const r = await pool.query(
    `SELECT COUNT(*) AS n FROM students WHERE tenant_id = $1`, [tenantId]
  );
  return Number(r.rows[0].n);
}

// ═══════════════════════════════════════════════════════════════════════════════
describe("STU — Guard MODULES.STUDENTS en endpoints de alumnos", () => {

  // ────────────────────────────────────────────────────────────────────────────
  describe("BLOQUEO (403) — roles sin el permiso de módulo requerido", () => {

    it("STU-03: contador_general IMPORT → 403 (guard antes del check de archivo)", async () => {
      const resp = await importStudents(tokenContador); // sin archivo
      expect(resp.status, `got ${resp.status}`).toBe(403);
      // Confirmar que no es el error "sin archivo" (400) — el guard disparó antes
      const body = await resp.json();
      expect(body.message).not.toContain("No se proporcionó archivo");
    });

    it("STU-06: auxiliar_contable IMPORT → 403", async () => {
      const resp = await importStudents(tokenAuxiliar);
      expect(resp.status).toBe(403);
    });

    it("STU-08: asistente IMPORT → 403 (tiene READ+UPDATE, no IMPORT)", async () => {
      const resp = await importStudents(tokenAsistente);
      expect(resp.status).toBe(403);
    });

  });

  // ────────────────────────────────────────────────────────────────────────────
  describe("ALTA Y EDICIÓN RETIRADAS — EduPay solo consulta alumnos (410 para cualquier rol)", () => {

    const roles = () => [
      ["administrador_campus", tokenAdmin], ["admisiones", tokenAdmisiones], ["asistente", tokenAsistente],
      ["contador_general", tokenContador], ["auxiliar_contable", tokenAuxiliar],
    ] as const;

    it("STU-01: POST create → 410 para todos los roles, DB sin cambio", async () => {
      const before = await countStudents();
      for (const [rol, token] of roles()) {
        const resp = await postStudent(token);
        expect(resp.status, `${rol}: got ${resp.status}`).toBe(410);
      }
      expect(await countStudents()).toBe(before);
    });

    it("STU-02: PATCH update → 410 para todos los roles, DB sin cambio", async () => {
      const before = await pool.query(`SELECT grupo FROM students WHERE id = $1`, [baseStudentId]);
      for (const [rol, token] of roles()) {
        const resp = await patchStudent(token, baseStudentId, { grupo: "Z" });
        expect(resp.status, `${rol}: got ${resp.status}`).toBe(410);
      }
      const after = await pool.query(`SELECT grupo FROM students WHERE id = $1`, [baseStudentId]);
      expect(after.rows[0].grupo).toBe(before.rows[0].grupo);
    });

    it("STU-03A: PATCH con campos fuera de la lista (campus_id, tenant_id, role) tampoco modifica nada", async () => {
      const before = await pool.query(`SELECT campus_id, tenant_id, grupo FROM students WHERE id = $1`, [baseStudentId]);
      const resp = await patchStudent(tokenAdmin, baseStudentId, { campus_id: 999999, tenant_id: 999999, role: "administrador_general" } as any);
      expect(resp.status).toBe(410);
      const after = await pool.query(`SELECT campus_id, tenant_id, grupo FROM students WHERE id = $1`, [baseStudentId]);
      expect(after.rows[0]).toEqual(before.rows[0]);
    });

  });

  // ────────────────────────────────────────────────────────────────────────────
  describe("CONTROL POSITIVO (2xx) — roles con el permiso correcto", () => {

    it("STU-09: administrador_campus GET /api/students → 200, array", async () => {
      const resp = await getStudents(tokenAdmin);
      expect(resp.status).toBe(200);
      expect(Array.isArray(await resp.json())).toBe(true);
    });

    it("STU-10: administrador_campus GET /api/admin/students → 200", async () => {
      const resp = await getStudents(tokenAdmin, "/api/admin/students");
      expect(resp.status).toBe(200);
    });

    it("STU-13: administrador_campus IMPORT con CSV → NO 403 (guard pasa, resultado variable)", async () => {
      const resp = await importStudents(tokenAdmin, true);
      const status = resp.status;
      expect(status, `guard bloqueó con 403`).not.toBe(403);
      // 200 = éxito; 400 = CSV malformado; 500 = error de storage — todos son aceptables
    });

    it("STU-14: admisiones GET /api/students → 200", async () => {
      const resp = await getStudents(tokenAdmisiones);
      expect(resp.status).toBe(200);
    });

    it("STU-17: admisiones IMPORT → NO 403 (tiene STUDENTS.IMPORT)", async () => {
      const resp = await importStudents(tokenAdmisiones, true);
      expect(resp.status).not.toBe(403);
    });

    it("STU-18: asistente GET /api/students → 200 (tiene READ)", async () => {
      const resp = await getStudents(tokenAsistente);
      expect(resp.status).toBe(200);
    });

    it("STU-20: auxiliar_contable GET /api/students → 200 (tiene READ)", async () => {
      const resp = await getStudents(tokenAuxiliar);
      expect(resp.status).toBe(200);
    });

    it("STU-21: contador_general GET /api/students → 200 (tiene READ)", async () => {
      const resp = await getStudents(tokenContador);
      expect(resp.status).toBe(200);
    });

  });

  // ────────────────────────────────────────────────────────────────────────────
  describe("REPRODUCCIÓN CERRADA — antes era 2xx/500, ahora es 403", () => {

    it("STU-23: contador_general IMPORT sin archivo → 403 (era 400 — handler alcanzado sin permiso)", async () => {
      const resp = await importStudents(tokenContador);
      expect(resp.status).toBe(403);
      const body = await resp.json();
      // El guard dispara antes del check de archivo
      expect(body.message).not.toContain("No se proporcionó archivo");
    });

  });

});
