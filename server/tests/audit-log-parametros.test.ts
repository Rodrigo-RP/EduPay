/**
 * TESTS — Parámetros de GET /api/audit-log (auditoría de consultas SQL, dic-2026)
 *
 * AP-01: limit, offset, userId, desde y hasta inválidos responden 400 con mensaje claro. Antes, limit=abc o offset=-1
 *        se interpolaban en el SQL (LIMIT NaN) y la consulta fallaba con 500; userId=abc y desde=hoy fallaban en el
 *        cast de PostgreSQL.
 * AP-02: limit se acota a 200 y se respeta; offset desplaza el resultado; ambos viajan como parámetros del SQL.
 * AP-03: los valores válidos siguen respondiendo 200 con entries y total.
 *
 * Requiere el servidor en localhost:5000 y una base desechable marcada edupay:test, como el resto de este directorio.
 */
import { describe, it, expect } from "vitest";
import jwt from "../test-support/session-jwt";
import { JWT_SECRET } from "../routes/shared";

const BASE = "http://localhost:5000";
const token = jwt.sign({ campus_id: 48, tenant_id: 29, role: "administrador_general", type: "user" }, JWT_SECRET, { expiresIn: "1h" });

async function pedir(qs: string) {
  const r = await fetch(`${BASE}/api/audit-log${qs}`, { headers: { Authorization: `Bearer ${token}` } });
  return { status: r.status, body: await r.json().catch(() => ({})) as any };
}

describe("GET /api/audit-log — validación de parámetros", () => {
  it.each([
    ["limit=abc"], ["limit=-5"], ["limit=0"], ["limit=1.5"], ["limit=1e3"],
    ["offset=abc"], ["offset=-1"], ["offset=2.5"], ["offset=99999999999999999999"],
    ["userId=abc"], ["userId=-3"],
    ["desde=hoy"], ["hasta=2026-13-45"], ["desde=2026-12-01'; DROP TABLE audit_log;--"],
  ])("AP-01: %s responde 400", async (qs) => {
    const r = await pedir(`?${qs}`);
    expect(r.status).toBe(400);
    expect(typeof r.body.message).toBe("string");
    expect(r.body.entries).toBeUndefined();
  });

  it("AP-02: limit se acota a 200 y se respeta; offset mueve la ventana", async () => {
    const grande = await pedir("?limit=100000");
    expect(grande.status).toBe(200);
    expect(grande.body.entries.length).toBeLessThanOrEqual(200);
    const uno = await pedir("?limit=1");
    expect(uno.status).toBe(200);
    expect(uno.body.entries.length).toBeLessThanOrEqual(1);
    if (uno.body.total >= 2) {
      const siguiente = await pedir("?limit=1&offset=1");
      expect(siguiente.status).toBe(200);
      expect(siguiente.body.entries[0]?.id).not.toBe(uno.body.entries[0]?.id);
    }
  });

  it("AP-03: valores válidos responden 200 con entries y total", async () => {
    const r = await pedir("?limit=10&offset=0&desde=2020-01-01&hasta=2099-12-31&userId=1&search=login");
    expect(r.status).toBe(200);
    expect(Array.isArray(r.body.entries)).toBe(true);
    expect(typeof r.body.total).toBe("number");
  });
});
