import { test, expect, type Page } from "@playwright/test";
import { loginAsAdmin, ADMIN_EMAIL } from "./helpers/auth";
import { pool as db } from "../server/db";

// FC — Fiscal y Contable (FIS-06, FIS-08, FIS-09, FIS-10, FIS-11, FIS-16).
// Los datos de PAC y pagos se simulan con route(): no se llama a ningún proveedor ni se timbra nada real.

let campusId = 0;
let onboardingWasComplete = false;
test.beforeAll(async () => {
  const scope = await db.query("SELECT campus_id FROM users WHERE email = $1 LIMIT 1", [ADMIN_EMAIL]);
  expect(scope.rows).toHaveLength(1);
  campusId = Number(scope.rows[0].campus_id);
  const campus = await db.query("SELECT onboarding_completado FROM campuses WHERE id = $1", [campusId]);
  onboardingWasComplete = Boolean(campus.rows[0]?.onboarding_completado);
  await db.query("UPDATE campuses SET onboarding_completado = true WHERE id = $1", [campusId]);
});
test.afterAll(async () => {
  await db.query("UPDATE campuses SET onboarding_completado = $1 WHERE id = $2", [onboardingWasComplete, campusId]);
});

const PAGO = {
  id: 9001, estudiante: "Alumno Ficticio", guardian_nombre: "Tutora Ficticia",
  email: "tutora@ejemplo.test", monto_centavos: 150000, created_at: new Date().toISOString(),
};

async function mockPendientes(page: Page) {
  await page.route("**/api/fiscal/pendientes-cfdi*", route => route.fulfill({
    status: 200, contentType: "application/json",
    body: JSON.stringify({ pagos: [PAGO], total: 1, truncated: false }),
  }));
}
async function mockPac(page: Page, activo: boolean) {
  await page.route("**/api/fiscal/estado-pac", route => route.fulfill({
    status: 200, contentType: "application/json",
    body: JSON.stringify(activo
      ? { pac: "facturapi", estado: "activo", ambiente: "sandbox", rfc: "XAXX010101000", razon_social: "Escuela Ficticia", organizacion_id: "sandbox", timbres_disponibles: null, timbres_usados: null }
      : { pac: null, estado: "sin_configurar", ambiente: null, organizacion_id: null, timbres_disponibles: null, timbres_usados: null }),
  }));
}
async function abrirFiscal(page: Page, pestana: string) {
  await loginAsAdmin(page);
  await page.evaluate(() => window.history.pushState({}, "", "/fiscal-contable"));
  await page.getByRole("tab", { name: pestana, exact: true }).click();
}

test("FC-01: Timbrado masivo con el campus sin PAC avisa y no deja timbrar", async ({ page }) => {
  await mockPac(page, false);
  await mockPendientes(page);
  await abrirFiscal(page, "Timbrado masivo");
  await expect(page.getByText(/no tiene un PAC activo en sandbox/)).toBeVisible();
  await expect(page.getByText("1 pago sin CFDI — 0 seleccionados", { exact: true })).toBeVisible();
  await page.getByRole("checkbox", { name: "Seleccionar pago 9001" }).check();
  await expect(page.getByRole("button", { name: /^Timbrar/ })).toBeDisabled();
});

test("FC-02: el resultado del lote muestra el motivo por pago y no desaparece con el aviso", async ({ page }) => {
  await mockPac(page, true);
  await mockPendientes(page);
  let cuerpo: any = null;
  await page.route("**/api/fiscal/timbrar-lote", async route => {
    cuerpo = route.request().postDataJSON();
    await route.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify({
        timbrados: 0, errores: 1, total: 1,
        resultados: [{ payment_id: 9001, status: "error", motivo: "datos_iedu_incompletos" }],
      }),
    });
  });
  await abrirFiscal(page, "Timbrado masivo");
  await page.getByRole("checkbox", { name: "Seleccionar pago 9001" }).check();
  await page.getByRole("button", { name: "Timbrar 1 CFDI", exact: true }).click();
  const resultado = page.getByTestId("resultado-timbrado");
  await expect(resultado).toContainText("0 de 1 CFDI generados — 1 con error");
  await expect(resultado).toContainText("Pago 9001 (Alumno Ficticio)");
  await expect(resultado).toContainText("CURP");
  // El toast se cierra solo; el resultado debe seguir ahí (antes se perdía al remontar la pestaña).
  await page.waitForTimeout(1500);
  await expect(resultado).toBeVisible();
  expect(cuerpo).toEqual({ payment_ids: [9001] });
});

test("FC-03: un error al registrar el CSD no borra lo que el usuario ya escribió", async ({ page }) => {
  await mockPac(page, false);
  await abrirFiscal(page, "Integración PAC");
  const clave = page.getByLabel("Contraseña de la llave privada");
  await clave.fill("clave-ficticia-con-espacio ");
  await page.getByRole("button", { name: "Registrar CSD en sandbox" }).click();
  await expect(page.getByText("No se pudo registrar el CSD", { exact: true }).first()).toBeVisible();
  await expect(clave).toHaveValue("clave-ficticia-con-espacio ");
  await expect(page.getByText("Timbres disponibles: No disponible")).toBeVisible();
});

test("FC-04: Contadores Externos ofrece los últimos 12 meses y descarga un Excel real", async ({ page }) => {
  await abrirFiscal(page, "Contadores Externos");
  await expect(page.getByText("Tipo de reporte", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Reportes contables disponibles", { exact: true })).toHaveCount(0);
  await page.getByRole("combobox").click();
  await expect(page.getByRole("option")).toHaveCount(13);
  await expect(page.getByRole("option", { name: "Últimos 12 meses" })).toBeVisible();
  await expect(page.getByRole("option", { name: /Enero 2025/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  const [descarga] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Generar reporte para contador" }).click(),
  ]);
  expect(descarga.suggestedFilename()).toBe("reporte-contable-ultimos-12-meses.xlsx");
});

test("FC-05: Reportes SAT usa la misma definición de pendientes y un solo aviso de no disponible", async ({ page }) => {
  await page.route("**/api/fiscal/estadisticas-sat*", route => route.fulfill({
    status: 200, contentType: "application/json",
    body: JSON.stringify({
      total_cfdis: 0, emitidos: 0, cancelados: 0, pendientes: 2,
      pac: null, modo: "sin configurar", conexion_verificada: false, operacion_habilitada: false,
    }),
  }));
  await abrirFiscal(page, "Reportes SAT");
  await expect(page.getByText("Pagos pendientes de timbrar", { exact: true })).toBeVisible();
  await expect(page.getByText(/No disponible por ahora\./)).toHaveCount(1);
});

test("FC-06: Facturación Automática dice la verdad: no existe", async ({ page }) => {
  await abrirFiscal(page, "Facturación Automática");
  await expect(page.getByText("No disponible por ahora", { exact: true })).toBeVisible();
  await expect(page.getByText(/no emite CFDI al recibir un pago/)).toBeVisible();
  await expect(page.getByText(/Historial no disponible|Tasa no disponible|Tiempo no disponible/)).toHaveCount(0);
});
