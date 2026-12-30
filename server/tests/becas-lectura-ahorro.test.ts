/**
 * Becas y Descuentos — lectura y ahorro (BEC-01, BEC-03)
 *
 * BEC-S01  administrador_general, contador_general, administrador_campus y asistente leen GET /api/scholarships (200)
 * BEC-S02  auxiliar_contable sigue sin permiso (403)
 * BEC-S03  el ahorro es del ciclo vigente, sin cancelados ni reestructurados, y no se duplica si el alumno tiene dos becas
 * BEC-S04  la matriz: quien puede asignar becas también puede verlas (el menú y la lista no pueden discrepar)
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { pool } from "../db";
import jwt from "../test-support/session-jwt";
import { JWT_SECRET } from "../routes/shared";
import { cicloEscolarActual } from "../lib/cifras";
import { ACTIONS, MODULES, ROLE_PERMISSIONS, hasPermission } from "../../shared/permissions";

const BASE = "http://localhost:5000";
const TS = Date.now().toString().slice(-7);
const CICLO = cicloEscolarActual();

let tenantId = 0;
let campusId = 0;
const tokens: Record<string, string> = {};
const students: Record<"a" | "b" | "c", number> = { a: 0, b: 0, c: 0 };
const nombre = (clave: string) => `Alumno BEC ${clave} ${TS}`;

async function listar(role: string) {
  const response = await fetch(`${BASE}/api/scholarships`, { headers: { Authorization: `Bearer ${tokens[role]}` } });
  return { status: response.status, body: await response.json().catch(() => ({})) as any };
}

beforeAll(async () => {
  tenantId = Number((await pool.query(`INSERT INTO tenants (nombre_legal, rfc) VALUES ($1,$2) RETURNING id`, [`Tenant BEC ${TS}`, `BEC${TS}`])).rows[0].id);
  campusId = Number((await pool.query(`INSERT INTO campuses (nombre, tenant_id) VALUES ($1,$2) RETURNING id`, [`Campus BEC ${TS}`, tenantId])).rows[0].id);

  for (const role of ["administrador_general", "contador_general", "administrador_campus", "asistente", "auxiliar_contable"]) {
    const id = Number((await pool.query(
      `INSERT INTO users (campus_id, tenant_id, email, password_hash, name, role)
       VALUES ($1,$2,$3,'x',$4,$5) RETURNING id`,
      [campusId, tenantId, `${role}.bec.${TS}@test.mx`, `User ${role} ${TS}`, role],
    )).rows[0].id);
    tokens[role] = jwt.sign({ id, role, campus_id: campusId, tenant_id: tenantId }, JWT_SECRET, { expiresIn: "1h" });
  }

  const insertStudent = async (clave: string) =>
    Number((await pool.query(
      `INSERT INTO students (tenant_id, campus_id, nombres, apellido_paterno, nombre_completo, id_referencia, nivel_escolar, grado, grupo, status)
       VALUES ($1,$2,'Alumno','BEC',$3,$4,'Primaria','1°','A','activo') RETURNING id`,
      [tenantId, campusId, nombre(clave), `BEC-${clave}-${TS}`],
    )).rows[0].id);
  students.a = await insertStudent("a");
  students.b = await insertStudent("b");
  students.c = await insertStudent("c");

  const typeId = Number((await pool.query(
    `INSERT INTO scholarship_types (campus_id, nombre, categoria, algoritmo) VALUES ($1,$2,'academica','manual') RETURNING id`,
    [campusId, `Tipo BEC ${TS}`],
  )).rows[0].id);
  const conceptId = Number((await pool.query(
    `INSERT INTO concepts (tenant_id, campus_id, nombre, tipo, periodicidad, monto_centavos)
     VALUES ($1,$2,$3,'colegiatura','mensual',100000) RETURNING id`,
    [tenantId, campusId, `Colegiatura BEC ${TS}`],
  )).rows[0].id);

  const beca = (student: number, pct: number, inicio: string, fin: string) =>
    pool.query(
      `INSERT INTO scholarships (student_id, tenant_id, porcentaje, vigencia_inicio, vigencia_fin, motivo, scholarship_type_id)
       VALUES ($1,$2,$3,$4,$5,'Prueba BEC',$6)`,
      [student, tenantId, pct, inicio, fin, typeId],
    );
  await beca(students.a, 50, "2000-01-01", "2099-12-31");
  await beca(students.a, 25, "2000-01-01", "2099-12-31"); // segunda beca vigente del mismo alumno
  await beca(students.b, 100, "2000-01-01", "2099-12-31");
  await beca(students.c, 10, "2000-01-01", "2020-01-01"); // vencida

  const cargo = (student: number, ciclo: string, base: number, beca: number, estado: string) =>
    pool.query(
      `INSERT INTO charges (tenant_id, student_id, concept_id, ciclo_escolar, fecha_emision, fecha_vencimiento,
                            monto_base_centavos, beca_aplicada, recargo_aplicado_centavos, estado)
       VALUES ($1,$2,$3,$4,'2020-01-15','2020-02-15',$5,$6,0,$7)`,
      [tenantId, student, conceptId, ciclo, base, beca, estado],
    );
  await cargo(students.a, CICLO, 100000, 50, "pendiente");        // cuenta: 50,000
  await cargo(students.a, "2019-2020", 100000, 50, "pagado");     // otro ciclo: no cuenta
  await cargo(students.a, CICLO, 100000, 50, "cancelado");        // cancelado: no cuenta
  await cargo(students.a, CICLO, 100000, 0, "pendiente");         // sin beca: no cuenta
  await cargo(students.b, CICLO, 30000, 100, "pagado");           // cuenta: 30,000
  await cargo(students.b, CICLO, 30000, 100, "reestructurado");   // reestructurado: no cuenta
  await cargo(students.c, CICLO, 100000, 10, "pendiente");        // cuenta para su fila (vencida): 10,000
});

afterAll(async () => {
  if (!tenantId) return;
  const q = (sql: string) => pool.query(sql, [tenantId]).catch(() => {});
  await q(`DELETE FROM charges WHERE tenant_id = $1`);
  await q(`DELETE FROM scholarships WHERE tenant_id = $1`);
  await q(`DELETE FROM concepts WHERE tenant_id = $1`);
  await q(`DELETE FROM students WHERE tenant_id = $1`);
  await q(`DELETE FROM scholarship_types WHERE campus_id IN (SELECT id FROM campuses WHERE tenant_id = $1)`);
  await q(`DELETE FROM users WHERE tenant_id = $1`);
  await q(`DELETE FROM campuses WHERE tenant_id = $1`);
  await q(`DELETE FROM tenants WHERE id = $1`);
});

describe("Becas y Descuentos — lectura y ahorro", () => {
  it("BEC-S01: los roles que ven la pantalla pueden leer la lista", async () => {
    for (const role of ["administrador_general", "contador_general", "administrador_campus", "asistente"]) {
      const { status } = await listar(role);
      expect(status, role).toBe(200);
    }
  });

  it("BEC-S02: auxiliar_contable sigue sin permiso", async () => {
    expect((await listar("auxiliar_contable")).status).toBe(403);
  });

  it("BEC-S03: el ahorro es del ciclo vigente, sin cancelados ni reestructurados, y no se duplica", async () => {
    const { status, body } = await listar("administrador_general");
    expect(status).toBe(200);
    const rows: any[] = body;
    const deAlumno = (id: number) => rows.filter((row) => Number(row.student_id) === id);

    const a = deAlumno(students.a);
    expect(a).toHaveLength(2);
    expect(a.reduce((total, row) => total + Number(row.monto_descuento_centavos), 0)).toBe(50000);
    // El ahorro del alumno se asigna a su beca vigente de mayor porcentaje; la otra fila queda en 0.
    expect(Number(a.find((row) => Number(row.porcentaje_aplicado) === 50).monto_descuento_centavos)).toBe(50000);
    expect(Number(a.find((row) => Number(row.porcentaje_aplicado) === 25).monto_descuento_centavos)).toBe(0);

    const b = deAlumno(students.b);
    expect(b).toHaveLength(1);
    expect(Number(b[0].monto_descuento_centavos)).toBe(30000);

    const c = deAlumno(students.c);
    expect(c).toHaveLength(1);
    expect(c[0].vigente).toBe(false);
    expect(Number(c[0].monto_descuento_centavos)).toBe(10000);

    expect(rows.every((row) => row.ciclo_ahorro === CICLO)).toBe(true);
  });

  it("BEC-S04: quien puede asignar becas también puede verlas", () => {
    for (const { role } of ROLE_PERMISSIONS) {
      if (hasPermission(role, MODULES.SCHOLARSHIPS, ACTIONS.ASSIGN)) {
        expect(hasPermission(role, MODULES.SCHOLARSHIPS, ACTIONS.READ), role).toBe(true);
      }
    }
  });
});
