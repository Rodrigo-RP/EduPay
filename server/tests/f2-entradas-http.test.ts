/**
 * TESTS — Fase 2 de la ruta a producción: entradas inválidas en caja, conceptos y calendarios (F2-01, F2-02 y F2-03).
 *
 * F2H-01: POST /api/caja/transferencia-manual — una captura válida se registra; repetir fecha, monto y referencia responde
 *         409 (antes 500) y no duplica la fila; fecha futura, tipo libre, descripción vacía, CLABE sin formato y byte
 *         nulo responden 400 sin crear nada; el monto sigue validándose.
 * F2H-02: POST /api/admin/concepts — sin tipo o periodicidad, periodicidad inventada, nombre vacío o iva de texto responden
 *         400 sin crear nada (antes 500 o 201); un concepto válido se crea y el cuerpo no puede fijar el id ni el campus.
 * F2H-03: DELETE /api/payment-config/due-date-periods/:id — un id que no es entero positivo responde 400 y la petición
 *         termina (antes quedaba sin respuesta); un id inexistente da 404 y uno propio se elimina.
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
let tenantId: number, campusId: number, userId: number, token: string;

async function call(method: string, path: string, body?: unknown) {
  const r = await fetch(`${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10_000), // una petición sin respuesta debe fallar la prueba, no colgarla
  });
  const text = await r.text();
  let json: any = {};
  try { json = JSON.parse(text); } catch { /* respuesta sin JSON */ }
  return { status: r.status, body: json };
}
const filasBanco = async () => Number((await pool.query(`SELECT COUNT(*) AS n FROM bank_transactions WHERE campus_id = $1`, [campusId])).rows[0].n);
const filasConceptos = async () => Number((await pool.query(`SELECT COUNT(*) AS n FROM concepts WHERE campus_id = $1`, [campusId])).rows[0].n);

beforeAll(async () => {
  tenantId = (await pool.query(`INSERT INTO tenants (nombre_legal, rfc) VALUES ($1,$2) RETURNING id`, [`F2H Tenant ${ts}`, `F2${ts}`.slice(0, 13)])).rows[0].id;
  campusId = (await pool.query(`INSERT INTO campuses (nombre, tenant_id) VALUES ($1,$2) RETURNING id`, [`Campus F2H ${ts}`, tenantId])).rows[0].id;
  const email = `f2h-${ts}@test.com`;
  userId = (await pool.query(
    `INSERT INTO users (tenant_id, campus_id, name, email, password_hash, role)
     VALUES ($1,$2,'F2H AC',$3,'$2b$10$fakehashfortestonly000000000000000','administrador_campus') RETURNING id`,
    [tenantId, campusId, email])).rows[0].id;
  token = jwt.sign({ id: userId, email, role: "administrador_campus", campus_id: campusId, tenant_id: tenantId }, JWT_SECRET, { expiresIn: "1h" });
});
afterAll(async () => {
  await pool.query(`DELETE FROM audit_log WHERE tenant_id = $1`, [tenantId]).catch(() => {});
  await pool.query(`DELETE FROM payment_due_date_periods WHERE campus_id = $1`, [campusId]);
  await pool.query(`DELETE FROM concepts WHERE campus_id = $1`, [campusId]);
  await pool.query(`DELETE FROM bank_transactions WHERE campus_id = $1`, [campusId]);
  await pool.query(`DELETE FROM users WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM campuses WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM tenants WHERE id = $1`, [tenantId]);
});

describe("F2H-01: transferencia manual de caja", () => {
  const ruta = "/api/caja/transferencia-manual";
  const valida = { fecha: "2026-12-01", descripcion: "Colegiatura QA", monto: 1500.5, tipo: "credito", referencia: `REF-${ts}` };

  it("una captura válida se registra y queda pendiente de conciliación", async () => {
    const r = await call("POST", ruta, valida);
    expect(r.status).toBe(200);
    expect(r.body.transaccion.monto_centavos).toBe("150050");
    expect(r.body.transaccion.estado_conciliacion).toBe("pendiente");
    expect(await filasBanco()).toBe(1);
  });

  it("repetir fecha, monto y referencia responde 409 con un aviso claro y no duplica la fila", async () => {
    const r = await call("POST", ruta, { ...valida, descripcion: "Otra descripción" });
    expect(r.status).toBe(409);
    expect(r.body.message).toMatch(/Ya existe un movimiento/);
    expect(await filasBanco()).toBe(1);
  });

  it("la misma referencia con otra fecha o con otro monto sí es otro movimiento", async () => {
    expect((await call("POST", ruta, { ...valida, fecha: "2026-12-02" })).status).toBe(200);
    expect((await call("POST", ruta, { ...valida, monto: 1500.6 })).status).toBe(200);
    expect(await filasBanco()).toBe(3);
  });

  it("entradas inválidas responden 400 y no crean filas", async () => {
    const antes = await filasBanco();
    const casos: Array<[string, any]> = [
      ["fecha futura", { ...valida, referencia: "F1", fecha: "2031-01-01" }],
      ["fecha imposible", { ...valida, referencia: "F2", fecha: "2026-02-31" }],
      ["tipo libre", { ...valida, referencia: "F3", tipo: "cualquiera" }],
      ["descripción vacía", { ...valida, referencia: "F4", descripcion: "" }],
      ["sin descripción", { fecha: "2026-12-01", monto: 100, referencia: "F5" }],
      ["CLABE sin formato", { ...valida, referencia: "F6", clabe: "abc" }],
      ["CLABE de 17 dígitos", { ...valida, referencia: "F7", clabe: "01234567890123456" }],
      ["byte nulo en la referencia", { ...valida, referencia: "x\u0000y" }],
      ["byte nulo en la descripción", { ...valida, referencia: "F8", descripcion: "a\u0000b" }],
      ["texto de 20 000 caracteres", { ...valida, referencia: "F9", nombre: "A".repeat(20_000) }],
      ["monto negativo", { ...valida, referencia: "F10", monto: -1 }],
      ["monto en texto", { ...valida, referencia: "F11", monto: "abc" }],
    ];
    for (const [nombre, body] of casos) {
      const r = await call("POST", ruta, body);
      expect(r.status, nombre).toBe(400);
      expect(typeof r.body.message, nombre).toBe("string");
    }
    expect(await filasBanco()).toBe(antes);
  });
});

