/**
 * Estudiantes — filtro por nivel con datos como los deja el Dashboard.
 *
 * Los alumnos que llegan del Dashboard traen `nivel_escolar` en minúsculas ("primaria"); las opciones predefinidas de la pantalla
 * están capitalizadas ("Primaria"). Con una igualdad exacta, elegir "Primaria" no mostraba a nadie.
 */
import { expect, test, type Page } from "@playwright/test";
import { loginAsAdmin, ADMIN_EMAIL } from "./helpers/auth";
import { pool as db } from "../server/db";

const suffix = `${Date.now()}`;
const nombrePrimaria = `Filtro Primaria ${suffix}`;
const nombreSecundaria = `Filtro Secundaria ${suffix}`;

let authToken = "";
let authUser = "";
let campusId = 0;
let tenantId = 0;
let onboardingWasComplete = false;
const studentIds: number[] = [];

async function restoreSession(page: Page) {
  await page.goto("/");
  await page.evaluate(({ token, user }) => {
    localStorage.setItem("auth_token", token);
    localStorage.setItem("auth_type", "user");
    localStorage.setItem("auth_user", user);
  }, { token: authToken, user: authUser });
  await page.reload();
  await page.locator('aside a[href="/"]').waitFor({ state: "visible", timeout: 20_000 });
}

test.describe.configure({ mode: "serial" });

test.describe("Estudiantes — filtro por nivel", () => {
  test.beforeAll(async ({ browser }) => {
    const scope = await db.query("SELECT tenant_id, campus_id FROM users WHERE email = $1 LIMIT 1", [ADMIN_EMAIL]);
    tenantId = Number(scope.rows[0].tenant_id);
    campusId = Number(scope.rows[0].campus_id);
    const campus = await db.query("SELECT onboarding_completado FROM campuses WHERE id = $1", [campusId]);
    onboardingWasComplete = Boolean(campus.rows[0]?.onboarding_completado);
    await db.query("UPDATE campuses SET onboarding_completado = true WHERE id = $1", [campusId]);

    for (const [nombre, nivel, grado] of [[nombrePrimaria, "primaria", "3"], [nombreSecundaria, "secundaria", "1"]]) {
      const r = await db.query(
        `INSERT INTO students (tenant_id, campus_id, nombres, apellido_paterno, nombre_completo, id_referencia, nivel_escolar, grado, grupo, status)
         VALUES ($1,$2,$3,'E2E',$3,$4,$5,$6,'A','activo') RETURNING id`,
        [tenantId, campusId, nombre, `E2E-FN-${suffix}-${nivel}`, nivel, grado]);
      studentIds.push(Number(r.rows[0].id));
    }

    const page = await browser.newPage();
    await loginAsAdmin(page);
    ({ authToken, authUser } = await page.evaluate(() => ({
      authToken: localStorage.getItem("auth_token") || "",
      authUser: localStorage.getItem("auth_user") || "",
    })));
    await page.close();
    expect(authToken).not.toBe("");
  });

  test.afterAll(async () => {
    await db.query("DELETE FROM students WHERE id = ANY($1::int[])", [studentIds]);
    await db.query("UPDATE campuses SET onboarding_completado = $1 WHERE id = $2", [onboardingWasComplete, campusId]);
  });

  test("FN-01: elegir Primaria muestra a los alumnos de 'primaria' y no a los de 'secundaria'", async ({ page }) => {
    await restoreSession(page);
    await page.evaluate(() => {
      window.history.pushState({}, "", "/estudiantes");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await expect(page.getByText(/busca un estudiante/i).first()).toBeVisible();

    const nivel = page.locator("label", { hasText: /^Nivel$/ }).locator("xpath=..").getByRole("combobox");
    await nivel.click();
    // Las opciones no se repiten por diferir en mayúsculas: solo una "Primaria".
    await expect(page.getByRole("option", { name: /^primaria$/i })).toHaveCount(1);
    await page.getByRole("option", { name: /^primaria$/i }).click();

    await expect(page.getByText(nombrePrimaria).first()).toBeVisible();
    await expect(page.getByText(nombreSecundaria)).toHaveCount(0);
    await expect(page.getByText(/sin resultados/i)).toHaveCount(0);
  });

  test("FN-02: la tarjeta del alumno no ofrece edición (los alumnos se editan en el Dashboard)", async ({ page }) => {
    await restoreSession(page);
    await page.evaluate(() => {
      window.history.pushState({}, "", "/estudiantes");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await page.getByPlaceholder(/buscar por nombre/i).fill(nombrePrimaria);
    const tarjeta = page.locator("div.grid > div").filter({ hasText: nombrePrimaria }).first();
    await expect(tarjeta).toBeVisible();
    // Desde la fase 1-3 EduPay solo consulta alumnos: ni botón ni diálogo de edición (PATCH responde 410, ver SI-04).
    await expect(tarjeta.getByRole("button", { name: /editar/i })).toHaveCount(0);
    await expect(tarjeta.getByTitle(/editar/i)).toHaveCount(0);
    await expect(page.getByText("Editar alumno")).toHaveCount(0);
  });
});
