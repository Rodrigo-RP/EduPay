/**
 * TESTS — Un cambio de rol o de estado corta las sesiones anteriores del usuario (auditoría de consultas SQL, dic-2026)
 *
 * El rol, el campus y la escuela viajan firmados en el JWT. authenticateToken solo relee de la base si el usuario sigue
 * activo, sus permisos personalizados y la versión de contraseña (password_changed_at). Por eso cada cambio de rol o de
 * estado hecho por la API debe subir password_changed_at: así el token anterior deja de servir de inmediato en lugar de
 * seguir vigente hasta 8 horas con el rol viejo.
 *
 * SR-01: cambiar el rol de un usuario por PUT /api/users/:id invalida el token anterior (401 SESSION_INVALIDATED); el
 *        token emitido después sigue sirviendo.
 * SR-02: desactivar al usuario invalida el token anterior.
 * SR-03: editar solo datos básicos (nombre) no cierra la sesión del usuario.
 * SR-04: un cambio de rol hecho por el propio usuario sobre sí mismo se niega y su sesión sigue intacta.
 *
 * Requiere el servidor en localhost:5000 y una base desechable marcada edupay:test, como el resto de este directorio.
 * Datos ficticios únicamente.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { pool } from "../db";
import jwt from "jsonwebtoken";
import { JWT_SECRET } from "../routes/shared";
import { passwordVersion } from "../lib/session-version";

const BASE = "http://localhost:5000";
const ts = Date.now();
const HASH = "$2b$10$fakehashfortestonly000000000000000";

let tenantId: number, campusId: number, actorId: number;
const objetivos: number[] = [];

async function mkUser(role: string, tag: string) {
  return (await pool.query(
    `INSERT INTO users (tenant_id, campus_id, name, email, password_hash, role, is_active) VALUES ($1,$2,$3,$4,$5,$6,true) RETURNING id`,
    [tenantId, campusId, `SR ${tag}`, `sr-${tag}-${ts}@test.com`, HASH, role])).rows[0].id as number;
}
/** Token con la versión de contraseña que la base tiene hoy, como el que emitiría un login. */
async function tokenDe(id: number, role: string) {
  const changed = (await pool.query(`SELECT password_changed_at FROM users WHERE id = $1`, [id])).rows[0].password_changed_at;
  return jwt.sign(
    { id, email: `sr-${id}@test.com`, role, campus_id: campusId, tenant_id: tenantId, type: "user",
      password_version: passwordVersion(changed), twofa_verified: true, session_started_at: Math.floor(Date.now() / 1000) },
    JWT_SECRET, { expiresIn: "1h" });
}
const sonda = (token: string) => fetch(`${BASE}/api/auth/user`, { headers: { Authorization: `Bearer ${token}` } });
const editar = (token: string, id: number, body: object) => fetch(`${BASE}/api/users/${id}`, {
  method: "PUT", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });

beforeAll(async () => {
  tenantId = (await pool.query(`INSERT INTO tenants (nombre_legal, rfc) VALUES ($1,$2) RETURNING id`, [`SR T ${ts}`, `SR${ts}`.slice(0, 13)])).rows[0].id;
  campusId = (await pool.query(`INSERT INTO campuses (nombre, tenant_id) VALUES ($1,$2) RETURNING id`, [`SR campus ${ts}`, tenantId])).rows[0].id;
  actorId = await mkUser("administrador_general", "actor");
});
afterAll(async () => {
  await pool.query(`DELETE FROM users WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM campuses WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM tenants WHERE id = $1`, [tenantId]);
});

describe("Cambio de rol o estado y sesiones anteriores", () => {
  it("SR-01: cambiar el rol invalida el token anterior y no el que se emite después", async () => {
    const id = await mkUser("asistente", "rol"); objetivos.push(id);
    const viejo = await tokenDe(id, "asistente");
    expect((await sonda(viejo)).status, "antes del cambio").toBe(200);

    const actor = await tokenDe(actorId, "administrador_general");
    const r = await editar(actor, id, { role: "admisiones" });
    expect(r.status).toBe(200);

    const tras = await sonda(viejo);
    expect(tras.status).toBe(401);
    expect(((await tras.json()) as any).code).toBe("SESSION_INVALIDATED");

    const nuevo = await tokenDe(id, "admisiones");
    expect((await sonda(nuevo)).status).toBe(200);
  });

  it("SR-02: desactivar al usuario invalida el token anterior", async () => {
    const id = await mkUser("asistente", "baja"); objetivos.push(id);
    const viejo = await tokenDe(id, "asistente");
    const actor = await tokenDe(actorId, "administrador_general");
    expect((await editar(actor, id, { is_active: false })).status).toBe(200);
    expect((await sonda(viejo)).status).toBe(401);
  });

  it("SR-03: editar solo el nombre no cierra la sesión", async () => {
    const id = await mkUser("asistente", "nombre"); objetivos.push(id);
    const viejo = await tokenDe(id, "asistente");
    const actor = await tokenDe(actorId, "administrador_general");
    expect((await editar(actor, id, { name: "SR Nombre Nuevo" })).status).toBe(200);
    expect((await sonda(viejo)).status).toBe(200);
  });

  it("SR-04: un usuario no puede cambiarse el rol a sí mismo y su sesión sigue intacta", async () => {
    const id = await mkUser("asistente", "propio"); objetivos.push(id);
    const token = await tokenDe(id, "asistente");
    const r = await editar(token, id, { role: "administrador_general" });
    expect([400, 403, 404]).toContain(r.status);
    expect((await sonda(token)).status).toBe(200);
    const rol = (await pool.query(`SELECT role FROM users WHERE id = $1`, [id])).rows[0].role;
    expect(rol).toBe("asistente");
  });
});