describe("F2H-02: alta de conceptos por /api/admin/concepts", () => {
  const ruta = "/api/admin/concepts";
  const valido = { nombre: `Concepto F2H ${ts}`, tipo: "colegiatura", periodicidad: "mensual", monto_centavos: 150000 };

  it("entradas inválidas responden 400 y no crean conceptos", async () => {
    const antes = await filasConceptos();
    const casos: Array<[string, any]> = [
      ["sin tipo", { nombre: "A", periodicidad: "mensual", monto_centavos: 100 }],
      ["sin periodicidad", { nombre: "A", tipo: "x", monto_centavos: 100 }],
      ["periodicidad inventada", { ...valido, periodicidad: "quincenal-inventada" }],
      ["nombre vacío", { ...valido, nombre: "" }],
      ["nombre con byte nulo", { ...valido, nombre: "a\u0000b" }],
      ["iva de texto", { ...valido, iva: "no" }],
      ["sin monto", { nombre: "A", tipo: "x", periodicidad: "mensual" }],
      ["monto negativo", { ...valido, monto_centavos: -5 }],
      ["cuerpo vacío", {}],
    ];
    for (const [nombre, body] of casos) {
      const r = await call("POST", ruta, body);
      expect(r.status, nombre).toBe(400);
    }
    expect(await filasConceptos()).toBe(antes);
  });

  it("un concepto válido se crea; el cuerpo no puede fijar el id ni el campus", async () => {
    const r = await call("POST", ruta, { ...valido, id: 987654321, campus_id: 1, tenant_id: 1, created_at: "2000-01-01" });
    expect(r.status).toBe(201);
    expect(r.body.id).not.toBe(987654321);
    expect(r.body.campus_id).toBe(campusId);
    expect(r.body.tenant_id).toBe(tenantId);
    expect(r.body.created_at.startsWith("2000-01-01")).toBe(false);
    expect(await filasConceptos()).toBe(1);
  });

  it("las periodicidades guardadas con mayúsculas y la de cargos extraordinarios siguen siendo válidas", async () => {
    for (const periodicidad of ["MENSUAL", "Anual", "unica", "eventual"]) {
      expect((await call("POST", ruta, { ...valido, nombre: `P ${periodicidad} ${ts}`, periodicidad })).status, periodicidad).toBe(201);
    }
  });
});

describe("F2H-03: DELETE de calendarios de vencimiento", () => {
  const ruta = (id: string | number) => `/api/payment-config/due-date-periods/${id}`;

  it("un id que no es entero positivo responde 400 y la petición termina", async () => {
    for (const id of ["abc", "0", "-1", "1.5", "99999999999999999999", "undefined", "null"]) {
      const r = await call("DELETE", ruta(id));
      expect(r.status, `id=${id}`).toBe(400);
    }
  });

  it("un id inexistente responde 404 y uno propio se elimina", async () => {
    expect((await call("DELETE", ruta(987654321))).status).toBe(404);
    const conceptoId = (await pool.query(
      `INSERT INTO concepts (campus_id, tenant_id, nombre, tipo, periodicidad, monto_centavos) VALUES ($1,$2,'Calendario F2H','colegiatura','anual',100) RETURNING id`,
      [campusId, tenantId])).rows[0].id;
    const id = (await pool.query(
      `INSERT INTO payment_due_date_periods (tenant_id, campus_id, concept_id, ciclo_escolar, periodo_clave, fecha_inicio, fecha_fin, fecha_vencimiento)
       VALUES ($1,$2,$3,'2026-2027','P1','2026-08-01','2026-12-31','2026-09-10') RETURNING id`,
      [tenantId, campusId, conceptoId])).rows[0].id;
    const r = await call("DELETE", ruta(id));
    expect(r.status).toBe(200);
    expect(r.body.success).toBe(true);
    expect((await pool.query(`SELECT 1 FROM payment_due_date_periods WHERE id = $1`, [id])).rows.length).toBe(0);
  });
});
