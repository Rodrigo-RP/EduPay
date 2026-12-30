/**
 * TESTS — Alcance y permisos (paquete P6 segunda parte y Q-06 de P7)
 *
 * AS-01: un administrador de campus solo opera su campus (Q-08, Q-45): las rutas con :campusId responden 403 para otro campus de
 *        su escuela y para otra escuela; la administración general sí cruza campus de su escuela, no de otra.
 * AS-02: exportar exige también el permiso de consulta del reporte (Q-58).
 * AS-03: custom_permissions: solo se otorga lo que el otorgante ya tiene (Q-04).
 * AS-04: superadmin sin escuela (Q-06): 2FA, perfil, crear usuario indicando escuela y campus, y restablecer contraseña.
 *
 * Requiere el servidor en localhost:5000, como el resto de pruebas de este directorio.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { pool } from "../db";
import jwt from "../test-support/session-jwt";
import { JWT_SECRET } from "../routes/shared";

const BASE = "http://localhost:5000";
const ts = Date.now();
const HASH = "$2b$10$fakehashfortestonly000000000000000";
let t1: number, t2: number, campusA: number, campusB: number, campusC: number;
let acA: number, agA: number, adA: number, saId: number, victimId: number;
const tk = {} as Record<"AC" | "AG" | "AD" | "SA", string>;

async function api(who: keyof typeof tk, method: "GET" | "POST" | "PUT", path: string, body?: object) {
  const r = await fetch(`${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${tk[who]}` },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}
async function mkUser(tenant: number | null, campus: number | null, role: string, tag: string, superAdmin = false) {
  return (await pool.query(
    `INSERT INTO users (tenant_id, campus_id, name, email, password_hash, role, is_super_admin) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
    [tenant, campus, `AS ${tag}`, `as-${tag}-${ts}@test.com`, HASH, role, superAdmin])).rows[0].id as number;
}
const sign = (id: number, tag: string, role: string, campus: number | null, tenant: number | null, superAdmin = false) =>
  jwt.sign({ id, email: `as-${tag}-${ts}@test.com`, role, campus_id: campus, tenant_id: tenant, is_super_admin: superAdmin, password_version: 0 }, JWT_SECRET, { expiresIn: "1h" });

beforeAll(async () => {
  t1 = (await pool.query(`INSERT INTO tenants (nombre_legal, rfc) VALUES ($1,$2) RETURNING id`, [`AS T1 ${ts}`, `AS1${ts}`.slice(0, 13)])).rows[0].id;
  t2 = (await pool.query(`INSERT INTO tenants (nombre_legal, rfc) VALUES ($1,$2) RETURNING id`, [`AS T2 ${ts}`, `AS2${ts}`.slice(0, 13)])).rows[0].id;
  campusA = (await pool.query(`INSERT INTO campuses (nombre, tenant_id) VALUES ($1,$2) RETURNING id`, [`A ${ts}`, t1])).rows[0].id;
  campusB = (await pool.query(`INSERT INTO campuses (nombre, tenant_id) VALUES ($1,$2) RETURNING id`, [`B ${ts}`, t1])).rows[0].id;
  campusC = (await pool.query(`INSERT INTO campuses (nombre, tenant_id) VALUES ($1,$2) RETURNING id`, [`C ${ts}`, t2])).rows[0].id;
  acA = await mkUser(t1, campusA, "administrador_campus", "ac");
  agA = await mkUser(t1, campusA, "administrador_general", "ag");
  adA = await mkUser(t1, campusA, "admisiones", "ad");
  victimId = await mkUser(t1, campusA, "asistente", "victima");
  saId = await mkUser(null, null, "super_admin", "sa", true);
  tk.AC = sign(acA, "ac", "administrador_campus", campusA, t1);
  tk.AG = sign(agA, "ag", "administrador_general", campusA, t1);
  tk.AD = sign(adA, "ad", "admisiones", campusA, t1);
  tk.SA = sign(saId, "sa", "super_admin", null, null, true);
});
afterAll(async () => {
  await pool.query(`DELETE FROM users WHERE tenant_id = ANY($1::int[]) OR id = $2`, [[t1, t2], saId]);
  await pool.query(`DELETE FROM campuses WHERE tenant_id = ANY($1::int[])`, [[t1, t2]]);
  await pool.query(`DELETE FROM tenants WHERE id = ANY($1::int[])`, [[t1, t2]]);
});

// El Centro de Comandos ya no recibe campus en la URL (GET /api/dashboard/comandos toma el de la sesión): su alcance por escuela
// y campus se prueba en comandos-tareas.test.ts (CMT-03 y CMT-05).
const GET_BY_CAMPUS = (id: number) => [
  `/api/admin/dashboard/${id}`, `/api/admin/students/${id}`, `/api/admin/guardians/${id}`, `/api/admin/concepts/${id}`,
  `/api/planes-pago/${id}`, `/api/calendario/eventos/${id}`, `/api/riesgo/semaforo/${id}`,
  `/api/conciliacion/transacciones/${id}`,
];

describe("Alcance por campus", () => {
  it("AS-01: el administrador de campus solo opera su campus", async () => {
    for (const path of GET_BY_CAMPUS(campusB)) expect((await api("AC", "GET", path)).status, `AC en ${path}`).toBe(403);
    for (const path of GET_BY_CAMPUS(campusC)) expect((await api("AC", "GET", path)).status, `AC en ${path} (otra escuela)`).toBe(403);
    expect((await api("AC", "POST", `/api/conciliacion/auto-match/${campusB}`, {})).status, "auto-match ajeno").toBe(403);
    for (const path of GET_BY_CAMPUS(campusA)) expect((await api("AC", "GET", path)).status, `AC en ${path} (propio)`).not.toBe(403);
  });

  it("AS-01: la administración general cruza campus de su escuela, no de otra", async () => {
    for (const path of GET_BY_CAMPUS(campusB)) expect((await api("AG", "GET", path)).status, `AG en ${path}`).not.toBe(403);
    for (const path of GET_BY_CAMPUS(campusC)) expect((await api("AG", "GET", path)).status, `AG en ${path} (otra escuela)`).toBe(403);
  });
});

describe("Exportar y consultar", () => {
  it("AS-02: admisiones no exporta consejo, contable ni riesgo; administración general no exporta el de admisiones", async () => {
    for (const reporte of ["consejo", "contable", "riesgo"]) {
      expect((await api("AD", "POST", `/api/reportes/${reporte}/exportar`, { formato: "excel" })).status, `AD exporta ${reporte}`).toBe(403);
    }
    expect((await api("AG", "POST", "/api/reportes/admisiones/exportar", { formato: "excel" })).status, "AG exporta admisiones").toBe(403);
    expect((await api("AC", "POST", "/api/reportes/admisiones/exportar", { formato: "excel" })).status, "AC sí puede exportar admisiones").not.toBe(403);
    expect((await api("AC", "POST", "/api/reportes/consejo/exportar", { formato: "excel" })).status, "AC exporta consejo").not.toBe(403);
  });
});

describe("Permisos personalizados", () => {
  const nuevo = (tag: string, custom: unknown) => ({
    name: `AS ${tag}`, email: `as-nuevo-${tag}-${ts}@test.com`, password_hash: "Contrasena-Nueva-12", role: "asistente", custom_permissions: custom,
  });
  it("AS-03: un administrador de campus no otorga permisos que no tiene", async () => {
    expect((await api("AC", "POST", "/api/users", nuevo("s1", ["system.configure"]))).status).toBe(403);
    expect((await api("AC", "POST", "/api/users", nuevo("s2", ["security.configure"]))).status).toBe(403);
    expect((await api("AC", "POST", "/api/users", nuevo("s3", ["reports.export", "system.configure"]))).status).toBe(403);
    expect((await api("AC", "POST", "/api/users", nuevo("f1", "system.configure"))).status).toBe(400);
    expect((await api("AC", "POST", "/api/users", nuevo("f2", ["no es permiso"]))).status).toBe(400);
    const ok = await api("AC", "POST", "/api/users", nuevo("ok", ["reports.export"]));
    expect(ok.status).toBe(201);
  });
  it("AS-03: tampoco por edición; la administración general sí puede otorgar lo que tiene", async () => {
    expect((await api("AC", "PUT", `/api/users/${victimId}`, { custom_permissions: ["system.configure"] })).status).toBe(403);
    expect((await api("AG", "PUT", `/api/users/${victimId}`, { custom_permissions: ["system.configure"] })).status).toBe(200);
    const fila = (await pool.query(`SELECT custom_permissions FROM users WHERE id = $1`, [victimId])).rows[0];
    expect(fila.custom_permissions).toEqual(["system.configure"]);
  });
});

describe("Superadmin sin escuela", () => {
  it("AS-04: puede configurar el 2FA y editar su perfil", async () => {
    expect((await api("SA", "POST", "/api/auth/2fa/setup")).status).toBe(200);
    expect((await api("SA", "GET", "/api/profile")).status).toBe(200);
    expect((await api("SA", "PUT", "/api/profile", { name: "AS Superadmin" })).status).toBe(200);
  });
  it("AS-04: crea usuarios indicando escuela y campus, y restablece contraseñas de cualquier escuela", async () => {
    const datos = (extra: object) => ({ name: "AS Creado", email: `as-creado-${Math.random().toString(36).slice(2)}-${ts}@test.com`, password_hash: "Contrasena-Nueva-12", role: "administrador_general", ...extra });
    expect((await api("SA", "POST", "/api/super-admin/create-user", datos({}))).status, "sin escuela ni campus").toBe(400);
    expect((await api("SA", "POST", "/api/super-admin/create-user", datos({ tenant_id: t1, campus_id: campusC }))).status, "campus de otra escuela").toBe(404);
    const ok = await api("SA", "POST", "/api/super-admin/create-user", datos({ tenant_id: t1, campus_id: campusB }));
    expect(ok.status).toBe(200);
    const fila = (await pool.query(`SELECT tenant_id, campus_id, role FROM users WHERE id = $1`, [ok.body.user.id])).rows[0];
    expect(fila).toEqual({ tenant_id: t1, campus_id: campusB, role: "administrador_general" });
    expect((await api("SA", "POST", "/api/super-admin/create-user", datos({ tenant_id: t1, campus_id: campusB, password_hash: "x" }))).status, "contraseña corta").toBe(400);
    const reset = await api("SA", "POST", "/api/super-admin/reset-password", { userId: victimId, newPassword: "Contrasena-Reset-123" });
    expect(reset.status).toBe(200);
  });
});
