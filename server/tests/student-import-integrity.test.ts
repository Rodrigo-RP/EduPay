/**
 * TESTS — Importaciones y datos de alumnos (paquete P10: Q-12, Q-21 y Q-22)
 *
 * SI-01: el lector de CSV respeta comas, comillas escapadas y saltos de línea entre comillas, acepta CRLF y quita el BOM.
 * SI-02: la separación del nombre completo (heurística documentada).
 * SI-03: importación legada de alumnos: una coma entre comillas no parte la fila, el nombre se separa en apellidos,
 *        la simulación no escribe y reimportar el mismo archivo no duplica.
 * SI-04: editar un apellido recompone `nombre_completo`; editar otro dato lo conserva.
 * SI-05: la importación incremental da el mismo resultado con o sin BOM.
 *
 * SI-03 a SI-05 requieren el servidor en localhost:5000, como el resto de pruebas de este directorio.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { pool } from "../db";
import jwt from "../test-support/session-jwt";
import { JWT_SECRET } from "../routes/shared";
import { csvToObjects, parseCsv } from "../lib/csv-parse";
import { splitStudentName } from "../lib/student-name";

const BASE = "http://localhost:5000";
const ts = Date.now();
let tenantId: number, campusId: number, userId: number, studentId: number;
let token: string;

async function upload(path: string, text: string) {
  const form = new FormData();
  form.append("file", new Blob([text], { type: "text/csv" }), "archivo.csv");
  const r = await fetch(`${BASE}${path}`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}
const students = async (like: string) => (await pool.query(
  `SELECT nombres, apellido_paterno, apellido_materno, nombre_completo, grado FROM students WHERE tenant_id = $1 AND nombre_completo LIKE $2 ORDER BY id`,
  [tenantId, `%${like}%`])).rows;

describe("Lector de CSV y nombres", () => {
  it("SI-01: comas y comillas dentro de campos, CRLF, saltos de línea y BOM", () => {
    const text = '﻿Nombre Completo,CURP,Grado\r\n"García López, Ana ""Nena""",,1\r\n"Línea\nDos",,2\r\n\r\nSimple,,3';
    expect(parseCsv(text)).toEqual([
      ["Nombre Completo", "CURP", "Grado"],
      ['García López, Ana "Nena"', "", "1"],
      ["Línea\nDos", "", "2"],
      ["Simple", "", "3"],
    ]);
    expect(csvToObjects(text)[0]["Nombre Completo"]).toBe('García López, Ana "Nena"');
    expect(Object.keys(csvToObjects(text)[0])[0], "el BOM no queda en el primer encabezado").toBe("Nombre Completo");
  });

  it("SI-02: separación del nombre completo", () => {
    expect(splitStudentName("Ana María López Pérez")).toEqual({ nombres: "Ana María", apellido_paterno: "López", apellido_materno: "Pérez" });
    expect(splitStudentName("Ana López")).toEqual({ nombres: "Ana", apellido_paterno: "López", apellido_materno: null });
    expect(splitStudentName("Ana")).toEqual({ nombres: "Ana", apellido_paterno: null, apellido_materno: null });
    expect(splitStudentName("López Pérez, Ana María")).toEqual({ nombres: "Ana María", apellido_paterno: "López", apellido_materno: "Pérez" });
    expect(splitStudentName("  Ana   López  ")).toEqual({ nombres: "Ana", apellido_paterno: "López", apellido_materno: null });
  });
});

describe("Importación y edición de alumnos", () => {
  beforeAll(async () => {
    tenantId = (await pool.query(`INSERT INTO tenants (nombre_legal, rfc) VALUES ($1,$2) RETURNING id`, [`SI Tenant ${ts}`, `SI${ts}`.slice(0, 13)])).rows[0].id;
    campusId = (await pool.query(`INSERT INTO campuses (nombre, tenant_id) VALUES ($1,$2) RETURNING id`, [`Campus SI ${ts}`, tenantId])).rows[0].id;
    userId = (await pool.query(
      `INSERT INTO users (tenant_id, campus_id, name, email, password_hash, role)
       VALUES ($1,$2,'SI Admin',$3,'$2b$10$fakehashfortestonly000000000000000','administrador_campus') RETURNING id`,
      [tenantId, campusId, `si-${ts}@test.com`])).rows[0].id;
    token = jwt.sign({ id: userId, email: `si-${ts}@test.com`, role: "administrador_campus", campus_id: campusId, tenant_id: tenantId }, JWT_SECRET, { expiresIn: "1h" });
    studentId = (await pool.query(
      `INSERT INTO students (tenant_id, campus_id, nombres, apellido_paterno, apellido_materno, nombre_completo, nivel_escolar, grado, grupo, id_referencia, status)
       VALUES ($1,$2,'Luisa','Original','Segunda','Luisa Original Segunda','Primaria','3°','A',$3,'activo') RETURNING id`, [tenantId, campusId, `SI-${ts}`])).rows[0].id;
  });
  afterAll(async () => {
    await pool.query(`DELETE FROM students WHERE tenant_id = $1`, [tenantId]);
    await pool.query(`DELETE FROM users WHERE tenant_id = $1`, [tenantId]);
    await pool.query(`DELETE FROM campuses WHERE tenant_id = $1`, [tenantId]);
    await pool.query(`DELETE FROM tenants WHERE id = $1`, [tenantId]);
  });

  it("SI-03: importación legada: coma entre comillas, apellidos, simulación y reimportación", async () => {
    const tag = `Importado${ts}`;
    const file = `Nombre Completo,CURP,Grado,Grupo,Estatus\n"Pérez Ruiz ${tag}, Hijo",,1,A,activo\nMaría ${tag} Dos Tres,,2,B,activo\n`;

    const dry = await upload("/api/admin/students/import?dry_run=true", file);
    expect(dry.status).toBe(200);
    expect(dry.body.successful).toBe(2);
    expect(await students(tag), "la simulación no escribe").toHaveLength(0);

    const real = await upload("/api/admin/students/import", file);
    expect(real.status).toBe(200);
    expect(real.body.skipped_duplicates ?? 0).toBe(0);
    const rows = await students(tag);
    expect(rows).toHaveLength(2);
    const hijo = rows.find((r) => r.nombres === "Hijo")!;
    expect(hijo, "la coma entre comillas no parte la fila").toBeTruthy();
    expect(hijo.apellido_paterno).toBe("Pérez");
    expect(hijo.apellido_materno).toBe(`Ruiz ${tag}`);
    expect(hijo.nombre_completo).toBe(`Hijo Pérez Ruiz ${tag}`);
    for (const r of rows) expect(r.apellido_paterno, "el apellido se separa del nombre").toBeTruthy();

    const again = await upload("/api/admin/students/import", file);
    expect(again.status).toBe(200);
    expect(again.body.message).toBeDefined();
    expect(await students(tag), "reimportar no duplica").toHaveLength(2);
    const dryAgain = await upload("/api/admin/students/import?dry_run=true", file);
    expect(dryAgain.body.successful).toBe(0);
    expect(dryAgain.body.skipped_duplicates).toBe(2);
  });

  it("SI-04: editar un apellido recompone el nombre completo; editar otro dato lo conserva", async () => {
    const patch = (data: object) => fetch(`${BASE}/api/admin/students/${studentId}`, {
      method: "PATCH", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(data),
    });
    const nombreCompleto = async () => (await pool.query(`SELECT nombre_completo FROM students WHERE id = $1`, [studentId])).rows[0].nombre_completo;
    expect((await patch({ apellido_paterno: "Nuevo" })).status).toBe(200);
    expect(await nombreCompleto()).toBe("Luisa Nuevo Segunda");
    expect((await patch({ nombres: "Luisa Fernanda", apellido_materno: "" })).status).toBe(200);
    expect(await nombreCompleto()).toBe("Luisa Fernanda Nuevo Segunda");
    expect((await patch({ grado: "4°" })).status).toBe(200);
    expect(await nombreCompleto(), "otro dato no toca el nombre").toBe("Luisa Fernanda Nuevo Segunda");
  });

  it("SI-05: la importación incremental da el mismo resultado con y sin BOM", async () => {
    const encabezado = "nombre_completo,curp,fecha_nacimiento,grado,grupo,nivel_academico,status,fecha_ingreso,observaciones";
    const texto = [
      encabezado,
      `SI Bom ${ts} Uno,GOMC010101HDFRRNA1,2015-01-11,1ro Primaria,A,PRIMARIA,Activo,2026-08-15,SI`,
      `SI Bom ${ts} Dos,PEGJ900101HDFRRN09,2015-02-12,2do Primaria,A,PRIMARIA,Activo,2026-08-15,SI`,
    ].join("\n");
    const sinBom = await upload("/api/import/data/estudiantes/estudiantes?dry_run=true", texto);
    const conBom = await upload("/api/import/data/estudiantes/estudiantes?dry_run=true", "﻿" + texto);
    expect(sinBom.body.successful, "sin BOM").toBe(2);
    expect(conBom.body.successful, "con BOM").toBe(2);
    expect(conBom.body.failed).toBe(sinBom.body.failed);
  });
});
