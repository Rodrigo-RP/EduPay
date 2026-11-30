/**
 * TESTS — Validaciones y errores 500 (paquete P9: Q-19, Q-23 a Q-28, Q-30, Q-48, Q-50 y Q-61)
 *
 * IV-01: alta de alumno con CURP o status inválidos responde 400; con CURP válida la guarda en mayúsculas.
 * IV-02: conceptos: sin nombre 400; editar sin `iva` lo conserva; monto inválido 400.
 * IV-03: productos: PATCH sin `activo` booleano 400.
 * IV-04: información institucional: RFC o correo inválidos 400.
 * IV-05: fechas de vencimiento: día fuera de rango, sin meses o con meses inválidos 400; segunda regla activa del mismo mes 409.
 * IV-06: periodos de vencimiento con cuerpo vacío 400.
 * IV-07: calendario: sin título o con fecha inválida 400; completar un evento inexistente 404; uno propio 200.
 * IV-08: búsqueda global: byte nulo no da 500 y los comodines % y _ se toman literalmente.
 * IV-09: historial de ligas con id no numérico 400.
 * IV-10: importar un archivo .txt responde 400.
 * IV-11: el teléfono del perfil del tutor se refleja en `celular`.
 *
 * Requiere el servidor en localhost:5000, como el resto de pruebas de este directorio.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { pool } from "../db";
import jwt from "../test-support/session-jwt";
import { JWT_SECRET } from "../routes/shared";

const BASE = "http://localhost:5000";
const ts = Date.now();
let tenantId: number, campusId: number, userId: number, conceptId: number, studentId: number, guardianId: number;
let token: string, guardianToken: string;

async function api(method: "GET" | "POST" | "PUT" | "PATCH", path: string, body?: object, tk = token) {
  const r = await fetch(`${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${tk}` },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}

beforeAll(async () => {
  tenantId = (await pool.query(`INSERT INTO tenants (nombre_legal, rfc) VALUES ($1,$2) RETURNING id`, [`IV Tenant ${ts}`, `IV${ts}`.slice(0, 13)])).rows[0].id;
  campusId = (await pool.query(`INSERT INTO campuses (nombre, tenant_id) VALUES ($1,$2) RETURNING id`, [`Campus IV ${ts}`, tenantId])).rows[0].id;
  userId = (await pool.query(
    `INSERT INTO users (tenant_id, campus_id, name, email, password_hash, role)
     VALUES ($1,$2,'IV Admin',$3,'$2b$10$fakehashfortestonly000000000000000','administrador_campus') RETURNING id`,
    [tenantId, campusId, `iv-${ts}@test.com`])).rows[0].id;
  token = jwt.sign({ id: userId, email: `iv-${ts}@test.com`, role: "administrador_campus", campus_id: campusId, tenant_id: tenantId }, JWT_SECRET, { expiresIn: "1h" });
  conceptId = (await pool.query(
    `INSERT INTO concepts (tenant_id, campus_id, nombre, tipo, periodicidad, monto_centavos, iva)
     VALUES ($1,$2,'Colegiatura IV','colegiatura','mensual',100000,true) RETURNING id`, [tenantId, campusId])).rows[0].id;
  studentId = (await pool.query(
    `INSERT INTO students (tenant_id, campus_id, nombres, apellido_paterno, nombre_completo, nivel_escolar, grado, grupo, id_referencia, status)
     VALUES ($1,$2,'Zuleyma','Buscable',$3,'Primaria','3°','A',$4,'activo') RETURNING id`, [tenantId, campusId, `Zuleyma Buscable ${ts}`, `IV-${ts}`])).rows[0].id;
  guardianId = (await pool.query(
    `INSERT INTO guardians (tenant_id, campus_id, nombre_completo, email, password_hash, celular) VALUES ($1,$2,'IV Tutor',$3,'x','+520000000000') RETURNING id`,
    [tenantId, campusId, `iv-tutor-${ts}@test.com`])).rows[0].id;
  guardianToken = jwt.sign({ id: guardianId, email: `iv-tutor-${ts}@test.com`, campus_id: campusId, tenant_id: tenantId, type: "guardian" }, JWT_SECRET, { expiresIn: "1h" });
});
afterAll(async () => {
  await pool.query(`DELETE FROM financial_events WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM payment_due_dates WHERE campus_id = $1`, [campusId]);
  await pool.query(`DELETE FROM products WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM institutional_info WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM concepts WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM students WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM guardians WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM users WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM campuses WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM tenants WHERE id = $1`, [tenantId]);
});

describe("Alumnos y conceptos", () => {
  it("IV-01: CURP y status inválidos se rechazan; una CURP válida se guarda en mayúsculas", async () => {
    const base = { nombres: "IV Val", apellido_paterno: "Prueba", nivel_escolar: "Primaria", grado: "1", grupo: "A" };
    expect((await api("POST", "/api/admin/students", { ...base, curp: "XXX" })).status).toBe(400);
    expect((await api("POST", "/api/admin/students", { ...base, status: "zzz-no-valido" })).status).toBe(400);
    const ok = await api("POST", "/api/admin/students", { ...base, nombres: "IV Ok", curp: "gomc010101hdfrrna1", status: "Activo" });
    expect(ok.status).toBe(201);
    expect(ok.body.curp).toBe("GOMC010101HDFRRNA1");
    expect(ok.body.status).toBe("activo");
  });

  it("IV-02: concepto sin nombre 400; editar sin iva lo conserva; monto inválido 400", async () => {
    expect((await api("POST", "/api/concepts", { tipo: "extra", periodicidad: "anual", monto_centavos: 100 })).status).toBe(400);
    expect((await api("POST", "/api/concepts", { nombre: "IV monto", tipo: "extra", periodicidad: "anual", monto_centavos: -5 })).status).toBe(400);
    const edit = await api("PUT", `/api/concepts/${conceptId}`, { nombre: "Colegiatura IV editada", monto_centavos: 120000 });
    expect(edit.status).toBe(200);
    const row = (await pool.query(`SELECT nombre, monto_centavos, iva FROM concepts WHERE id = $1`, [conceptId])).rows[0];
    expect(row.iva).toBe(true);
    expect(row.nombre).toBe("Colegiatura IV editada");
    expect(Number(row.monto_centavos)).toBe(120000);
    expect((await api("PUT", `/api/concepts/${conceptId}`, { monto_centavos: "abc" })).status).toBe(400);
    expect((await api("PUT", `/api/concepts/${conceptId}`, {})).status).toBe(400);
  });

  it("IV-03: PATCH de producto sin activo booleano responde 400", async () => {
    const p = (await pool.query(
      `INSERT INTO products (campus_id, tenant_id, codigo, nombre, categoria, precio_primaria) VALUES ($1,$2,$3,'Libro IV','LIBROS',15000) RETURNING id`,
      [campusId, tenantId, `IV-${ts}`])).rows[0].id;
    expect((await api("PATCH", `/api/products/${p}`, { nombre: "otro" })).status).toBe(400);
    expect((await api("PATCH", `/api/products/${p}`, { activo: "si" })).status).toBe(400);
    expect((await api("PATCH", `/api/products/${p}`, { activo: false })).status).toBe(200);
  });
});

describe("Configuración", () => {
  it("IV-04: RFC o correo institucional inválidos responden 400", async () => {
    expect((await api("POST", "/api/institutional-info", { nombre_legal: "Instituto IV", rfc: "123" })).status).toBe(400);
    expect((await api("POST", "/api/institutional-info", { nombre_legal: "Instituto IV", rfc: "XAXX010101000", email_institucional: "no-es-correo" })).status).toBe(400);
    expect((await api("POST", "/api/institutional-info", { nombre_legal: "Instituto IV", rfc: "XAXX010101000", email_institucional: "iv@example.test" })).status).toBeLessThan(300);
  });

  it("IV-05: fechas de vencimiento: rangos, meses y regla repetida", async () => {
    const alta = (data: object) => api("POST", "/api/payment-config/due-dates-complete", { concepto_id: conceptId, ...data });
    expect((await alta({ dia_vencimiento: 45, meses_aplicacion: ["enero"] })).status).toBe(400);
    expect((await alta({ dia_vencimiento: 0, meses_aplicacion: ["enero"] })).status).toBe(400);
    expect((await alta({ dia_vencimiento: 10 })).status).toBe(400);
    expect((await alta({ dia_vencimiento: 10, meses_aplicacion: [] })).status).toBe(400);
    expect((await alta({ dia_vencimiento: 10, meses_aplicacion: ["marzo", "marzo"] })).status).toBe(400);
    expect((await alta({ dia_vencimiento: 10, meses_aplicacion: ["Marzo"] })).status).toBe(400);
    expect((await alta({ dia_vencimiento: 10, meses_aplicacion: ["marzo"] })).status).toBe(201);
    expect((await alta({ dia_vencimiento: 15, meses_aplicacion: ["marzo", "abril"] })).status, "mes ya cubierto").toBe(409);
    expect((await alta({ dia_vencimiento: 15, meses_aplicacion: ["abril"] })).status, "mes libre").toBe(201);
  });

  it("IV-06: periodos de vencimiento con cuerpo vacío responden 400", async () => {
    expect((await api("POST", "/api/payment-config/due-date-periods", {})).status).toBe(400);
  });

  it("IV-07: calendario: título y fecha obligatorios; completar inexistente 404", async () => {
    expect((await api("POST", "/api/calendario/eventos", { fecha: "2026-12-01" })).status).toBe(400);
    expect((await api("POST", "/api/calendario/eventos", { titulo: "Evento IV", fecha: "2026-02-31" })).status).toBe(400);
    const ok = await api("POST", "/api/calendario/eventos", { titulo: "Evento IV", fecha: "2026-12-01" });
    expect(ok.status).toBe(200);
    expect((await api("POST", `/api/calendario/eventos/${ok.body.id}/completar`, {})).status).toBe(200);
    expect((await api("POST", `/api/calendario/eventos/999999999/completar`, {})).status).toBe(404);
    expect((await api("POST", `/api/calendario/eventos/abc/completar`, {})).status).toBe(400);
  });
});

describe("Búsqueda, ligas, archivos y perfil", () => {
  it("IV-08: byte nulo sin 500; comodines literales; la búsqueda normal sigue funcionando", async () => {
    expect((await api("GET", `/api/search?q=abc%00def`)).status).toBe(200);
    const normal = await api("GET", `/api/search?q=Zuleyma`);
    expect(normal.status).toBe(200);
    expect(normal.body.alumnos.map((a: any) => a.id)).toContain(studentId);
    for (const q of ["%%%", "___", "%25%25%25"]) {
      const r = await api("GET", `/api/search?q=${encodeURIComponent(q)}`);
      expect(r.status, q).toBe(200);
      expect(r.body.alumnos, `comodines "${q}" no deben listar alumnos`).toHaveLength(0);
    }
  });

  it("IV-09: historial de ligas con id no numérico responde 400", async () => {
    expect((await api("GET", "/api/admin/magic-link/history/abc")).status).toBe(400);
  });

  it("IV-10: importar un archivo .txt responde 400 y no 500", async () => {
    const form = new FormData();
    form.append("file", new Blob(["hola"], { type: "text/plain" }), "a.txt");
    const r = await fetch(`${BASE}/api/import/data/estudiantes/estudiantes`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form });
    expect(r.status).toBe(400);
    // Tras un error del cliente el servidor no debe cerrar la conexión: la siguiente petición responde normal.
    expect((await api("GET", "/api/search?q=Zuleyma")).status).toBe(200);
    expect((await api("GET", "/api/search?q=Zuleyma")).status).toBe(200);
  });

  it("IV-11: el teléfono del perfil del tutor se refleja en celular", async () => {
    const put = await api("PUT", "/api/guardian/profile", { telefono: "5599998888" }, guardianToken);
    expect(put.status).toBe(200);
    const get = await api("GET", "/api/guardian/profile", undefined, guardianToken);
    expect(get.body.celular).toBe("5599998888");
    expect((await api("PUT", "/api/guardian/profile", { telefono: "1".repeat(21) }, guardianToken)).status).toBe(400);
  });
});
