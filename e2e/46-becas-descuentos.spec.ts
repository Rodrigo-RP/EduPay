import { test, expect, type Page } from "@playwright/test";
import { ADMIN_EMAIL, loginAsAdmin } from "./helpers/auth";
import { pool as db } from "../server/db";
import { cicloEscolarActual } from "../server/lib/cifras";

/**
 * Becas y Descuentos: la lista carga con datos reales, el estado refleja la vigencia, el ahorro es del ciclo vigente,
 * el reporte baja un CSV real, un 403 se explica como falta de permiso y la asignación individual busca alumnos por nombre.
 */
let tenantId = 0;
let campusId = 0;
let onboarding = false;
let typeId = 0;
let conceptId = 0;
const ids = { vigente: 0, vencida: 0, nuevo: 0 };
const suffix = Date.now().toString(36);
const nombreTipo = `Tipo E2E Beca ${suffix}`;
const nombres = {
  vigente: `Alumno E2E Beca Vigente ${suffix}`,
  vencida: `Alumno E2E Beca Vencida ${suffix}`,
  nuevo: `Alumno E2E Beca Nuevo ${suffix}`,
};

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const scope = await db.query("SELECT campus_id, tenant_id FROM users WHERE email = $1 LIMIT 1", [ADMIN_EMAIL]);
  campusId = Number(scope.rows[0].campus_id);
  tenantId = Number(scope.rows[0].tenant_id);
  const row = await db.query("SELECT onboarding_completado FROM campuses WHERE id = $1", [campusId]);
  onboarding = Boolean(row.rows[0].onboarding_completado);
  await db.query("UPDATE campuses SET onboarding_completado = true WHERE id = $1", [campusId]);

  const alumno = async (clave: keyof typeof nombres) =>
    Number((await db.query(
      `INSERT INTO students (tenant_id, campus_id, nombres, apellido_paterno, nombre_completo, id_referencia, nivel_escolar, grado, grupo, status)
       VALUES ($1,$2,'Alumno','Beca',$3,$4,'Primaria','2°','B','activo') RETURNING id`,
      [tenantId, campusId, nombres[clave], `E2E-BEC-${clave}-${suffix}`],
    )).rows[0].id);
  ids.vigente = await alumno("vigente");
  ids.vencida = await alumno("vencida");
  ids.nuevo = await alumno("nuevo");

  typeId = Number((await db.query(
    `INSERT INTO scholarship_types (campus_id, nombre, categoria, algoritmo, activo) VALUES ($1,$2,'academica','manual',true) RETURNING id`,
    [campusId, nombreTipo],
  )).rows[0].id);
  conceptId = Number((await db.query(
    `INSERT INTO concepts (tenant_id, campus_id, nombre, tipo, periodicidad, monto_centavos)
     VALUES ($1,$2,$3,'colegiatura','mensual',100000) RETURNING id`,
    [tenantId, campusId, `Colegiatura E2E Beca ${suffix}`],
  )).rows[0].id);

  const beca = (student: number, pct: number, fin: string) => db.query(
    `INSERT INTO scholarships (student_id, tenant_id, porcentaje, vigencia_inicio, vigencia_fin, motivo, scholarship_type_id)
     VALUES ($1,$2,$3,'2000-01-01',$4,'E2E',$5)`,
    [student, tenantId, pct, fin, typeId],
  );
  await beca(ids.vigente, 40, "2099-12-31");
  await beca(ids.vencida, 20, "2020-01-01");
  await db.query(
    `INSERT INTO charges (tenant_id, student_id, concept_id, ciclo_escolar, fecha_emision, fecha_vencimiento,
                          monto_base_centavos, beca_aplicada, recargo_aplicado_centavos, estado)
     VALUES ($1,$2,$3,$4,'2020-01-15','2020-02-15',100000,40,0,'pendiente')`,
    [tenantId, ids.vigente, conceptId, cicloEscolarActual()],
  );
});

test.afterAll(async () => {
  const alumnos = [ids.vigente, ids.vencida, ids.nuevo].filter(Boolean);
  await db.query("DELETE FROM audit_log WHERE tenant_id = $1 AND entity_type = 'scholarship' AND metadata::text LIKE $2", [tenantId, `%${suffix}%`]).catch(() => {});
  await db.query("DELETE FROM charges WHERE student_id = ANY($1::int[])", [alumnos]);
  await db.query("DELETE FROM scholarships WHERE student_id = ANY($1::int[])", [alumnos]);
  await db.query("DELETE FROM concepts WHERE id = $1", [conceptId]);
  await db.query("DELETE FROM scholarship_types WHERE id = $1", [typeId]);
  await db.query("DELETE FROM students WHERE id = ANY($1::int[])", [alumnos]);
  if (campusId) await db.query("UPDATE campuses SET onboarding_completado = $1 WHERE id = $2", [onboarding, campusId]);
});

