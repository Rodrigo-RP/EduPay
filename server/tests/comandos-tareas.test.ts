/**
 * server/tests/comandos-tareas.test.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * CMT — Centro de Comandos (CMD-01 a CMD-08 de docs/REVISION-PANTALLAS-BITACORA.md)
 *
 * Antes de esta corrección el servidor devolvía en cero fijo cuatro tareas (CFDI, 30+ días, cuotas de convenio, becas) y la
 * pantalla las pintaba como atendidas; la mora mezclaba ciclos. Aquí se ejerce contra la base de pruebas con datos ficticios.
 *
 *   CMT-01  Conteos reales: CFDI, SPEI, alumnos con 30+ días, cuotas de convenio vencidas, becas por vencer
 *   CMT-02  Sin permiso en un módulo el conteo es null (no 0); los errores de base no se vuelven cero
 *   CMT-03  Solo cuenta la escuela y el campus pedidos
 *   CMT-04  Mora = vencido del ciclo vigente / facturado del ciclo (un adeudo de otro ciclo ya no la lleva a 100%)
 *   CMT-05  administrador_campus recibe cifras y tareas reales por HTTP
 *   CMT-06  auxiliar_contable entra (el menú se lo muestra): sin cifras financieras (null), con CFDI, riesgo y convenios
 *   CMT-07  asistente y admisiones: 403
 *   CMT-08  Sin escuela o campus en la sesión: 400, no un tablero en ceros
 *   CMT-09  El manejador viejo con :campusId ya no existe
 *
 * Requiere el servidor en localhost:5000 (CMT-05 a CMT-09), como el resto de pruebas de este directorio.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SCHOOL_TODAY_SQL } from "../../shared/school-date";
import { pool } from "../db";
import jwt from "../test-support/session-jwt";
import { JWT_SECRET } from "../routes/shared";
import { cicloEscolarActual } from "../lib/cifras";
import { contarTareasComandos, type PermisosTareas } from "../lib/comandos-tareas";

const BASE = "http://localhost:5000";
const TS = Date.now().toString().slice(-8);
const HASH = "$2b$10$fakehashfortestonly000000000000000";
const TODO: PermisosTareas = { cfdi: true, spei: true, riesgo: true, planes: true, becas: true };
const CICLO_VIGENTE = cicloEscolarActual();
const CICLO_ANTERIOR = "2000-2001";

let tenantId = 0, campusId = 0, otherCampusId = 0, otherTenantId = 0, conceptId = 0;
const alumno: Record<string, number> = {};
const users: Record<string, { id: number; token: string }> = {};
let superToken = "";
let superId = 0;

async function cargo(student: number, opts: { estado?: string; vence: string; monto: number; ciclo: string; plan?: number | null }, tenant = tenantId): Promise<number> {
  return (await pool.query(
    `INSERT INTO charges (tenant_id, student_id, concept_id, monto_base_centavos, estado, fecha_emision, fecha_vencimiento, ciclo_escolar, plan_id)
     VALUES ($1,$2,$3,$4,$5, ${SCHOOL_TODAY_SQL}, ${opts.vence}, $6, $7) RETURNING id`,
    [tenant, student, conceptId, opts.monto, opts.estado ?? "pendiente", opts.ciclo, opts.plan ?? null],
  )).rows[0].id;
}
async function alumnoNuevo(tag: string, campus = campusId, tenant = tenantId): Promise<number> {
  return (await pool.query(
    `INSERT INTO students (tenant_id, campus_id, nombres, apellido_paterno, nombre_completo, status, nivel_escolar)
     VALUES ($1,$2,$3,'Ficticio',$4,'activo','Primaria 3A') RETURNING id`,
    [tenant, campus, `Alumno${tag}`, `Alumno${tag} Ficticio`],
  )).rows[0].id;
}
async function plan(student: number, estado: string): Promise<number> {
  return (await pool.query(
    `INSERT INTO payment_plans (campus_id, student_id, total_adeudo_centavos, numero_pagos, fecha_inicio, estado, tenant_id)
     VALUES ($1,$2,300000,3, ${SCHOOL_TODAY_SQL}, $3, $4) RETURNING id`,
    [campusId, student, estado, tenantId],
  )).rows[0].id;
}
async function mkUser(role: string, tag: string, tenant: number | null, campus: number | null, superAdmin = false) {
  const id = (await pool.query(
    `INSERT INTO users (tenant_id, campus_id, name, email, password_hash, role, is_super_admin) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
    [tenant, campus, `CMT ${tag}`, `cmt-${tag}-${TS}@test.com`, HASH, role, superAdmin],
  )).rows[0].id as number;
  const token = jwt.sign(
    { id, email: `cmt-${tag}-${TS}@test.com`, role, campus_id: campus, tenant_id: tenant, is_super_admin: superAdmin, password_version: 0 },
    JWT_SECRET, { expiresIn: "1h" },
  );
  return { id, token };
}
const comandos = (token: string, path = "/api/dashboard/comandos") =>
  fetch(`${BASE}${path}`, { headers: { Authorization: `Bearer ${token}` } });

beforeAll(async () => {
  tenantId = (await pool.query(`INSERT INTO tenants (nombre_legal, rfc) VALUES ($1,$2) RETURNING id`, [`CMT Tenant ${TS}`, `CMT${TS}`.slice(0, 13)])).rows[0].id;
  campusId = (await pool.query(`INSERT INTO campuses (tenant_id, nombre) VALUES ($1,$2) RETURNING id`, [tenantId, `Campus-CMT-${TS}`])).rows[0].id;
  otherCampusId = (await pool.query(`INSERT INTO campuses (tenant_id, nombre) VALUES ($1,$2) RETURNING id`, [tenantId, `Campus-CMT2-${TS}`])).rows[0].id;
  otherTenantId = (await pool.query(`INSERT INTO tenants (nombre_legal, rfc) VALUES ($1,$2) RETURNING id`, [`CMT Otra ${TS}`, `CMO${TS}`.slice(0, 13)])).rows[0].id;
  conceptId = (await pool.query(
    `INSERT INTO concepts (tenant_id, campus_id, nombre, tipo, periodicidad, monto_centavos)
     VALUES ($1,$2,'Colegiatura CMT','colegiatura','mensual',100000) RETURNING id`, [tenantId, campusId])).rows[0].id;

  for (const k of ["critico", "reciente", "convenio", "becado", "otroCampus", "futuro"]) {
    alumno[k] = await alumnoNuevo(k, k === "otroCampus" ? otherCampusId : campusId);
  }

  // Ciclo anterior, vencido hace 45 días: alumno con adeudo crítico (30+ días). Antes inflaba la mora hasta 100%.
  await cargo(alumno.critico, { vence: `${SCHOOL_TODAY_SQL} - 45`, monto: 500000, ciclo: CICLO_ANTERIOR });
  // Ciclo vigente: vencido hace 10 días (no es crítico) y uno por vencer. Facturado del ciclo = 400000, vencido del ciclo = 100000.
  await cargo(alumno.reciente, { vence: `${SCHOOL_TODAY_SQL} - 10`, monto: 100000, ciclo: CICLO_VIGENTE });
  await cargo(alumno.futuro, { vence: `${SCHOOL_TODAY_SQL} + 20`, monto: 300000, ciclo: CICLO_VIGENTE });
  // Cargo ya pagado y vencido hace 60 días: no cuenta como adeudo.
  await cargo(alumno.critico, { estado: "pagado", vence: `${SCHOOL_TODAY_SQL} - 60`, monto: 100000, ciclo: CICLO_ANTERIOR });
  // Convenio: plan activo con una cuota vencida (cuenta), una futura (no) y un plan cancelado con cuota vencida (no).
  const planActivo = await plan(alumno.convenio, "activo");
  const planCancelado = await plan(alumno.convenio, "cancelado");
  await cargo(alumno.convenio, { vence: `${SCHOOL_TODAY_SQL} - 3`, monto: 100000, ciclo: CICLO_ANTERIOR, plan: planActivo });
  await cargo(alumno.convenio, { vence: `${SCHOOL_TODAY_SQL} + 30`, monto: 100000, ciclo: CICLO_ANTERIOR, plan: planActivo });
  await cargo(alumno.convenio, { vence: `${SCHOOL_TODAY_SQL} - 3`, monto: 100000, ciclo: CICLO_ANTERIOR, plan: planCancelado });
  // Otro campus de la misma escuela: nada de esto debe contarse en el campus principal.
  await cargo(alumno.otroCampus, { vence: `${SCHOOL_TODAY_SQL} - 90`, monto: 900000, ciclo: CICLO_VIGENTE });

  // Becas: una que vence hoy (cuenta), una suspendida, una ya vencida ayer, una que termina en más de un mes.
  const beca = (estado: string, fin: string) => pool.query(
    `INSERT INTO scholarships (tenant_id, student_id, porcentaje, vigencia_inicio, vigencia_fin, estado)
     VALUES ($1,$2,50, ${SCHOOL_TODAY_SQL} - 400, ${fin}, $3)`, [tenantId, alumno.becado, estado]);
  await beca("activa", SCHOOL_TODAY_SQL);
  await beca("suspendida", SCHOOL_TODAY_SQL);
  await beca("activa", `${SCHOOL_TODAY_SQL} - 1`);
  await beca("activa", `${SCHOOL_TODAY_SQL} + 32`);

  // SPEI: dos pendientes del campus, una conciliada, una pendiente del otro campus.
  const spei = (campus: number, estado: string, ref: string) => pool.query(
    `INSERT INTO bank_transactions (campus_id, tenant_id, fecha, monto_centavos, referencia, estado_conciliacion)
     VALUES ($1,$2, ${SCHOOL_TODAY_SQL}, 100000, $3, $4)`, [campus, tenantId, `CMT-${TS}-${ref}`, estado]);
  await spei(campusId, "pendiente", "a");
  await spei(campusId, "pendiente", "b");
  await spei(campusId, "conciliado", "c");
  await spei(otherCampusId, "pendiente", "d");

  // CFDI: un pago exitoso sin factura (cuenta) y uno fallido (no).
  const cargoPago = await cargo(alumno.reciente, { estado: "pagado", vence: SCHOOL_TODAY_SQL, monto: 50000, ciclo: CICLO_ANTERIOR });
  for (const estado of ["exitoso", "fallido"]) {
    await pool.query(
      `INSERT INTO payments (tenant_id, charge_id, metodo, monto_centavos, fecha_pago, estado) VALUES ($1,$2,'efectivo',50000, NOW(), $3)`,
      [tenantId, cargoPago, estado]);
  }

  users.campus = await mkUser("administrador_campus", "campus", tenantId, campusId);
  users.auxiliar = await mkUser("auxiliar_contable", "aux", tenantId, campusId);
  users.asistente = await mkUser("asistente", "asis", tenantId, campusId);
  users.admisiones = await mkUser("admisiones", "adm", tenantId, campusId);
  const sa = await mkUser("super_admin", "sa", null, null, true);
  superId = sa.id; superToken = sa.token;
});

afterAll(async () => {
  await pool.query(`DELETE FROM payments WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM charges WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM payment_plans WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM scholarships WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM bank_transactions WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM concepts WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM students WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM users WHERE tenant_id = $1 OR id = $2`, [tenantId, superId]);
  await pool.query(`DELETE FROM campuses WHERE tenant_id = ANY($1::int[])`, [[tenantId, otherTenantId]]);
  await pool.query(`DELETE FROM tenants WHERE id = ANY($1::int[])`, [[tenantId, otherTenantId]]);
});

describe("CMT — Centro de Comandos: tareas con datos reales", () => {
  it("CMT-01: cada tarea cuenta lo que muestra su pantalla destino", async () => {
    const t = await contarTareasComandos(pool, campusId, tenantId, TODO);
    expect(t.cfdi_pendientes).toBe(1);   // solo el pago exitoso sin factura
    expect(t.spei_pendientes).toBe(2);   // las dos pendientes del campus; ni la conciliada ni la del otro campus
    expect(t.deudores_criticos).toBe(1); // solo el alumno con 45 días; el de 10 días no; el pagado no; el de convenio vencido hace 3 días no
    expect(t.cuotas_vencidas).toBe(1);   // solo la cuota vencida del plan activo
    expect(t.becas_por_vencer).toBe(1);  // solo la activa que termina hoy
  });

  it("CMT-02: sin permiso en un módulo el conteo es null, no cero", async () => {
    const t = await contarTareasComandos(pool, campusId, tenantId, { cfdi: true, spei: false, riesgo: false, planes: true, becas: false });
    expect(t).toEqual({ cfdi_pendientes: 1, spei_pendientes: null, deudores_criticos: null, cuotas_vencidas: 1, becas_por_vencer: null });
    const fallo = { query: async () => { throw new Error("DB_UNAVAILABLE_ISOLATED"); }, connect: async () => { throw new Error("x"); } } as any;
    await expect(contarTareasComandos(fallo, campusId, tenantId, TODO)).rejects.toThrow("DB_UNAVAILABLE_ISOLATED");
  });

  it("CMT-03: otra escuela u otro campus no se cuenta", async () => {
    const otraEscuela = await contarTareasComandos(pool, campusId, otherTenantId, TODO);
    expect(Object.values(otraEscuela)).toEqual([0, 0, 0, 0, 0]);
    const otroCampus = await contarTareasComandos(pool, otherCampusId, tenantId, TODO);
    expect(otroCampus.spei_pendientes).toBe(1);
    expect(otroCampus.deudores_criticos).toBe(1); // su propio alumno con 90 días
    expect(otroCampus.cfdi_pendientes).toBe(0);
    expect(otroCampus.cuotas_vencidas).toBe(0);
    expect(otroCampus.becas_por_vencer).toBe(0);
  });
});

describe("CMT — Centro de Comandos: servicio por rol", () => {
  it("CMT-04/05: administrador_campus recibe cifras y tareas reales; la mora es del ciclo vigente", async () => {
    const r = await comandos(users.campus.token);
    expect(r.status).toBe(200);
    const { resumen } = await r.json();
    expect(resumen).toMatchObject({ cfdi_pendientes: 1, spei_pendientes: 2, deudores_criticos: 1, cuotas_vencidas: 1, becas_por_vencer: 1 });
    // Ciclo vigente: facturado 100000 + 300000; vencido 100000 → 25%. El adeudo de 500000 del ciclo anterior ya no suma
    // (antes: (500000 + 100000 + 200000 de convenio) / 400000 → 100%).
    expect(resumen.mora).toBe(25);
    expect(resumen.vencido_centavos).toBe(100000);
    const facturadoMes = Number((await pool.query(
      `SELECT COALESCE(SUM(c.monto_base_centavos),0) AS t FROM charges c JOIN students s ON s.id=c.student_id WHERE s.campus_id=$1`, [campusId])).rows[0].t);
    expect(resumen.facturado_mes).toBe(facturadoMes);
    expect(typeof resumen.tasa_cobro).toBe("number");
    expect(resumen.estudiantes).toBe(5); // los seis alumnos creados menos el del otro campus
  });

  it("CMT-06: auxiliar_contable entra pero sin cifras financieras ni becas (no tiene esos permisos); ve CFDI, riesgo y convenios", async () => {
    const r = await comandos(users.auxiliar.token);
    expect(r.status).toBe(200);
    const { resumen } = await r.json();
    expect(resumen.facturado_mes).toBeNull();
    expect(resumen.cobrado_mes).toBeNull();
    expect(resumen.tasa_cobro).toBeNull();
    expect(resumen.mora).toBeNull();
    expect(resumen.vencido_centavos).toBeNull();
    expect(resumen.becas_por_vencer).toBeNull();
    expect(resumen).toMatchObject({ cfdi_pendientes: 1, deudores_criticos: 1, cuotas_vencidas: 1, estudiantes: 5 });
  });

  it("CMT-07: asistente y admisiones no tienen acceso", async () => {
    expect((await comandos(users.asistente.token)).status).toBe(403);
    expect((await comandos(users.admisiones.token)).status).toBe(403);
  });

  it("CMT-08: sin escuela o campus en la sesión es 400, no un tablero en ceros", async () => {
    const r = await comandos(superToken);
    expect(r.status).toBe(400);
  });

  it("CMT-09: el manejador viejo con :campusId ya no existe", async () => {
    const r = await comandos(users.campus.token, `/api/dashboard/comandos/${campusId}`);
    expect(r.status).toBe(404);
  });
});
