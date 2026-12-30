/**
 * server/tests/dashboard-comandos-guard.test.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * AUDITORÍA — Guard FINANCIAL.READ en GET /api/dashboard/comandos (ambas rutas).
 *
 * Estado anterior al fix:
 *   GET /api/dashboard/comandos/:campusId  (conciliacion.ts) — solo checkCampusTenant
 *   GET /api/dashboard/comandos            (misc.ts)         — solo authenticateToken
 *   Cualquier usuario autenticado obtenía HTTP 200 con KPIs financieros
 *   reales del campus: facturado_mes, tasa_cobro, mora, estudiantes activos,
 *   spei_pendientes, cfdi_pendientes.
 *
 * Evidencia empírica (antes del fix):
 *   admisiones → HTTP 200 en ambas rutas
 *   facturado_mes=666666, tasa_cobro=12, mora=88, estudiantes=8, spei_pendientes=5
 *
 * Guard elegido: FINANCIAL.READ
 *   Mismo permiso ya usado para KPIs financieros agregados en /api/reportes/consejo
 *   (tarea #133). Consistencia deliberada: datos de análisis financiero del campus
 *   → FINANCIAL.READ.
 *
 * Roles con FINANCIAL.READ: super_admin, administrador_general, administrador_campus,
 *   contador_general.
 * Roles SIN FINANCIAL.READ (bloqueados): auxiliar_contable, admisiones, asistente.
 *   → Bloqueo real, no ceremonial (a diferencia de CALENDAR.READ / DASHBOARD.READ).
 *
 * Actualización del 30-dic-2026 (CMD-04 y CMD-08 de docs/REVISION-PANTALLAS-BITACORA.md):
 *   - El manejador viejo GET /api/dashboard/comandos/:campusId se retiró; queda solo GET /api/dashboard/comandos
 *     (el campus sale de la sesión). DCG-01 y DCG-03 ahora ejercen esa ruta.
 *   - Por decisión de la usuaria auxiliar_contable sigue viendo el Centro de Comandos en el menú: la ruta admite a quien
 *     tenga FISCAL.READ o FINANCIAL.READ y entrega cada dato solo con el permiso de su módulo (su cobertura está en
 *     comandos-tareas.test.ts, CMT-06). Siguen bloqueados los roles sin ninguno de los dos: asistente y admisiones.
 *
 * Tests:
 *   DCG-01  asistente (sin FISCAL.READ ni FINANCIAL.READ) → 403
 *   DCG-02  admisiones (sin FISCAL.READ ni FINANCIAL.READ) → 403
 *   DCG-03  administrador_campus (con FINANCIAL.READ) → 200 + resumen con las tareas como número
 *   DCG-04  administrador_campus (con FINANCIAL.READ) → 200 + resumen
 *   DCG-05  la ruta vieja con :campusId ya no existe (404)
 */

import { describe, it, expect } from "vitest";
import jwt from "../test-support/session-jwt";

const BASE       = "http://localhost:5000";
import { JWT_SECRET } from "../routes/shared";

const CAMPUS_ID = 48;
const TENANT_ID = 29;

function makeToken(role: string): string {
  return jwt.sign(
    { id: 80, email: "dcg-guard@jfr.edu.mx", role,
      campus_id: CAMPUS_ID, tenant_id: TENANT_ID, type: "user" },
    JWT_SECRET, { expiresIn: "1h" }
  );
}

const tokenAdmisiones  = makeToken("admisiones");           // sin FINANCIAL.READ ni FISCAL.READ
const tokenAsistente   = makeToken("asistente");            // sin FINANCIAL.READ ni FISCAL.READ
const tokenAdminCampus = makeToken("administrador_campus"); // con FINANCIAL.READ

const H = (tok: string) => ({ Authorization: `Bearer ${tok}` });

describe("DCG — Guard FINANCIAL.READ en GET /api/dashboard/comandos", () => {

  it("DCG-01: asistente (sin FISCAL.READ ni FINANCIAL.READ) → 403", async () => {
    const r = await fetch(`${BASE}/api/dashboard/comandos`, { headers: H(tokenAsistente) });
    expect(r.status).toBe(403);
  });

  it("DCG-02: admisiones (sin FISCAL.READ ni FINANCIAL.READ) → 403", async () => {
    const r = await fetch(`${BASE}/api/dashboard/comandos`, { headers: H(tokenAdmisiones) });
    expect(r.status).toBe(403);
  });

  it("DCG-03: administrador_campus (con FINANCIAL.READ) → 200 + resumen con las tareas como número (regresión)", async () => {
    const r    = await fetch(`${BASE}/api/dashboard/comandos`, { headers: H(tokenAdminCampus) });
    const body = await r.json().catch(() => null);
    expect(r.status).toBe(200);
    expect(body).toHaveProperty("resumen");
    for (const k of ["cfdi_pendientes", "spei_pendientes", "deudores_criticos", "cuotas_vencidas", "becas_por_vencer"]) {
      expect(typeof body.resumen[k], k).toBe("number");
    }
  });

  it("DCG-04: administrador_campus (con FINANCIAL.READ) → 200 + resumen (regresión)", async () => {
    const r    = await fetch(`${BASE}/api/dashboard/comandos`, { headers: H(tokenAdminCampus) });
    const body = await r.json().catch(() => null);
    expect(r.status).toBe(200);
    expect(body).toHaveProperty("resumen");
    expect(typeof body.resumen.facturado_mes).toBe("number");
  });

  it("DCG-05: la ruta vieja con :campusId ya no existe", async () => {
    const r = await fetch(`${BASE}/api/dashboard/comandos/${CAMPUS_ID}`, { headers: H(tokenAdminCampus) });
    expect(r.status).toBe(404);
  });

});