async function abrirBecas(page: Page) {
  await loginAsAdmin(page);
  await page.evaluate(() => {
    window.history.pushState({}, "", "/becas");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await page.getByRole("heading", { name: "Gestión Administrativa de Becas y Descuentos" }).waitFor({ state: "visible", timeout: 20_000 });
}

test("BE-01: la lista distingue activa y vencida, filtra por nombre y ya no ofrece maquetas", async ({ page }) => {
  await abrirBecas(page);
  await page.getByRole("tab", { name: "Estudiantes con Becas" }).click();
  await page.getByTestId("becas-buscar").fill(suffix);
  const vigente = page.getByTestId(`beca-asignacion-${await asignacionDe(ids.vigente)}`);
  const vencida = page.getByTestId(`beca-asignacion-${await asignacionDe(ids.vencida)}`);
  await expect(vigente).toContainText(nombres.vigente);
  await expect(vigente.getByText("Activa", { exact: true })).toBeVisible();
  await expect(vigente.getByRole("button", { name: "Suspender" })).toBeVisible();
  await expect(vencida).toContainText(nombres.vencida);
  await expect(vencida.getByText("Vencida", { exact: true })).toBeVisible();
  await expect(vencida.getByRole("button", { name: /suspender|reactivar/i })).toHaveCount(0);
  // El filtro por estado y la búsqueda se combinan.
  await page.getByLabel("Estado").click();
  await page.getByRole("option", { name: "Vencidas" }).click();
  await expect(vencida).toBeVisible();
  await expect(vigente).toHaveCount(0);
  // Lo que era maqueta ya no está.
  await expect(page.getByRole("button", { name: /documentos/i })).toHaveCount(0);
  await expect(page.getByText("Hermanos Inscritos")).toHaveCount(0);
  await page.getByRole("tab", { name: "Reportes y Control" }).click();
  for (const texto of ["Auditar Asignaciones", "Calcular Ahorro Total", "ACTIVA"]) {
    await expect(page.getByRole("button", { name: texto })).toHaveCount(0);
  }
});

async function asignacionDe(studentId: number) {
  return Number((await db.query("SELECT id FROM scholarships WHERE student_id = $1", [studentId])).rows[0].id);
}

test("BE-02: el reporte baja un CSV real con el ahorro del ciclo vigente", async ({ page }) => {
  await abrirBecas(page);
  await page.getByRole("tab", { name: "Reportes y Control" }).click();
  const descarga = page.waitForEvent("download");
  await page.getByTestId("becas-descargar-reporte").click();
  const archivo = await descarga;
  expect(archivo.suggestedFilename()).toMatch(/^reporte_becas_\d{4}-\d{4}_\d{4}-\d{2}-\d{2}\.csv$/);
  const stream = await archivo.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  const contenido = Buffer.concat(chunks).toString("utf8");
  expect(contenido.startsWith("\uFEFFTipo de beca,")).toBe(true);
  // Un alumno con beca vigente y 40% sobre $1,000.00: ahorro de $400.00; la beca vencida no cuenta como vigente.
  expect(contenido).toContain(`${nombreTipo},academica,Activo,1,400.00,0`);
});

test("BE-03: un 403 se explica como falta de permiso, sin ofrecer reintentar", async ({ page }) => {
  await loginAsAdmin(page);
  await page.route("**/api/scholarships", (route) =>
    route.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ message: "Sin permisos para consultar becas" }) }));
  await page.evaluate(() => window.history.pushState({}, "", "/becas"));
  await page.reload();
  const aviso = page.getByRole("alert").filter({ hasText: "Tu rol no tiene permiso para ver esta información" });
  await expect(aviso).toBeVisible();
  await expect(aviso.getByRole("button")).toHaveCount(0);
  await expect(page.getByText("No se pudieron cargar los datos")).toHaveCount(0);
});

test("BE-04: la asignación individual busca al alumno por nombre y queda guardada", async ({ page }) => {
  await abrirBecas(page);
  await page.getByRole("button", { name: "Asignar Beca" }).click();
  await page.locator("#estudiante").click();
  await page.getByPlaceholder("Escribe nombre, grado o matrícula…").fill(nombres.nuevo);
  await page.getByTestId(`beca-alumno-${ids.nuevo}`).click();
  await page.locator("#tipo_beca").click();
  await page.getByRole("option", { name: nombreTipo }).click();
  await page.locator("#porcentaje").fill("30");
  const respuesta = page.waitForResponse((r) => r.url().includes(`/api/admin/students/${ids.nuevo}/beca`) && r.request().method() === "POST");
  await page.getByRole("dialog").getByRole("button", { name: "Asignar Beca", exact: true }).click();
  expect((await respuesta).status()).toBe(201);
  const guardada = await db.query("SELECT porcentaje, scholarship_type_id FROM scholarships WHERE student_id = $1", [ids.nuevo]);
  expect(guardada.rows).toHaveLength(1);
  expect(Number(guardada.rows[0].porcentaje)).toBe(30);
  expect(Number(guardada.rows[0].scholarship_type_id)).toBe(typeId);
});
