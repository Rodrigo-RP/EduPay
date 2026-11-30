/**
 * TESTS — Guardas de permiso por módulo (paquete P6, parte sin decisión de producto: Q-07, Q-10, Q-17 y Q-29)
 *
 * MG-01: lecturas financieras (cuentas por cobrar, caja, dashboard contable y excepciones bancarias) solo con receivables.read: asistente y admisiones reciben 403; auxiliar contable, contador, administración y
 *        superadmin reciben 200.
 * MG-02: /api/admin/charges (charges.read), /api/admin/dashboard (dashboard.read) y /api/crm/prospects (crm.read).
 * MG-03: reglas de pago: leer pide settings.read y crear pide settings.configure; el asistente recibe 403 en ambas.
 * MG-04: asistente: módulos y diagnóstico responden 403, también con autoFixConfirmed; administrador de campus puede diagnosticar,
 *        pero el contador (sin settings) no.
 *
 * Requiere el servidor en localhost:5000, como el resto de pruebas de este directorio.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { pool } from "../db";
import jwt from "../test-support/session-jwt";
import { JWT_SECRET } from "../routes/shared";

const BASE = "http://localhost:5000";
const ts = Date.now();
const ROLES = {
  SA: "super_admin",
  AG: "administrador_general",
  AC: "administrador_campus",
  CG: "contador_general",
  AX: "auxiliar_contable",
  AD: "admisiones",
  AS: "asistente",
} as const;
type Key = keyof typeof ROLES;
let tenantId: number, campusId: number;
const tokens = {} as Record<Key, string>;
const userIds: number[] = [];

async function call(key: Key, method: "GET" | "POST", path: string, body?: object) {
  const r = await fetch(`${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokens[key]}` },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return r.status;
}

beforeAll(async () => {
  tenantId = (await pool.query(`INSERT INTO tenants (nombre_legal, rfc) VALUES ($1,$2) RETURNING id`, [`MG Tenant ${ts}`, `MG${ts}`.slice(0, 13)])).rows[0].id;
  campusId = (await pool.query(`INSERT INTO campuses (nombre, tenant_id) VALUES ($1,$2) RETURNING id`, [`Campus MG ${ts}`, tenantId])).rows[0].id;
  for (const key of Object.keys(ROLES) as Key[]) {
    const email = `mg-${key.toLowerCase()}-${ts}@test.com`;
    const id = (await pool.query(
      `INSERT INTO users (tenant_id, campus_id, name, email, password_hash, role)
       VALUES ($1,$2,$3,$4,'$2b$10$fakehashfortestonly000000000000000',$5) RETURNING id`,
      [tenantId, campusId, `MG ${key}`, email, ROLES[key]])).rows[0].id;
    userIds.push(id);
    tokens[key] = jwt.sign({ id, email, role: ROLES[key], campus_id: campusId, tenant_id: tenantId }, JWT_SECRET, { expiresIn: "1h" });
  }
});
afterAll(async () => {
  await pool.query(`DELETE FROM payment_rules WHERE campus_id = $1`, [campusId]);
  await pool.query(`DELETE FROM crm_prospects WHERE campus_id = $1`, [campusId]);
  await pool.query(`DELETE FROM users WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM campuses WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM tenants WHERE id = $1`, [tenantId]);
});

const allowed = (keys: Key[]) => (key: Key) => keys.includes(key);
const MATRIX: Array<{ id: string; path: string; allow: Key[] }> = [
  { id: "MG-01 receivables", path: "/api/receivables", allow: ["SA", "AG", "AC", "CG", "AX"] },
  { id: "MG-01 caja", path: "/api/caja", allow: ["SA", "AG", "AC", "CG", "AX"] },
  { id: "MG-01 dashboard contador", path: "/api/dashboard/contador", allow: ["SA", "AG", "AC", "CG", "AX"] },
  { id: "MG-01 excepciones", path: "/api/conciliacion/excepciones", allow: ["SA", "AG", "AC", "CG", "AX"] },
  { id: "MG-01 excepciones/count", path: "/api/conciliacion/excepciones/count", allow: ["SA", "AG", "AC", "CG", "AX"] },
  { id: "MG-02 admin/charges", path: "/api/admin/charges", allow: ["SA", "AG", "AC", "CG", "AX", "AD", "AS"] },
  { id: "MG-02 admin/dashboard", path: "/api/admin/dashboard", allow: ["SA", "AG", "AC", "CG", "AX", "AS"] },
  { id: "MG-02 crm/prospects", path: "/api/crm/prospects", allow: ["SA", "AG", "AD", "AS"] },
];

describe("Lecturas con guarda por módulo", () => {
  for (const row of MATRIX) {
    it(`${row.id}: 403 para quien no tiene el permiso y respuesta de negocio para quien sí`, async () => {
      const permitido = allowed(row.allow);
      for (const key of Object.keys(ROLES) as Key[]) {
        const status = await call(key, "GET", row.path);
        if (permitido(key)) expect(status, `${key} en ${row.path}`).not.toBe(403);
        else expect(status, `${key} en ${row.path}`).toBe(403);
        expect(status, `${key} en ${row.path} no debe ser 401`).not.toBe(401);
      }
    });
  }
});

describe("Reglas de pago", () => {
  it("MG-03: el asistente no lee ni crea; administración sí", async () => {
    expect(await call("AS", "GET", "/api/payment-rules")).toBe(403);
    expect(await call("AS", "POST", "/api/payment-rules", { rule_type: "descuento", name: "MG hack" })).toBe(403);
    expect(await call("AD", "GET", "/api/payment-rules")).toBe(403);
    expect(await call("AC", "GET", "/api/payment-rules")).toBe(200);
    expect((await pool.query(`SELECT count(*)::int AS n FROM payment_rules WHERE campus_id = $1 AND name = 'MG hack'`, [campusId])).rows[0].n).toBe(0);
  });
});

describe("Diagnóstico del asistente", () => {
  it("MG-04: el asistente no lista módulos ni diagnostica, tampoco con reparación automática", async () => {
    expect(await call("AS", "GET", "/api/assistant/modules")).toBe(403);
    expect(await call("AS", "POST", "/api/assistant/diagnose", { module: "students", autoFixConfirmed: false })).toBe(403);
    expect(await call("AS", "POST", "/api/assistant/diagnose", { module: "students", autoFixConfirmed: true })).toBe(403);
    expect(await call("AD", "GET", "/api/assistant/modules")).toBe(403);
    expect(await call("CG", "GET", "/api/assistant/modules")).toBe(403);
  });
  it("MG-04: el administrador de campus sí lista módulos", async () => {
    expect(await call("AC", "GET", "/api/assistant/modules")).toBe(200);
    expect(await call("SA", "GET", "/api/assistant/modules")).toBe(200);
  });
});
