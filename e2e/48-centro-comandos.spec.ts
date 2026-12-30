import { test, expect, type Page } from "@playwright/test";
import { loginAsAdmin, ADMIN_EMAIL } from "./helpers/auth";
import { pool as db } from "../server/db";

// CC — Centro de Comandos (CMD-01, CMD-03, CMD-04, CMD-05 de docs/REVISION-PANTALLAS-BITACORA.md).
// Las cifras de los casos CC-01 y CC-02 se simulan con route(); CC-03 compara la pantalla contra la base de pruebas.

let campusId = 0;
let tenantId = 0;
let onboardingWasComplete = false;
test.beforeAll(async () => {
  const scope = await db.query("SELECT campus_id, tenant_id FROM users WHERE email = $1 LIMIT 1", [ADMIN_EMAIL]);
  expect(scope.rows).toHaveLength(1);
  campusId = Number(scope.rows[0].campus_id);
  tenantId = Number(scope.rows[0].tenant_id);
  const campus = await db.query("SELECT onboarding_completado FROM campuses WHERE id = $1", [campusId]);
  onboardingWasComplete = Boolean(campus.rows[0]?.onboarding_completado);
  await db.query("UPDATE campuses SET onboarding_completado = true WHERE id = $1", [campusId]);
});
test.afterAll(async () => {
  await db.query("UPDATE campuses SET onboarding_completado = $1 WHERE id = $2", [onboardingWasComplete, campusId]);
});

const CEROS = {
  facturado_mes: 0, cobrado_mes: 0, tasa_cobro: 0, mora: 0, vencido_centavos: 0, estudiantes: 0,
  spei_pendientes: 0, cfdi_pendientes: 0, deudores_criticos: 0, cuotas_vencidas: 0, becas_por_vencer: 0,
};

async function abrirComandos(page: Page, resumen?: Record<string, number | null>) {
  if (resumen) {
    await page.route("**/api/dashboard/comandos", route => route.fulfill({
      status: 200, contentType: "application/json", body: JSON.stringify({ resumen }),
    }));
  }
  await loginAsAdmin(page);
  await page.evaluate(() => window.history.pushState({}, "", "/comandos-contador"));
  await expect(page.getByRole("heading", { name: "Centro de Comandos" })).toBeVisible();
}

test("CC-01: una cifra en cero se muestra en cero y la palomita solo sale con un conteo real de 0", async ({ page }) => {
  await abrirComandos(page, CEROS);
  await expect(page.getByTestId("kpi-facturado")).toContainText("$0.00");
  await expect(page.getByTestId("kpi-tasa-cobro")).toContainText("0%");
  await expect(page.getByTestId("kpi-mora")).toContainText("0%");
  for (const tipo of ["conciliacion", "cfdi", "deudores", "planes", "becas"]) {
    await expect(page.getByTestId(`tarea-${tipo}`)).toHaveAttribute("data-cantidad", "0");
  }
  await expect(page.getByText("Sin permiso")).toHaveCount(0);
});

test("CC-02: lo que el rol no puede ver sale como 'Sin permiso', no como cero ni como tarea atendida", async ({ page }) => {
  await abrirComandos(page, {
    ...CEROS, facturado_mes: null, cobrado_mes: null, tasa_cobro: null, mora: null, vencido_centavos: null,
    becas_por_vencer: null, cfdi_pendientes: 3, deudores_criticos: 2, estudiantes: 40,
  });
  await expect(page.getByTestId("kpi-facturado")).toContainText("Sin permiso");
  await expect(page.getByTestId("kpi-mora")).toContainText("Sin permiso");
  await expect(page.getByTestId("kpi-estudiantes")).toContainText("40");
  await expect(page.getByTestId("tarea-becas")).toHaveAttribute("data-cantidad", "sin-permiso");
  await expect(page.getByTestId("tarea-becas")).toContainText("Sin permiso para ver este dato");
  await expect(page.getByTestId("tarea-cfdi")).toHaveAttribute("data-cantidad", "3");
  await expect(page.getByTestId("tarea-deudores")).toHaveAttribute("data-cantidad", "2");
  // La tarea sin permiso no es un enlace.
  await page.getByTestId("tarea-becas").click();
  await expect(page).toHaveURL(/\/comandos-contador$/);
});

test("CC-03: las tareas coinciden con la base y los atajos abren la pestaña correcta", async ({ page }) => {
  const cfdi = await db.query(
    `SELECT COUNT(*)::int AS cnt FROM payments p JOIN charges ch ON ch.id = p.charge_id JOIN students s ON s.id = ch.student_id
      WHERE s.campus_id = $1 AND s.tenant_id = $2 AND p.tenant_id = $2 AND ch.tenant_id = $2 AND p.estado = 'exitoso'
        AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.payment_id = p.id)`, [campusId, tenantId]);
  const spei = await db.query(
    `SELECT COUNT(*)::int AS cnt FROM bank_transactions WHERE campus_id = $1 AND tenant_id = $2 AND estado_conciliacion = 'pendiente'`,
    [campusId, tenantId]);
  await abrirComandos(page);
  await expect(page.getByTestId("tarea-cfdi")).toHaveAttribute("data-cantidad", String(cfdi.rows[0].cnt));
  await expect(page.getByTestId("tarea-conciliacion")).toHaveAttribute("data-cantidad", String(spei.rows[0].cnt));
  await expect(page.getByText("Sin permiso")).toHaveCount(0);

  await page.getByTestId("tarea-cfdi").click();
  await expect(page).toHaveURL(/\/fiscal-contable\?tab=timbrado-lote$/);
  await expect(page.getByRole("tab", { name: "Timbrado masivo", exact: true })).toHaveAttribute("aria-selected", "true");

  await page.goBack();
  await page.getByTestId("tarea-conciliacion").click();
  await expect(page).toHaveURL(/\/caja-conciliacion\?tab=conciliacion$/);
  await expect(page.getByRole("tab", { name: /Conciliación automática/ })).toHaveAttribute("aria-selected", "true");
});
