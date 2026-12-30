/**
 * server/tests/fiscal-timbrado-lote.test.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * FTL — Fiscal y Contable (FIS-01 a FIS-11 de docs/REVISION-PANTALLAS-BITACORA.md)
 *
 * Antes de esta corrección el INSERT del timbrado usaba ON CONFLICT (payment_id) sin que
 * existiera un índice único: PostgreSQL lo rechazaba después de que el proveedor ya había
 * timbrado, y ninguna prueba cubría el camino de éxito. Aquí se ejerce el camino completo
 * contra la base de pruebas, con un proveedor simulado (sin red ni credenciales).
 *
 *   FTL-01  Lista de pendientes: solo pagos exitosos, una fila por pago, receptor = tutor que pagó
 *   FTL-02  Camino de éxito: se timbra y la factura queda guardada con sus campos
 *   FTL-03  Un pago ya facturado no se vuelve a timbrar
 *   FTL-04  Pagos pendientes, fallidos o reversados no se timbran
 *   FTL-05  Dos solicitudes simultáneas por el mismo pago timbran una sola vez
 *   FTL-06  Datos del alumno inválidos se rechazan antes de llamar al proveedor
 *   FTL-07  Un pago de otro campus o escuela no se timbra
 *   FTL-08  Si el INSERT falla tras timbrar, se informa timbrado_sin_registro con el UUID
 *   FTL-09  Validación del lote (enteros positivos, sin duplicados, tope)
 *   FTL-10  Reporte contable: solo pagos exitosos y solo la escuela de la sesión
 *   FTL-11  Estadísticas SAT: "pendientes" coincide con la lista de Gestión CFDI
 *   FTL-12  Migración 0016: la base rechaza una segunda factura para el mismo pago
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import { once } from "node:events";
import type { Server } from "node:http";
import { SCHOOL_TODAY_SQL } from "../../shared/school-date";
import { pool } from "../db";
import {
  listPaymentsWithoutCfdi,
  MAX_STAMP_BATCH,
  parsePaymentIds,
  stampPaymentBatch,
} from "../lib/invoicing/stamp-batch";
import type { CFDIInput, InvoicingProvider } from "../lib/invoicing/invoicing-provider";
import { fetchContableData } from "../routes/reportes-contable";
import { registerSatStatisticsRoute } from "../routes/sat-statistics";
import { getInvoicingProviderStatus } from "../lib/invoicing/get-invoicing-provider";

const TS = Date.now().toString().slice(-7);
const CURP_VALIDA = "AEAA010101HDFABC09";

let tenantId = 0;
let campusId = 0;
let otherTenantId = 0;
let otherCampusId = 0;
let studentId = 0;
let studentSinCurpId = 0;
let conceptId = 0;
const guardianIds: { pagador: number; responsable: number } = { pagador: 0, responsable: 0 };
const pay: Record<string, number> = {};

function proveedorSimulado(opts: { delayMs?: number; uuid?: () => string } = {}) {
  const llamadas: CFDIInput[] = [];
  let n = 0;
  const provider: InvoicingProvider = {
    async registrarOrganizacion() { throw new Error("no usado"); },
    async timbrar(_org, input) {
      llamadas.push(input);
      if (opts.delayMs) await new Promise(r => setTimeout(r, opts.delayMs));
      n++;
      return {
        uuid: opts.uuid ? opts.uuid() : `00000000-0000-4000-8000-${String(TS).padStart(7, "0")}${String(n).padStart(5, "0")}`,
        xml_content: "<cfdi/>",
        pdf_base64: "JVBERi0=",
        fecha_timbrado: new Date(),
        no_certificado_sat: "0001",
      };
    },
    async cancelar() { throw new Error("no usado"); },
    async consultarEstado() { throw new Error("no usado"); },
  };
  return { provider, llamadas };
}

const CONFIG = { organizacion_id: "sandbox", uso_cfdi_default: "D10" };
const lote = (provider: InvoicingProvider, ids: number[], campus = campusId, tenant = tenantId) =>
  stampPaymentBatch({ db: pool, provider, config: CONFIG, campusId: campus, tenantId: tenant, paymentIds: ids });

async function crearPago(estado: string, charge: number, guardianId: number | null, student = studentId): Promise<number> {
  const r = await pool.query(
    `INSERT INTO payments (tenant_id, charge_id, guardian_id, metodo, monto_centavos, fecha_pago, estado)
     VALUES ($1,$2,$3,'efectivo',150000, NOW(), $4) RETURNING id`,
    [tenantId, charge, guardianId, estado],
  );
  void student;
  return r.rows[0].id as number;
}

async function crearCargo(student: number): Promise<number> {
  const r = await pool.query(
    `INSERT INTO charges (tenant_id, student_id, concept_id, monto_base_centavos, estado, fecha_emision, fecha_vencimiento)
     VALUES ($1,$2,$3,150000,'pagado', ${SCHOOL_TODAY_SQL}, ${SCHOOL_TODAY_SQL}) RETURNING id`,
    [tenantId, student, conceptId],
  );
  return r.rows[0].id as number;
}

beforeAll(async () => {
  tenantId = (await pool.query(`INSERT INTO tenants (nombre_legal, rfc) VALUES ($1,$2) RETURNING id`, [`FTL Tenant ${TS}`, `FTL${TS}`])).rows[0].id;
  campusId = (await pool.query(`INSERT INTO campuses (tenant_id, nombre) VALUES ($1,$2) RETURNING id`, [tenantId, `Campus-FTL-${TS}`])).rows[0].id;
  otherTenantId = (await pool.query(`INSERT INTO tenants (nombre_legal, rfc) VALUES ($1,$2) RETURNING id`, [`FTL Otra ${TS}`, `FTO${TS}`])).rows[0].id;
  otherCampusId = (await pool.query(`INSERT INTO campuses (tenant_id, nombre) VALUES ($1,$2) RETURNING id`, [otherTenantId, `Campus-FTO-${TS}`])).rows[0].id;

  await pool.query(
    `INSERT INTO institutional_info (campus_id, tenant_id, seccion_educativa, cct) VALUES ($1,$2,'PRIMARIA','CCT-FTL-${TS.slice(-4)}')`,
    [campusId, tenantId],
  );
  studentId = (await pool.query(
    `INSERT INTO students (tenant_id, campus_id, nombres, apellido_paterno, nombre_completo, status, curp, nivel_educativo, nivel_escolar)
     VALUES ($1,$2,'Alumno','Ficticio','Alumno Ficticio','activo',$3,'Primaria','Primaria 3A') RETURNING id`,
    [tenantId, campusId, CURP_VALIDA],
  )).rows[0].id;
  studentSinCurpId = (await pool.query(
    `INSERT INTO students (tenant_id, campus_id, nombres, apellido_paterno, nombre_completo, status, nivel_educativo, nivel_escolar)
     VALUES ($1,$2,'Sin','Curp','Sin Curp','activo','Primaria','Primaria 3A') RETURNING id`,
    [tenantId, campusId],
  )).rows[0].id;

  for (const [clave, nombre, rfc, responsable] of [
    ["pagador", "Tutora Pagadora", "GOMA800101AB1", false],
    ["responsable", "Tutor Responsable", "ROSA750202CD2", true],
  ] as const) {
    const g = await pool.query(
      `INSERT INTO guardians (tenant_id, campus_id, nombres, apellido_paterno, nombre_completo, email, rfc)
       VALUES ($1,$2,$3,'Ficticio',$6,$4,$5) RETURNING id`,
      [tenantId, campusId, nombre, `${clave}.${TS}@ftl.test`, rfc, `${nombre} Ficticio`],
    );
    guardianIds[clave] = g.rows[0].id;
    for (const s of [studentId, studentSinCurpId]) {
      await pool.query(
        `INSERT INTO student_guardian (student_id, guardian_id, es_responsable_pago) VALUES ($1,$2,$3)`,
        [s, g.rows[0].id, responsable],
      );
    }
  }

  conceptId = (await pool.query(
    `INSERT INTO concepts (tenant_id, campus_id, nombre, tipo, periodicidad, monto_centavos)
     VALUES ($1,$2,'Colegiatura FTL','colegiatura','mensual',150000) RETURNING id`,
    [tenantId, campusId],
  )).rows[0].id;

  const cargo = await crearCargo(studentId);
  pay.conPagador = await crearPago("exitoso", cargo, guardianIds.pagador);
  pay.sinPagador = await crearPago("exitoso", await crearCargo(studentId), null);
  pay.pendiente = await crearPago("pendiente", await crearCargo(studentId), guardianIds.pagador);
  pay.fallido = await crearPago("fallido", await crearCargo(studentId), guardianIds.pagador);
  pay.reversado = await crearPago("reversado", await crearCargo(studentId), guardianIds.pagador);
  pay.alumnoSinCurp = await crearPago("exitoso", await crearCargo(studentSinCurpId), null, studentSinCurpId);
  pay.paraRegistro = await crearPago("exitoso", await crearCargo(studentId), guardianIds.pagador);
  pay.paraConcurrencia = await crearPago("exitoso", await crearCargo(studentId), guardianIds.pagador);
});

afterAll(async () => {
  const pagos = (await pool.query(`SELECT id FROM payments WHERE tenant_id = $1`, [tenantId])).rows.map(r => r.id);
  if (pagos.length) await pool.query(`DELETE FROM invoices WHERE payment_id = ANY($1::int[])`, [pagos]);
  await pool.query(`DELETE FROM payments WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM charges WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM concepts WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM student_guardian WHERE student_id = ANY($1::int[])`, [[studentId, studentSinCurpId]]);
  await pool.query(`DELETE FROM guardians WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM students WHERE tenant_id = $1`, [tenantId]);
  await pool.query(`DELETE FROM institutional_info WHERE campus_id = $1`, [campusId]);
  await pool.query(`DELETE FROM campuses WHERE tenant_id = ANY($1::int[])`, [[tenantId, otherTenantId]]);
  await pool.query(`DELETE FROM tenants WHERE id = ANY($1::int[])`, [[tenantId, otherTenantId]]);
});

describe("FTL — Fiscal y Contable: timbrado por lote", () => {
  it("FTL-01: pendientes = solo pagos exitosos, una fila por pago, receptor = tutor que pagó", async () => {
    const r = await listPaymentsWithoutCfdi(pool, campusId, tenantId);
    const ids = r.pagos.map(p => Number(p.id));
    // El alumno tiene dos tutores: antes cada pago salía dos veces.
    expect(new Set(ids).size).toBe(ids.length);
    for (const k of ["conPagador", "sinPagador", "alumnoSinCurp", "paraRegistro", "paraConcurrencia"]) {
      expect(ids, k).toContain(pay[k]);
    }
    for (const k of ["pendiente", "fallido", "reversado"]) expect(ids, k).not.toContain(pay[k]);
    const conPagador = r.pagos.find(p => Number(p.id) === pay.conPagador)!;
    const sinPagador = r.pagos.find(p => Number(p.id) === pay.sinPagador)!;
    expect(conPagador.email).toBe(`pagador.${TS}@ftl.test`);
    expect(sinPagador.email).toBe(`responsable.${TS}@ftl.test`); // respaldo: tutor responsable de pago
    expect(r.truncated).toBe(false);
  });

  it("FTL-02: camino de éxito — timbra y guarda la factura (antes fallaba por ON CONFLICT sin índice)", async () => {
    const { provider, llamadas } = proveedorSimulado();
    const r = await lote(provider, [pay.conPagador]);
    expect(r).toMatchObject({ timbrados: 1, errores: 0, total: 1 });
    expect(r.resultados[0].status).toBe("ok");
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0]).toMatchObject({ rfc_receptor: "GOMA800101AB1", curp_alumno: CURP_VALIDA, nivel_educativo: "Primaria" });

    const f = (await pool.query(`SELECT * FROM invoices WHERE payment_id = $1`, [pay.conPagador])).rows;
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({
      estado: "emitido", tenant_id: tenantId, curp_alumno: CURP_VALIDA, nivel_educativo: "Primaria",
      uso_cfdi: "D10", forma_pago: "01", clave_prod_serv: "86121500", clave_unidad: "E48",
    });
    expect(f[0].uuid_cfdi).toBe(r.resultados[0].uuid);
    expect(f[0].aut_rvoe).toMatch(/^CCT-FTL-/);
    expect(f[0].xml_content).toBe("<cfdi/>");
  });

  it("FTL-03: un pago ya facturado no se vuelve a timbrar ni se sobrescribe el UUID", async () => {
    const antes = (await pool.query(`SELECT uuid_cfdi FROM invoices WHERE payment_id = $1`, [pay.conPagador])).rows[0].uuid_cfdi;
    const { provider, llamadas } = proveedorSimulado();
    const r = await lote(provider, [pay.conPagador]);
    expect(r).toMatchObject({ timbrados: 0, errores: 1 });
    expect(r.resultados[0].motivo).toBe("ya_tiene_factura");
    expect(llamadas).toHaveLength(0);
    const filas = (await pool.query(`SELECT uuid_cfdi FROM invoices WHERE payment_id = $1`, [pay.conPagador])).rows;
    expect(filas).toEqual([{ uuid_cfdi: antes }]);
    // Y ya no aparece en la lista de pendientes.
    const ids = (await listPaymentsWithoutCfdi(pool, campusId, tenantId)).pagos.map(p => Number(p.id));
    expect(ids).not.toContain(pay.conPagador);
  });

  it("FTL-04: pagos pendientes, fallidos o reversados no se timbran", async () => {
    const { provider, llamadas } = proveedorSimulado();
    const r = await lote(provider, [pay.pendiente, pay.fallido, pay.reversado]);
    expect(r.timbrados).toBe(0);
    expect(r.resultados.map(x => x.motivo)).toEqual(["pago_no_exitoso", "pago_no_exitoso", "pago_no_exitoso"]);
    expect(llamadas).toHaveLength(0);
    const n = (await pool.query(`SELECT COUNT(*)::int AS n FROM invoices WHERE payment_id = ANY($1::int[])`, [[pay.pendiente, pay.fallido, pay.reversado]])).rows[0].n;
    expect(n).toBe(0);
  });

  it("FTL-05: dos solicitudes simultáneas por el mismo pago timbran una sola vez", async () => {
    const { provider, llamadas } = proveedorSimulado({ delayMs: 150 });
    const [a, b] = await Promise.all([
      lote(provider, [pay.paraConcurrencia]),
      lote(provider, [pay.paraConcurrencia]),
    ]);
    expect(a.timbrados + b.timbrados).toBe(1);
    expect(llamadas).toHaveLength(1);
    const motivo = [a, b].flatMap(x => x.resultados).find(x => x.status === "error")?.motivo;
    expect(["en_proceso", "ya_tiene_factura"]).toContain(motivo);
    const n = (await pool.query(`SELECT COUNT(*)::int AS n FROM invoices WHERE payment_id = $1`, [pay.paraConcurrencia])).rows[0].n;
    expect(n).toBe(1);
  });

  it("FTL-06: alumno sin CURP válida → datos_iedu_incompletos sin llamar al proveedor", async () => {
    const { provider, llamadas } = proveedorSimulado();
    const r = await lote(provider, [pay.alumnoSinCurp]);
    expect(r.resultados[0].motivo).toBe("datos_iedu_incompletos");
    expect(llamadas).toHaveLength(0);
  });

  it("FTL-07: un pago de otro campus o de otra escuela no se timbra", async () => {
    const { provider, llamadas } = proveedorSimulado();
    const otroCampus = await lote(provider, [pay.sinPagador], otherCampusId, tenantId);
    const otraEscuela = await lote(provider, [pay.sinPagador], campusId, otherTenantId);
    expect(otroCampus.resultados[0].motivo).toBe("pago_no_encontrado");
    expect(otraEscuela.resultados[0].motivo).toBe("pago_no_encontrado");
    expect(llamadas).toHaveLength(0);
    expect((await listPaymentsWithoutCfdi(pool, otherCampusId, otherTenantId)).pagos).toEqual([]);
  });

  it("FTL-08: si el INSERT falla después de timbrar se informa el UUID para recuperarlo", async () => {
    const { provider } = proveedorSimulado({ uuid: () => "x".repeat(300) });
    const r = await lote(provider, [pay.paraRegistro]);
    expect(r.resultados[0]).toMatchObject({ status: "error", motivo: "timbrado_sin_registro", uuid: "x".repeat(300) });
    const n = (await pool.query(`SELECT COUNT(*)::int AS n FROM invoices WHERE payment_id = $1`, [pay.paraRegistro])).rows[0].n;
    expect(n).toBe(0);
  });

  it("FTL-09: validación del lote", () => {
    expect(parsePaymentIds([3, 3, 4])).toEqual({ ok: true, ids: [3, 4] });
    for (const malo of [undefined, null, [], "1", {}, ["1"], [1.5], [0], [-2], [NaN], [1, null], [2147483648]]) {
      expect(parsePaymentIds(malo as unknown).ok, JSON.stringify(malo)).toBe(false);
    }
    const tope = Array.from({ length: MAX_STAMP_BATCH + 1 }, (_, i) => i + 1);
    expect(parsePaymentIds(tope).ok).toBe(false);
    expect(parsePaymentIds(tope.slice(0, MAX_STAMP_BATCH)).ok).toBe(true);
  });
});

describe("FTL — Índice único de facturas (migración 0016)", () => {
  it("FTL-12: la base rechaza una segunda factura del mismo pago (23505)", async () => {
    await expect(pool.query(
      `INSERT INTO invoices (payment_id, uuid_cfdi, estado, tenant_id) VALUES ($1,'otro-uuid','emitido',$2)`,
      [pay.conPagador, tenantId],
    )).rejects.toMatchObject({ code: "23505" });
    const n = (await pool.query(`SELECT COUNT(*)::int AS n FROM invoices WHERE payment_id = $1`, [pay.conPagador])).rows[0].n;
    expect(n).toBe(1);
  });
});

describe("FTL — Reporte contable y estadísticas SAT", () => {
  it("FTL-10: el reporte contable suma solo pagos exitosos y solo de la escuela de la sesión", async () => {
    const filas = await fetchContableData(campusId, tenantId, {});
    const pagos = filas.reduce((s, f) => s + f.total_pagos, 0);
    const ingreso = filas.reduce((s, f) => s + f.ingreso_centavos, 0);
    // Exitosos: conPagador, sinPagador, alumnoSinCurp, paraRegistro, paraConcurrencia (150 000 c/u).
    expect(pagos).toBe(5);
    expect(ingreso).toBe(5 * 150000);
    expect(await fetchContableData(campusId, otherTenantId, {})).toEqual([]);
    expect(await fetchContableData(otherCampusId, tenantId, {})).toEqual([]);
  });

  describe("estadísticas SAT", () => {
    let server: Server;
    let base: string;
    beforeAll(async () => {
      const app = express();
      registerSatStatisticsRoute(app, {
        authenticate: (req: any, _res, next) => { req.user = { campus_id: campusId, tenant_id: tenantId }; next(); },
        canRead: () => true,
        checkScope: async () => true,
        query: (text, values) => pool.query(text, values),
        loadConfig: async () => null,
        providerStatus: config => getInvoicingProviderStatus(config, {}),
      });
      server = app.listen(0, "127.0.0.1");
      await once(server, "listening");
      base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    });
    afterAll(async () => {
      server.closeAllConnections();
      await new Promise<void>(resolve => server.close(() => resolve()));
    });

    it("FTL-11: 'pendientes' = pagos exitosos sin factura (misma cifra que Gestión CFDI)", async () => {
      const pendientes = (await listPaymentsWithoutCfdi(pool, campusId, tenantId)).total;
      const r = await fetch(`${base}/api/fiscal/estadisticas-sat`);
      const body = await r.json() as any;
      expect(r.status).toBe(200);
      expect(body.pendientes).toBe(pendientes);
      expect(body.emitidos).toBeGreaterThanOrEqual(1); // el pago timbrado en FTL-02
    });
  });
});
