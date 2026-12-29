import { test, expect, type Page } from "@playwright/test";
import { ADMIN_EMAIL, loginAsAdmin } from "./helpers/auth";
import { pool as db } from "../server/db";

/**
 * Catálogo de Productos: un fallo de lectura no se disfraza de catálogo vacío,
 * crear muestra precios con formato de moneda y "Sin precio", editar con un código repetido
 * muestra el mensaje del servidor y cada cambio queda en la auditoría.
 */
let campusId = 0;
let tenantId = 0;
let onboarding = false;
const suffix = Date.now().toString(36);
const codigoA = `E2E-CAT-${suffix}-A`;
const codigoB = `E2E-CAT-${suffix}-B`;
const nombreA = `Producto E2E ${suffix}`;

test.beforeAll(async () => {
  const scope = await db.query("SELECT campus_id, tenant_id FROM users WHERE email = $1 LIMIT 1", [ADMIN_EMAIL]);
  campusId = Number(scope.rows[0].campus_id);
  tenantId = Number(scope.rows[0].tenant_id);
  const row = await db.query("SELECT onboarding_completado FROM campuses WHERE id = $1", [campusId]);
  onboarding = Boolean(row.rows[0].onboarding_completado);
  await db.query("UPDATE campuses SET onboarding_completado = true WHERE id = $1", [campusId]);
});

test.afterAll(async () => {
  const ids = (await db.query("SELECT id FROM products WHERE campus_id = $1 AND codigo = ANY($2::text[])", [campusId, [codigoA, codigoB]])).rows.map((r: any) => Number(r.id));
  if (ids.length) await db.query("DELETE FROM audit_log WHERE tenant_id = $1 AND entity_type = 'product' AND entity_id = ANY($2::int[])", [tenantId, ids]);
  await db.query("DELETE FROM products WHERE campus_id = $1 AND codigo = ANY($2::text[])", [campusId, [codigoA, codigoB]]);
  if (campusId) await db.query("UPDATE campuses SET onboarding_completado = $1 WHERE id = $2", [onboarding, campusId]);
});

async function abrirCatalogo(page: Page) {
  await loginAsAdmin(page);
  await page.evaluate(() => {
    window.history.pushState({}, "", "/catalogo-productos");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await page.getByRole("heading", { name: "Catálogo de Productos", exact: true }).waitFor({ state: "visible", timeout: 20_000 });
}

test("CP-01: si la lectura falla se muestra el error con Reintentar, no un catálogo vacío", async ({ page }) => {
  await loginAsAdmin(page);
  let llamadas = 0;
  await page.route("**/api/products", async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    llamadas++;
    await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ message: "Falla simulada del catálogo" }) });
  });
  await page.evaluate(() => window.history.pushState({}, "", "/catalogo-productos"));
  await page.reload();
  const alerta = page.getByRole("alert").filter({ hasText: "No se pudo cargar el catálogo" });
  await expect(alerta).toBeVisible();
  await expect(alerta).toContainText("Falla simulada del catálogo");
  await expect(page.getByText("No hay productos en este catálogo")).toHaveCount(0);
  const antes = llamadas;
  await page.getByRole("button", { name: "Reintentar", exact: true }).click();
  await expect.poll(() => llamadas).toBeGreaterThan(antes);
  await expect(alerta).toBeVisible();
});

test("CP-02: crear con precios parciales, editar con código repetido y auditoría", async ({ page }) => {
  await abrirCatalogo(page);

  // Alta por la interfaz: solo Kinder lleva precio.
  await page.getByRole("button", { name: /agregar producto/i }).click();
  const dialogo = page.getByRole("dialog", { name: /crear nuevo producto/i });
  await dialogo.getByLabel(/código del producto/i).fill(codigoA);
  await dialogo.getByLabel(/nombre del producto/i).fill(nombreA);
  await dialogo.getByLabel("Kinder").fill("300.5");
  await dialogo.getByRole("combobox", { name: /categoría/i }).click();
  await page.getByRole("option", { name: "Otros", exact: true }).click();
  await dialogo.getByRole("button", { name: /crear producto/i }).click();
  await expect(page.getByText("Producto creado", { exact: true }).first()).toBeVisible();

  const fila = page.getByTestId(`producto-${codigoA}`);
  await expect(fila).toContainText("$300.50");
  await expect(fila.getByText("Sin precio")).toHaveCount(3);

  const creado = await db.query("SELECT id, precio_kinder, precio_primaria FROM products WHERE campus_id = $1 AND codigo = $2", [campusId, codigoA]);
  expect(creado.rows).toHaveLength(1);
  expect(Number(creado.rows[0].precio_kinder)).toBe(30_050);
  expect(Number(creado.rows[0].precio_primaria)).toBe(0);
  const productoId = Number(creado.rows[0].id);

  // Otro producto del campus con el código al que se intentará cambiar.
  await db.query(
    "INSERT INTO products (campus_id, tenant_id, codigo, nombre, categoria) VALUES ($1, $2, $3, $4, 'OTROS')",
    [campusId, tenantId, codigoB, `Producto E2E B ${suffix}`],
  );

  await fila.getByRole("button", { name: `Editar ${nombreA}` }).click();
  const edicion = page.getByRole("dialog", { name: /editar producto/i });
  await edicion.getByLabel(/código del producto/i).fill(codigoB);
  await edicion.getByRole("button", { name: /actualizar producto/i }).click();
  await expect(page.getByText("Ya existe un producto con ese código en este campus").first()).toBeVisible();
  const intacto = await db.query("SELECT codigo FROM products WHERE id = $1", [productoId]);
  expect(intacto.rows[0].codigo).toBe(codigoA);

  // Cambio válido de precio: queda en la auditoría con el valor anterior y el nuevo.
  await edicion.getByLabel(/código del producto/i).fill(codigoA);
  await edicion.getByLabel("Primaria").fill("420");
  await edicion.getByRole("button", { name: /actualizar producto/i }).click();
  await expect(page.getByText("Producto actualizado", { exact: true }).first()).toBeVisible();
  const auditoria = await db.query(
    "SELECT action, previous_value, new_value FROM audit_log WHERE tenant_id = $1 AND entity_type = 'product' AND entity_id = $2 ORDER BY id",
    [tenantId, productoId],
  );
  expect(auditoria.rows.map((r: any) => r.action)).toEqual(["product.created", "product.updated"]);
  expect(JSON.parse(auditoria.rows[1].previous_value)).toEqual({ precio_primaria: 0 });
  expect(JSON.parse(auditoria.rows[1].new_value)).toEqual({ precio_primaria: 42_000 });
});
