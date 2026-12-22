/**
 * TESTS — Respuestas que no revelan datos de otra escuela (auditoría de consultas SQL, dic-2026)
 *
 * OE-01: PATCH /api/planes-pago/:id/cancelar responde 404 igual para un plan inexistente, de otro campus de la misma
 *        escuela y de otra escuela. Antes respondía 403 "no pertenece a este tenant/campus" a los que existían.
 * OE-02: POST /api/charges/generate con product_id responde 404 igual para un producto inexistente, de otro campus y
 *        de otra escuela. Antes respondía 403 "El producto pertenece a otro campus".
 * OE-03: el plan propio se sigue cancelando y el producto propio se sigue aceptando (no se rompe el flujo legítimo).
 *
 * Requiere el servidor en localhost:5000 y una base desechable marcada edupay:test. Datos ficticios únicamente.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { pool } from "../db";
import jwt from "../test-support/session-jwt";
import { JWT_SECRET } from "../routes/shared";

const BASE = "http://localhost:5000";
const ts = Date.now();
const HASH = "$2b$10$fakehashfortestonly000000000000000";

let t1: number, t2: number, campusA: number, campusB: number, campusC: number;
let admin: number, token: string;
let alumnoA: number, alumnoB: number, alumnoC: number;
let planPropio: number, planOtroCampus: number, planOtraEscuela: number;
let prodPropio: number, prodOtroCampus: number, prodOtraEscuela: number;

async function mkAlumno(tenant: number, campus: number, tag: string) {
  return (await pool.query(
    `INSERT INTO students (tenant_id, campus_id, nombres, apellido_paterno, nombre_completo, grado, grupo, id_referencia)
     VALUES ($1,$2,'OE','Alumno',$3,'1','A',$4) RETURNING id`, [tenant, campus, `OE Alumno ${tag} ${ts}`, `OE-${tag}-${ts}`])).rows[0].id as number;
}
async function mkPlan(tenant: number, campus: number, alumno: number) {
  return (await pool.query(
    `INSERT INTO payment_plans (tenant_id, campus_id, student_id, fecha_inicio, numero_pagos, total_adeudo_centavos, estado)
     VALUES ($1,$2,$3,CURRENT_DATE,3,300000,'activo') RETURNING id`, [tenant, campus, alumno])).rows[0].id as number;
}
async function mkProducto(tenant: number, campus: number, tag: string) {
  return (await pool.query(
    `INSERT INTO products (tenant_id, campus_id, nombre, categoria, codigo, unidad_medida, activo, precio_kinder, precio_primaria, precio_secundaria, precio_bachillerato)
     VALUES ($1,$2,$3,'uniformes',$4,'pieza',true,1000,1000,1000,1000) RETURNING id`,
    [tenant, campus, `OE Producto ${tag}`, `OE-${tag}-${ts}`])).rows[0].id as number;
}
const api = async (method: string, path: string, body: object) => {
  const r = await fetch(`${BASE}${path}`, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => ({})) as any };
};
const estadoPlan = async (id: number) => (await pool.query(`SELECT estado FROM payment_plans WHERE id = $1`, [id])).rows[0].estado as string;

beforeAll(async () => {
  t1 = (await pool.query(`INSERT INTO tenants (nombre_legal, rfc) VALUES ($1,$2) RETURNING id`, [`OE T1 ${ts}`, `OE1${ts}`.slice(0, 13)])).rows[0].id;
  t2 = (await pool.query(`INSERT INTO tenants (nombre_legal, rfc) VALUES ($1,$2) RETURNING id`, [`OE T2 ${ts}`, `OE2${ts}`.slice(0, 13)])).rows[0].id;
  campusA = (await pool.query(`INSERT INTO campuses (nombre, tenant_id) VALUES ('OE A', $1) RETURNING id`, [t1])).rows[0].id;
  campusB = (await pool.query(`INSERT INTO campuses (nombre, tenant_id) VALUES ('OE B', $1) RETURNING id`, [t1])).rows[0].id;
  campusC = (await pool.query(`INSERT INTO campuses (nombre, tenant_id) VALUES ('OE C', $1) RETURNING id`, [t2])).rows[0].id;
  admin = (await pool.query(
    `INSERT INTO users (tenant_id, campus_id, name, email, password_hash, role, is_active) VALUES ($1,$2,'OE admin',$3,$4,'administrador_campus',true) RETURNING id`,
    [t1, campusA, `oe-admin-${ts}@test.com`, HASH])).rows[0].id;
  token = jwt.sign({ id: admin, email: `oe-admin-${ts}@test.com`, role: "administrador_campus", campus_id: campusA, tenant_id: t1, password_version: 0 },
    JWT_SECRET, { expiresIn: "1h" });
  alumnoA = await mkAlumno(t1, campusA, "A"); alumnoB = await mkAlumno(t1, campusB, "B"); alumnoC = await mkAlumno(t2, campusC, "C");
  planPropio = await mkPlan(t1, campusA, alumnoA);
  planOtroCampus = await mkPlan(t1, campusB, alumnoB);
  planOtraEscuela = await mkPlan(t2, campusC, alumnoC);
  prodPropio = await mkProducto(t1, campusA, "propio");
  prodOtroCampus = await mkProducto(t1, campusB, "otro-campus");
  prodOtraEscuela = await mkProducto(t2, campusC, "otra-escuela");
});
afterAll(async () => {
  for (const t of [t1, t2]) {
    await pool.query(`DELETE FROM audit_log WHERE tenant_id = $1`, [t]);
    await pool.query(`DELETE FROM charges WHERE tenant_id = $1`, [t]);
    await pool.query(`DELETE FROM payment_plans WHERE tenant_id = $1`, [t]);
    await pool.query(`DELETE FROM products WHERE tenant_id = $1`, [t]);
    await pool.query(`DELETE FROM students WHERE tenant_id = $1`, [t]);
    await pool.query(`DELETE FROM users WHERE tenant_id = $1`, [t]);
    await pool.query(`DELETE FROM campuses WHERE tenant_id = $1`, [t]);
    await pool.query(`DELETE FROM tenants WHERE id = $1`, [t]);
  }
});

describe("Respuestas iguales para lo que no existe y lo que es de otra escuela", () => {
  it("OE-01: cancelar un plan ajeno responde como un plan inexistente y no lo toca", async () => {
    const motivo = { motivo: "Motivo de prueba de alcance OE" };
    const inexistente = await api("PATCH", `/api/planes-pago/2000000000/cancelar`, motivo);
    const otroCampus = await api("PATCH", `/api/planes-pago/${planOtroCampus}/cancelar`, motivo);
    const otraEscuela = await api("PATCH", `/api/planes-pago/${planOtraEscuela}/cancelar`, motivo);
    expect(inexistente.status).toBe(404);
    expect(otroCampus.status).toBe(404);
    expect(otraEscuela.status).toBe(404);
    expect(otroCampus.body.message).toBe(inexistente.body.message);
    expect(otraEscuela.body.message).toBe(inexistente.body.message);
    expect(await estadoPlan(planOtroCampus)).toBe("activo");
    expect(await estadoPlan(planOtraEscuela)).toBe("activo");
  });

  it("OE-02: un producto ajeno responde como un producto inexistente", async () => {
    const pedir = (id: number) => api("POST", "/api/charges/generate", { product_id: id, dry_run: true, student_id: alumnoA });
    const inexistente = await pedir(2_000_000_000);
    const otroCampus = await pedir(prodOtroCampus);
    const otraEscuela = await pedir(prodOtraEscuela);
    expect(inexistente.status).toBe(404);
    expect(otroCampus.status).toBe(404);
    expect(otraEscuela.status).toBe(404);
    expect(otroCampus.body.message).toBe(inexistente.body.message);
    expect(otraEscuela.body.message).toBe(inexistente.body.message);
  });

  it("OE-03: el plan propio se cancela y el producto propio no se rechaza como ajeno", async () => {
    const r = await api("PATCH", `/api/planes-pago/${planPropio}/cancelar`, { motivo: "Cancelación propia de prueba OE" });
    expect(r.status).toBe(200);
    expect(await estadoPlan(planPropio)).toBe("cancelado");
    const p = await api("POST", "/api/charges/generate", { product_id: prodPropio, dry_run: true, student_id: alumnoA });
    expect(p.body.message ?? "").not.toMatch(/Producto no encontrado|pertenece a otro campus/i);
  });
});
