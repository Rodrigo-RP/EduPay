/**
 * TESTS — Alcance por escuela y campus (auditoría de consultas SQL, dic-2026)
 *
 * AU-01: POST /api/acciones/:id/asignar solo acepta responsables activos de la misma escuela, y del mismo campus
 *        salvo la administración general. Un responsable ajeno responde 400 sin guardar nada ni distinguir
 *        "no existe" de "es de otra escuela". Los listados no devuelven datos de un responsable de otra escuela
 *        aunque la fila ya estuviera mal asignada (defensa en las consultas, no solo en la ruta).
 * AU-02: GET /api/students/:studentId/estado-cuenta respeta el campus: el administrador de campus no ve alumnos de otro
 *        campus de su escuela; la administración general sí; otra escuela, nunca.
 * AU-03: GET /api/family/:id/balance respeta el campus igual que AU-02.
 *
 * Requiere el servidor en localhost:5000 y una base desechable marcada edupay:test, como el resto de este directorio.
 * Datos ficticios únicamente.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { pool } from "../db";
import jwt from "../test-support/session-jwt";
import { JWT_SECRET } from "../routes/shared";

const BASE = "http://localhost:5000";
const ts = Date.now();
const HASH = "$2b$10$fakehashfortestonly000000000000000";

let t1: number, t2: number, campusA: number, campusB: number, campusC: number;
let acA: number, agA: number, mismoCampus: number, otroCampus: number, generalOtroCampus: number, ajeno: number, inactivo: number;
let accionId: number, accionMalaId: number;
let alumnoA: number, alumnoB: number, alumnoC: number;
let familiaA: number, familiaB: number, familiaC: number;
const tk = {} as Record<"AC" | "AG", string>;

async function api(who: keyof typeof tk, method: "GET" | "POST", path: string, body?: object) {
  const r = await fetch(`${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${tk[who]}` },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}
async function mkUser(tenant: number, campus: number, role: string, tag: string, active = true) {
  return (await pool.query(
    `INSERT INTO users (tenant_id, campus_id, name, email, password_hash, role, is_active) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
    [tenant, campus, `AU ${tag}`, `au-${tag}-${ts}@test.com`, HASH, role, active])).rows[0].id as number;
}
const sign = (id: number, tag: string, role: string, campus: number, tenant: number) =>
  jwt.sign({ id, email: `au-${tag}-${ts}@test.com`, role, campus_id: campus, tenant_id: tenant, password_version: 0 }, JWT_SECRET, { expiresIn: "1h" });
async function mkAlumno(tenant: number, campus: number, tag: string) {
  return (await pool.query(
    `INSERT INTO students (tenant_id, campus_id, nombres, apellido_paterno, nombre_completo, status)
     VALUES ($1,$2,$3,'Ficticio',$4,'activo') RETURNING id`,
    [tenant, campus, `Alumno${tag}`, `Alumno${tag} Ficticio`])).rows[0].id as number;
}
async function mkFamilia(tenant: number, campus: number, tag: string) {
  return (await pool.query(
    `INSERT INTO families (tenant_id, campus_id, nombre) VALUES ($1,$2,$3) RETURNING id`,
    [tenant, campus, `Familia ${tag} ${ts}`])).rows[0].id as number;
}
async function mkAccion(tenant: number, campus: number, entityId: number, assignedTo: number | null) {
  return (await pool.query(
    `INSERT INTO acciones_seguimiento (tenant_id, campus_id, entity_type, entity_id, tipo_hallazgo, status, titulo, assigned_to, assigned_at)
     VALUES ($1,$2,'bank_transaction',$3,'excepcion_conciliacion',$4::accion_status,'AU acción ficticia',$5,$6)
     RETURNING id`,
    [tenant, campus, entityId, assignedTo ? "asignado" : "pendiente", assignedTo, assignedTo ? new Date() : null])).rows[0].id as number;
}
const asignadoDe = async (id: number) =>
  (await pool.query(`SELECT assigned_to FROM acciones_seguimiento WHERE id = $1`, [id])).rows[0].assigned_to as number | null;

beforeAll(async () => {
  t1 = (await pool.query(`INSERT INTO tenants (nombre_legal, rfc) VALUES ($1,$2) RETURNING id`, [`AU T1 ${ts}`, `AU1${ts}`.slice(0, 13)])).rows[0].id;
  t2 = (await pool.query(`INSERT INTO tenants (nombre_legal, rfc) VALUES ($1,$2) RETURNING id`, [`AU T2 ${ts}`, `AU2${ts}`.slice(0, 13)])).rows[0].id;
  campusA = (await pool.query(`INSERT INTO campuses (nombre, tenant_id) VALUES ($1,$2) RETURNING id`, [`AU A ${ts}`, t1])).rows[0].id;
  campusB = (await pool.query(`INSERT INTO campuses (nombre, tenant_id) VALUES ($1,$2) RETURNING id`, [`AU B ${ts}`, t1])).rows[0].id;
  campusC = (await pool.query(`INSERT INTO campuses (nombre, tenant_id) VALUES ($1,$2) RETURNING id`, [`AU C ${ts}`, t2])).rows[0].id;

  acA = await mkUser(t1, campusA, "administrador_campus", "ac");
  agA = await mkUser(t1, campusA, "administrador_general", "ag");
  mismoCampus = await mkUser(t1, campusA, "asistente", "mismo");
  otroCampus = await mkUser(t1, campusB, "asistente", "otro");
  generalOtroCampus = await mkUser(t1, campusB, "administrador_general", "gen-b");
  ajeno = await mkUser(t2, campusC, "administrador_campus", "ajeno");
  inactivo = await mkUser(t1, campusA, "asistente", "inactivo", false);
  tk.AC = sign(acA, "ac", "administrador_campus", campusA, t1);
  tk.AG = sign(agA, "ag", "administrador_general", campusA, t1);

  accionId = await mkAccion(t1, campusA, 900_000_000 + (ts % 1_000_000), null);
  // Fila ya mal asignada (como la dejaba la ruta antes de la corrección): el listado no debe exponer al ajeno.
  accionMalaId = await mkAccion(t1, campusA, 901_000_000 + (ts % 1_000_000), ajeno);

  alumnoA = await mkAlumno(t1, campusA, "A");
  alumnoB = await mkAlumno(t1, campusB, "B");
  alumnoC = await mkAlumno(t2, campusC, "C");
  familiaA = await mkFamilia(t1, campusA, "A");
  familiaB = await mkFamilia(t1, campusB, "B");
  familiaC = await mkFamilia(t2, campusC, "C");
});

afterAll(async () => {
  await pool.query(`DELETE FROM acciones_seguimiento WHERE tenant_id = ANY($1::int[])`, [[t1, t2]]);
  await pool.query(`DELETE FROM families WHERE tenant_id = ANY($1::int[])`, [[t1, t2]]);
  await pool.query(`DELETE FROM students WHERE tenant_id = ANY($1::int[])`, [[t1, t2]]);
  await pool.query(`DELETE FROM users WHERE tenant_id = ANY($1::int[])`, [[t1, t2]]);
  await pool.query(`DELETE FROM campuses WHERE tenant_id = ANY($1::int[])`, [[t1, t2]]);
  await pool.query(`DELETE FROM tenants WHERE id = ANY($1::int[])`, [[t1, t2]]);
});

describe("AU-01: asignar acciones de seguimiento", () => {
  it("rechaza un responsable de otra escuela y no guarda nada", async () => {
    const r = await api("AC", "POST", `/api/acciones/${accionId}/asignar`, { assigned_to: ajeno });
    expect(r.status).toBe(400);
    expect(await asignadoDe(accionId)).toBeNull();
  });

  it("responde igual con un id inexistente que con uno de otra escuela (sin oráculo)", async () => {
    const ajenoR = await api("AC", "POST", `/api/acciones/${accionId}/asignar`, { assigned_to: ajeno });
    const noExiste = await api("AC", "POST", `/api/acciones/${accionId}/asignar`, { assigned_to: 2_000_000_000 });
    expect(noExiste.status).toBe(ajenoR.status);
    expect(noExiste.body).toEqual(ajenoR.body);
  });

  it("rechaza un responsable de otro campus que no es de administración general", async () => {
    const r = await api("AC", "POST", `/api/acciones/${accionId}/asignar`, { assigned_to: otroCampus });
    expect(r.status).toBe(400);
    expect(await asignadoDe(accionId)).toBeNull();
  });

  it("rechaza un responsable desactivado", async () => {
    const r = await api("AC", "POST", `/api/acciones/${accionId}/asignar`, { assigned_to: inactivo });
    expect(r.status).toBe(400);
    expect(await asignadoDe(accionId)).toBeNull();
  });

  it("rechaza un responsable que no es un entero positivo", async () => {
    for (const valor of ["abc", "1; DROP TABLE users", -3, 1.5, {}, [1]]) {
      const r = await api("AC", "POST", `/api/acciones/${accionId}/asignar`, { assigned_to: valor });
      expect(r.status, JSON.stringify(valor)).toBe(400);
    }
    expect(await asignadoDe(accionId)).toBeNull();
  });

  it("acepta a un usuario del mismo campus", async () => {
    const r = await api("AC", "POST", `/api/acciones/${accionId}/asignar`, { assigned_to: mismoCampus });
    expect(r.status).toBe(200);
    expect(await asignadoDe(accionId)).toBe(mismoCampus);
  });

  it("acepta a la administración general de otro campus de la misma escuela", async () => {
    const r = await api("AC", "POST", `/api/acciones/${accionId}/asignar`, { assigned_to: generalOtroCampus });
    expect(r.status).toBe(200);
    expect(await asignadoDe(accionId)).toBe(generalOtroCampus);
  });

  it("GET /api/acciones no devuelve nombre ni rol de un responsable de otra escuela", async () => {
    const r = await api("AC", "GET", "/api/acciones");
    expect(r.status).toBe(200);
    const filas: any[] = r.body.acciones ?? r.body.data ?? r.body;
    const fila = filas.find((a) => a.id === accionMalaId);
    expect(fila, "la acción del campus debe listarse").toBeTruthy();
    expect(fila.assigned_to_name ?? null).toBeNull();
    expect(fila.assigned_to_role ?? null).toBeNull();
  });

  it("GET /api/acciones/efectividad no agrupa a un responsable de otra escuela", async () => {
    const r = await api("AC", "GET", "/api/acciones/efectividad");
    expect(r.status).toBe(200);
    expect(JSON.stringify(r.body)).not.toContain(`AU ajeno`);
    expect(JSON.stringify(r.body)).not.toContain(`"user_id":${ajeno}`);
  });
});

describe("AU-02: estado de cuenta de un alumno", () => {
  it("el administrador de campus ve a un alumno de su campus", async () => {
    expect((await api("AC", "GET", `/api/students/${alumnoA}/estado-cuenta`)).status).toBe(200);
  });

  it("el administrador de campus no ve a un alumno de otro campus de su escuela", async () => {
    expect((await api("AC", "GET", `/api/students/${alumnoB}/estado-cuenta`)).status).toBe(403);
  });

  it("el administrador de campus no ve a un alumno de otra escuela", async () => {
    expect((await api("AC", "GET", `/api/students/${alumnoC}/estado-cuenta`)).status).toBe(403);
  });

  it("la administración general ve alumnos de cualquier campus de su escuela, no de otra", async () => {
    expect((await api("AG", "GET", `/api/students/${alumnoA}/estado-cuenta`)).status).toBe(200);
    expect((await api("AG", "GET", `/api/students/${alumnoB}/estado-cuenta`)).status).toBe(200);
    expect((await api("AG", "GET", `/api/students/${alumnoC}/estado-cuenta`)).status).toBe(403);
  });
});

describe("AU-03: balance de una familia", () => {
  it("el administrador de campus ve a una familia de su campus", async () => {
    expect((await api("AC", "GET", `/api/family/${familiaA}/balance`)).status).toBe(200);
  });

  it("el administrador de campus no ve a una familia de otro campus de su escuela", async () => {
    const r = await api("AC", "GET", `/api/family/${familiaB}/balance`);
    expect([403, 404]).toContain(r.status);
  });

  it("el administrador de campus no ve a una familia de otra escuela", async () => {
    const r = await api("AC", "GET", `/api/family/${familiaC}/balance`);
    expect([403, 404]).toContain(r.status);
  });

  it("la administración general ve familias de cualquier campus de su escuela, no de otra", async () => {
    expect((await api("AG", "GET", `/api/family/${familiaA}/balance`)).status).toBe(200);
    expect((await api("AG", "GET", `/api/family/${familiaB}/balance`)).status).toBe(200);
    expect([403, 404]).toContain((await api("AG", "GET", `/api/family/${familiaC}/balance`)).status);
  });
});
