import { beforeEach, describe, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("../db", () => ({ pool: mock }));
import { scopeAssistantRead } from "../lib/assistant-scoped-reads";

/**
 * Auditoría de consultas SQL (dic-2026): el lector acotado solo detecta las tablas que siguen a FROM o JOIN.
 * Un "FROM a, b" dejaría "b" sin acotar por escuela y campus. El SQL del asistente es interno, pero el lector debe
 * fallar cerrado si alguien lo escribe así, en lugar de ejecutar una lectura global.
 */
const ctx = { tenantId: 29, campusId: 48 };
beforeEach(() => { mock.query.mockReset().mockResolvedValue({ rows: [] }); });

describe("Lector acotado del asistente: relaciones separadas por coma", () => {
  it.each([
    "SELECT * FROM students s, payments p WHERE s.id = p.id",
    "SELECT * FROM students, payments",
    "SELECT * FROM students s JOIN charges c ON c.student_id = s.id, payments p",
    "SELECT * FROM students s\n  , payments p",
    "SELECT * FROM students WHERE id IN (SELECT student_id FROM charges c, payments p)",
    "SELECT * FROM public.students s, public.payments p",
    'SELECT * FROM "students" s, "payments" p',
    "SELECT * FROM students s, LATERAL (SELECT 1) x",
  ])("niega una lista de relaciones con coma: %s", sql => {
    expect(() => scopeAssistantRead(sql, [], ctx)).toThrow(/coma|relaci/i);
  });

  it.each([
    "SELECT id, name, email FROM students WHERE id IN (1, 2, 3) ORDER BY id, name",
    "SELECT COALESCE(SUM(amount_centavos), 0) AS total, COUNT(*) FROM payment_applications GROUP BY payment_id, charge_id",
    "SELECT s.id, c.id FROM students s JOIN charges c ON c.student_id = s.id AND c.estado IN ('a', 'b') ORDER BY s.id, c.id",
    "SELECT EXTRACT(YEAR FROM created_at) AS y, COUNT(*) FROM charges GROUP BY 1",
    "SELECT * FROM students WHERE nombre = 'Ana, Luis' LIMIT 5",
    "SELECT * FROM students s JOIN charges c ON c.student_id = s.id WHERE s.id = ANY($1::int[])",
  ])("sigue aceptando consultas legítimas con comas fuera de FROM: %s", sql => {
    expect(() => scopeAssistantRead(sql, [[1, 2]], ctx)).not.toThrow();
  });
});
