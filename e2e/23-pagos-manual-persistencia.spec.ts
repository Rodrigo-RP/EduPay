/**
 * Cobro en efectivo en Caja — evidencia de persistencia y anti-duplicación. Pagos es solo lectura.
 *
 * Recorrido: UI real → servidor confirma pero red falla → UI conserva datos →
 * reintento UI idempotente → recibo con datos reales → Neon → recarga.
 */
import { expect, test } from "@playwright/test";
import { loginAsAdmin, staffApiLogin, SUPERADMIN_EMAIL, ADMIN_PASSWORD } from "./helpers/auth";
import { pool as db } from "../server/db";

const BASE = "http://localhost:5000";
let fixture: {
  chargeId: number;
  studentId: number;
  studentName: string;
  studentGrade: string;
  studentReference: string;
  conceptName: string;
  amountCentavos: number;
  originalStatus: string;
} | null = null;
let paymentId = 0;
let onboardingWasComplete = false;

test.beforeAll(async ({ request }) => {
  const login = await staffApiLogin(request, SUPERADMIN_EMAIL, ADMIN_PASSWORD, BASE);
  expect(login.status()).toBe(200);
  const { token } = await login.json();
  const seed = await request.post(`${BASE}/api/demo/seed`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(seed.status()).toBe(200);

  const campus = await db.query("SELECT onboarding_completado FROM campuses WHERE id = 1");
  onboardingWasComplete = Boolean(campus.rows[0]?.onboarding_completado);
  await db.query("UPDATE campuses SET onboarding_completado = true WHERE id = 1");

  const selected = await db.query(
    `SELECT c.id AS charge_id, c.estado, s.id AS student_id, s.nombre_completo,
            s.grado, s.id_referencia, co.nombre AS concept_name,
            c.monto_base_centavos + COALESCE(c.recargo_aplicado_centavos, 0)
              - COALESCE(SUM(pa.amount_centavos), 0)::bigint AS saldo_centavos
       FROM charges c
       JOIN students s ON s.id = c.student_id
       JOIN concepts co ON co.id = c.concept_id
       LEFT JOIN payment_applications pa ON pa.charge_id = c.id
      WHERE s.campus_id = 1
        AND c.estado NOT IN ('pagado', 'cancelado')
      GROUP BY c.id, s.id, co.id
     HAVING COALESCE(SUM(pa.amount_centavos), 0) = 0
      ORDER BY c.id
      LIMIT 1`,
  );
  expect(selected.rows).toHaveLength(1);
  const row = selected.rows[0] as any;
  fixture = {
    chargeId: Number(row.charge_id),
    studentId: Number(row.student_id),
    studentName: row.nombre_completo,
    studentGrade: row.grado,
    studentReference: row.id_referencia,
    conceptName: row.concept_name,
    amountCentavos: Math.min(Number(row.saldo_centavos), 12_345),
    originalStatus: row.estado,
  };
});

test.afterAll(async () => {
  if (paymentId) {
    await db.query("DELETE FROM payments WHERE id = $1", [paymentId]);
  }
  if (fixture) {
    await db.query("UPDATE charges SET estado = $1 WHERE id = $2", [fixture.originalStatus, fixture.chargeId]);
  }
  await db.query("UPDATE campuses SET onboarding_completado = $1 WHERE id = 1", [onboardingWasComplete]);
});

test("PM-01: Caja confirma pago real, evita reintento duplicado y genera recibo del alumno seleccionado", async ({ page }) => {
  expect(fixture).not.toBeNull();
  const data = fixture!;
  await loginAsAdmin(page);
  // Pagos es solo lectura: no ofrece registrar pagos y manda a Caja.
  await page.evaluate(() => {
    window.history.pushState({}, "", "/pagos");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await page.getByRole("heading", { name: "Gestión de Pagos", exact: true }).waitFor({ state: "visible", timeout: 20_000 });
  await expect(page.getByRole("button", { name: /^registrar pago$/i })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /cobrar en caja/i })).toBeVisible();

  await page.evaluate(() => {
    window.history.pushState({}, "", "/caja-conciliacion");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  const form = page.getByRole("tabpanel").first();
  // La pestaña de efectivo es un componente interno que se vuelve a montar cuando llegan las consultas de la página
  // y cierra el buscador a media selección; se reintenta abrir y elegir hasta que el alumno quede seleccionado.
  await expect(async () => {
    await page.keyboard.press("Escape");
    await form.getByLabel("Estudiante").click({ timeout: 3_000 });
    await page.getByTestId(`manual-payment-student-${data.studentId}`).click({ timeout: 3_000 });
    await expect(form.getByLabel("Estudiante")).not.toHaveText(/buscar estudiante/i, { timeout: 1_000 });
  }).toPass({ timeout: 25_000 });
  await form.getByLabel(/concepto a pagar/i).click();
  await page.getByTestId(`manual-payment-charge-${data.chargeId}`).click();
  await form.getByLabel(/monto recibido/i).fill((data.amountCentavos / 100).toFixed(2));
  await form.getByLabel(/recibido por/i).fill("E2E Caja");
  await form.getByLabel(/observaciones/i).fill("E2E pago confirmado");

  // El servidor recibe y confirma la primera solicitud, pero la interfaz recibe
  // una falla de red. El retry debe reutilizar la misma clave de idempotencia.
  await page.route("**/api/caja/pago-efectivo", async (route) => {
    const persistedResponse = await route.fetch();
    const persistedPayload = await persistedResponse.json() as { payment_id?: number };
    paymentId = Number(persistedPayload.payment_id || 0);
    await route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ message: "Falla de red simulada después de confirmar" }),
    });
  });
  await form.getByRole("button", { name: /registrar pago y emitir recibo/i }).click();
  await expect(page.getByText("Error al registrar pago", { exact: true })).toBeVisible();
  await expect(form.getByLabel(/monto recibido/i)).toHaveValue((data.amountCentavos / 100).toFixed(2));
  await expect(page.getByRole("dialog", { name: /opciones de recibo fiscal/i })).not.toBeVisible();

  await page.unroute("**/api/caja/pago-efectivo");
  const retried = page.waitForResponse("**/api/caja/pago-efectivo");
  await form.getByRole("button", { name: /registrar pago y emitir recibo/i }).click();
  const retryResponse = await retried;
  expect(retryResponse.status()).toBeLessThan(300);
  const saved = await retryResponse.json() as { payment_id: number; monto_centavos: number; idempotent?: boolean };
  // El primer intento ya se había confirmado: el reintento repite esa misma operación, no cobra otra vez.
  expect(saved.idempotent).toBe(true);
  expect(saved.payment_id).toBe(paymentId);
  paymentId = saved.payment_id;

  await expect(page.getByText("Pago registrado", { exact: true })).toBeVisible();
  const receipt = page.getByRole("dialog", { name: /opciones de recibo fiscal/i });
  await expect(receipt).toBeVisible();
  const receiptPreview = receipt.frameLocator('iframe[title="Vista previa del recibo"]');
  const receiptBody = receiptPreview.locator("body");
  await expect(receiptBody).toContainText(data.studentName);
  await expect(receiptBody).toContainText(data.studentGrade);
  await expect(receiptBody).toContainText(data.studentReference);
  await expect(receiptBody).toContainText(data.conceptName);

  // Neon directo: un intento confirmado y una única aplicación al cargo.
  const persisted = await db.query(
    `SELECT p.id, p.charge_id, p.monto_centavos, p.estado,
            COUNT(pa.id)::int AS applications
       FROM payments p
       LEFT JOIN payment_applications pa ON pa.payment_id = p.id
      WHERE p.id = $1
      GROUP BY p.id`,
    [paymentId],
  );
  expect(persisted.rows).toHaveLength(1);
  expect(Number(persisted.rows[0].charge_id)).toBe(data.chargeId);
  expect(Number(persisted.rows[0].monto_centavos)).toBe(data.amountCentavos);
  expect(persisted.rows[0].estado).toBe("exitoso");
  expect(Number(persisted.rows[0].applications)).toBe(1);

  await receipt.getByRole("button", { name: /close/i }).click().catch(() => {});
  // La lista de pagos vive en /pagos (solo lectura); Caja no la consulta. Se entra ahí con la sesión guardada.
  const reloadedPayments = page.waitForResponse("**/api/payments");
  await page.goto("/pagos");
  await page.getByRole("heading", { name: "Gestión de Pagos", exact: true }).waitFor({ state: "visible", timeout: 20_000 });
  const payments = await (await reloadedPayments).json() as Array<{ id: number }>;
  expect(payments.some((payment) => Number(payment.id) === paymentId)).toBe(true);
});