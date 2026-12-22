/**
 * TESTS — Mensajes de error hacia el cliente (auditoría de consultas SQL, dic-2026)
 *
 * PE-01..PE-04: publicErrorMessage conserva el mensaje de los errores propios y oculta el de PostgreSQL y el de
 *               Drizzle (que incluye la consulta y sus parámetros).
 * PE-05: POST /api/approvals/request con un id fuera del rango de enteros de PostgreSQL responde 422 con el mensaje
 *        propio de validación, sin el texto del motor ("out of range", "integer", nombres de tabla).
 *
 * PE-05 requiere el servidor en localhost:5000 y una base desechable marcada edupay:test.
 */
import { describe, it, expect } from "vitest";
import { isDatabaseError, publicErrorMessage } from "../lib/public-error";
import jwt from "../test-support/session-jwt";
import { JWT_SECRET } from "../routes/shared";

const pgError = (message: string, code = "22P02") =>
  Object.assign(new Error(message), { name: "error", code, severity: "ERROR", routine: "pg_strtoint32" });

describe("publicErrorMessage", () => {
  it("PE-01: conserva el mensaje de un error propio", () => {
    expect(publicErrorMessage(new Error("Cargo no encontrado"), "Falla")).toBe("Cargo no encontrado");
  });
  it("PE-02: oculta el error de PostgreSQL", () => {
    const e = pgError('invalid input syntax for type integer: "NaN"');
    expect(isDatabaseError(e)).toBe(true);
    expect(publicErrorMessage(e, "No se pudo completar")).toBe("No se pudo completar");
  });
  it("PE-03: oculta el error de Drizzle que envuelve la consulta", () => {
    const e = Object.assign(new Error('Failed query: select * from "users" where id = $1\nparams: 5'), { name: "DrizzleQueryError", cause: pgError("boom") });
    expect(publicErrorMessage(e, "No se pudo completar")).toBe("No se pudo completar");
  });
  it("PE-04: oculta un error de la base aunque venga anidado en cause, y usa el respaldo si no hay mensaje", () => {
    const envuelto = Object.assign(new Error("Error al guardar"), { cause: pgError("value out of range", "22003") });
    expect(publicErrorMessage(envuelto, "Respaldo")).toBe("Respaldo");
    expect(publicErrorMessage(new Error(""), "Respaldo")).toBe("Respaldo");
    expect(publicErrorMessage("texto", "Respaldo")).toBe("Respaldo");
    expect(publicErrorMessage(Object.assign(new Error("ok"), { code: "ECONNRESET" }), "Respaldo")).toBe("ok");
  });
});

describe("publicErrorMessage: errores del proveedor de pagos", () => {
  it("PE-06: oculta los errores del SDK de Stripe (pueden traer fragmentos de la clave) salvo el rechazo de tarjeta", () => {
    const auth = Object.assign(new Error("Invalid API Key provided: sk_test_***39c9"), { type: "StripeAuthenticationError" });
    const conexion = Object.assign(new Error("An error occurred with our connection to Stripe"), { type: "StripeConnectionError" });
    const tarjeta = Object.assign(new Error("Tu tarjeta fue rechazada."), { type: "StripeCardError" });
    expect(publicErrorMessage(auth, "No se pudo")).toBe("No se pudo");
    expect(publicErrorMessage(conexion, "No se pudo")).toBe("No se pudo");
    expect(publicErrorMessage(tarjeta, "No se pudo")).toBe("Tu tarjeta fue rechazada.");
  });
});

describe("POST /api/approvals/request — id fuera de rango", () => {
  it("PE-05: responde con el mensaje propio, no con el del motor de base de datos", async () => {
    const token = jwt.sign({ campus_id: 48, tenant_id: 29, role: "auxiliar_contable", type: "user" }, JWT_SECRET, { expiresIn: "1h" });
    const r = await fetch("http://localhost:5000/api/approvals/request", {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action_type: "modify_charge_amount", action_description: "PE prueba", reason: "PE prueba",
        proposed_value: { charge_id: 99999999999, amount: 100 } }),
    });
    const body = await r.json() as any;
    expect([400, 422]).toContain(r.status);
    expect(String(body.message)).not.toMatch(/out of range|integer|invalid input|charges|syntax/i);
  });
});
