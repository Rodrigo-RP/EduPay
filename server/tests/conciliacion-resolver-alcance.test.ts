/**
 * TESTS — Alcance del resolver de excepciones de conciliación (auditoría de consultas SQL, dic-2026)
 *
 * CR-01: POST /api/conciliacion/excepciones/:id/resolver responde igual (404 "Transacción no encontrada") para una
 *        transacción inexistente, de otro campus de la misma escuela y de otra escuela. Antes respondía 403 con
 *        "no pertenece a tu campus" a las que existían, lo que permitía sondear ids ajenos, y las bloqueaba con
 *        FOR UPDATE. La transacción ajena queda intacta (pendiente, sin pago).
 * CR-02: la transacción propia se sigue pudiendo descartar con motivo (la corrección no rompe el flujo legítimo).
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
let adminA: number, tokenA: string;
let txPropia: number, txOtroCampus: number, txOtraEscuela: number;

async function mkTx(tenant: number, campus: number, tag: string) {
  return (await pool.query(
    `INSERT INTO bank_transactions (campus_id, tenant_id, fecha, descripcion, monto_centavos, tipo, referencia, estado_conciliacion)
     VALUES ($1,$2,CURRENT_DATE,$3,150000,'credito',$4,'pendiente') RETURNING id`,
    [campus, tenant, `CR ${tag} ficticia`, `CR-${tag}-${ts}`])).rows[0].id as number;
}
const resolver = async (id: number, body: object) => {
  const r = await fetch(`${BASE}/api/conciliacion/excepciones/${id}/resolver`, {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenA}` }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => ({})) as any };
};
const estado = async (id: number) =>
  (await pool.query(`SELECT estado_conciliacion, payment_id FROM bank_transactions WHERE id = $1`, [id])).rows[0];

beforeAll(async () => {
  t1 = (await pool.query(`INSERT INTO tenants (nombre_legal, rfc) VALUES ($1,$2) RETURNING id`, [`CR T1 ${ts}`, `CR1${ts}`.slice(0, 13)])).rows[0].id;
  t2 = (await pool.query(`INSERT INTO tenants (nombre_legal, rfc) VALUES ($1,$2) RETURNING id`, [`CR T2 ${ts}`, `CR2${ts}`.slice(0, 13)])).rows[0].id;
  campusA = (await pool.query(`INSERT INTO campuses (nombre, tenant_id) VALUES ($1,$2) RETURNING id`, [`CR A ${ts}`, t1])).rows[0].id;
  campusB = (await pool.query(`INSERT INTO campuses (nombre, tenant_id) VALUES ($1,$2) RETURNING id`, [`CR B ${ts}`, t1])).rows[0].id;
  campusC = (await pool.query(`INSERT INTO campuses (nombre, tenant_id) VALUES ($1,$2) RETURNING id`, [`CR C ${ts}`, t2])).rows[0].id;
  adminA = (await pool.query(
    `INSERT INTO users (tenant_id, campus_id, name, email, password_hash, role, is_active) VALUES ($1,$2,'CR admin',$3,$4,'administrador_campus',true) RETURNING id`,
    [t1, campusA, `cr-admin-${ts}@test.com`, HASH])).rows[0].id;
  tokenA = jwt.sign({ id: adminA, email: `cr-admin-${ts}@test.com`, role: "administrador_campus", campus_id: campusA, tenant_id: t1, password_version: 0 },
    JWT_SECRET, { expiresIn: "1h" });
  txPropia = await mkTx(t1, campusA, "propia");
  txOtroCampus = await mkTx(t1, campusB, "otro-campus");
  txOtraEscuela = await mkTx(t2, campusC, "otra-escuela");
});
afterAll(async () => {
  await pool.query(`DELETE FROM audit_log WHERE tenant_id IN ($1,$2)`, [t1, t2]);
  await pool.query(`DELETE FROM acciones_seguimiento WHERE tenant_id IN ($1,$2)`, [t1, t2]);
  await pool.query(`DELETE FROM bank_transactions WHERE tenant_id IN ($1,$2)`, [t1, t2]);
  await pool.query(`DELETE FROM users WHERE tenant_id IN ($1,$2)`, [t1, t2]);
  await pool.query(`DELETE FROM campuses WHERE tenant_id IN ($1,$2)`, [t1, t2]);
  await pool.query(`DELETE FROM tenants WHERE id IN ($1,$2)`, [t1, t2]);
});

describe("Resolver excepciones de conciliación: alcance por campus y escuela", () => {
  it("CR-01: inexistente, de otro campus y de otra escuela responden lo mismo y no se tocan", async () => {
    const inexistente = await resolver(2_000_000_000, { accion: "ignorar", nota: "sondeo" });
    const otroCampus = await resolver(txOtroCampus, { accion: "ignorar", nota: "sondeo" });
    const otraEscuela = await resolver(txOtraEscuela, { accion: "ignorar", nota: "sondeo" });
    expect(inexistente.status).toBe(404);
    expect(otroCampus.status).toBe(404);
    expect(otraEscuela.status).toBe(404);
    expect(otroCampus.body.message).toBe(inexistente.body.message);
    expect(otraEscuela.body.message).toBe(inexistente.body.message);
    expect((await estado(txOtroCampus)).estado_conciliacion).toBe("pendiente");
    expect((await estado(txOtraEscuela)).estado_conciliacion).toBe("pendiente");
  });

  it("CR-02: la transacción propia se descarta con motivo", async () => {
    const r = await resolver(txPropia, { accion: "ignorar", motivo: "No es un pago escolar ficticio" });
    expect(r.status).toBe(200);
    expect((await estado(txPropia)).estado_conciliacion).toBe("ignorado");
  });
});
