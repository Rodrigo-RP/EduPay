import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(resolve(__dirname, "../..", p), "utf8");

describe("Fase 6 - Generación de cargos", () => {
  it("F6-01: generar-mensual y extraordinario guardan el ciclo completo (AAAA-AAAA), no solo el año", () => {
    const src = read("server/routes/charges.ts");
    // Con 'ciclo_escolar = 2026' los reportes filtrados por ciclo (p. ej. 2026-2027) no veían esos cargos.
    expect(src).not.toMatch(/ciclo_escolar:[^\n]*schoolDate\(\)\.slice\(0, 4\)/);
    expect(src.match(/ciclo_escolar:[^\n]*cicloEscolarActual\(\)/g)?.length).toBe(2);
    expect(src).toContain('import { cicloEscolarActual } from "../lib/cifras"');
  });
});
