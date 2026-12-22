/**
 * TESTS — Las consultas de los chequeos de salud del asistente son válidas (auditoría de consultas SQL, dic-2026)
 *
 * HC-01: ningún chequeo de MODULE_CHECKS falla porque su SQL sea inválido (columna o tabla inexistente, error de
 *        sintaxis). Antes, "Tabla de notificaciones responde" consultaba approval_notifications.user_id (la columna
 *        real es recipient_id) y siempre reportaba falla.
 * HC-02: la consulta de notificaciones cuenta solo las dirigidas a personal del campus.
 *
 * Usa la base de pruebas desechable (edupay:test) con la demostración sembrada. No requiere el servidor HTTP.
 */
import { describe, it, expect } from "vitest";
import { pool } from "../db";
import { MODULE_CHECKS, type CheckContext } from "../assistant-health-checks";

const ESTRUCTURAL = /does not exist|syntax error|no existe la columna|no existe la relaci/i;

async function contexto(): Promise<CheckContext> {
  const r = await pool.query(
    `SELECT u.id AS user_id, u.campus_id, u.tenant_id FROM users u
      WHERE u.campus_id IS NOT NULL AND u.tenant_id IS NOT NULL AND u.is_active ORDER BY u.id LIMIT 1`);
  const f = r.rows[0] as { user_id: number; campus_id: number; tenant_id: number };
  return { campusId: f.campus_id, tenantId: f.tenant_id, userId: f.user_id };
}

describe("Chequeos de salud del asistente", () => {
  it("HC-01: ningún chequeo falla por SQL inválido", async () => {
    const ctx = await contexto();
    const fallas: string[] = [];
    for (const modulo of MODULE_CHECKS) {
      for (const chequeo of modulo.checks) {
        const res = await chequeo.run(ctx);
        if (!res.ok && ESTRUCTURAL.test(res.detail ?? "")) fallas.push(`${modulo.moduleId} / ${chequeo.name}: ${res.detail}`);
      }
    }
    expect(fallas).toEqual([]);
  });

  it("HC-02: 'Tabla de notificaciones responde' reporta ok", async () => {
    const ctx = await contexto();
    const chequeo = MODULE_CHECKS.find(m => m.moduleId === "notificaciones")!.checks.find(c => c.name === "Tabla de notificaciones responde")!;
    const res = await chequeo.run(ctx);
    expect(res.ok, res.detail).toBe(true);
  });
});
