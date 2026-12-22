/**
 * TESTS — Parámetros de GET /api/reportes/financiero (auditoría de consultas SQL, dic-2026)
 *
 * RP-01: concepto, fecha_desde y fecha_hasta inválidos responden 400 con mensaje claro. Antes concepto=abc llegaba como
 *        NaN a PostgreSQL y fechas como "hoy" fallaban en el cast: el reporte respondía 500 sin explicar nada.
 * RP-02: los mismos filtros repetidos (concepto=1&concepto=2) también se rechazan.
 * RP-03: con valores válidos el reporte responde 200.
 *
 * Requiere el servidor en localhost:5000 y una base desechable marcada edupay:test, como el resto de este directorio.
 */
import { describe, it, expect } from "vitest";
import jwt from "../test-support/session-jwt";
import { JWT_SECRET } from "../routes/shared";

const BASE = "http://localhost:5000";
const token = jwt.sign({ campus_id: 48, tenant_id: 29, role: "administrador_general", type: "user" }, JWT_SECRET, { expiresIn: "1h" });
const pedir = async (qs: string) => {
  const r = await fetch(`${BASE}/api/reportes/financiero${qs}`, { headers: { Authorization: `Bearer ${token}` } });
  return { status: r.status, body: await r.json().catch(() => ({})) as any };
};

describe("GET /api/reportes/financiero — validación de filtros", () => {
  it.each([
    ["concepto=abc"], ["concepto=-4"], ["concepto=0"], ["concepto=1.5"], ["concepto=99999999999"],
    ["fecha_desde=hoy"], ["fecha_hasta=2026-13-45"], ["fecha_desde=2026-12-01&fecha_hasta=manana"],
  ])("RP-01: %s responde 400", async (qs) => {
    const r = await pedir(`?${qs}`);
    expect(r.status).toBe(400);
    expect(typeof r.body.message).toBe("string");
  });

  it("RP-02: un filtro repetido responde 400", async () => {
    expect((await pedir("?concepto=1&concepto=2")).status).toBe(400);
    expect((await pedir("?ciclo=2025-2026&ciclo=2026-2027")).status).toBe(400);
  });

  it("RP-03: con filtros válidos responde 200", async () => {
    const r = await pedir("?fecha_desde=2026-01-01&fecha_hasta=2026-12-31&concepto=1&ciclo=2025-2026&meses=6");
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.filters).toMatchObject({ fecha_desde: "2026-01-01", fecha_hasta: "2026-12-31", concepto: 1 });
  });
});
