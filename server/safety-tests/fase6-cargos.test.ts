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

  it("F6-02: ninguna emisión inventa un monto: sin el respaldo de 450000 y con rechazo de conceptos sin monto", () => {
    const src = read("server/routes/charges.ts");
    expect(src).not.toContain("450000");
    expect(src).toContain("conceptos_sin_monto");
    expect(src).toContain("monto_base_centavos: Number(concept.monto_centavos)");
  });

  it("F6-03: el endpoint de cargos en masa se retiró y nada del código ni de los contratos lo referencia", () => {
    for (const f of ["server/routes/charges.ts", "server/lib/financial-request-validation.ts", "server/tests/charges-guard.test.ts", "server/tests/tenant-http.test.ts", "server/safety-tests/financial-routes.test.ts"]) {
      expect(read(f), f).not.toContain("/api/admin/charges/bulk");
    }
  });

  it("F6-04: el archivo de acceso de demostración con credencial fija ya no existe", () => {
    expect(() => read("test_login.html")).toThrow();
  });

  it("F6-05: Emisión de cargos quedó fusionada en Cargos y /emision-cargos redirige", () => {
    expect(() => read("client/src/pages/emision-cargos.tsx")).toThrow();
    const app = read("client/src/App.tsx");
    expect(app).not.toContain("EmisionCargos");
    expect(app.split('<Route path="/emision-cargos">{() => <Redirect to="/cargos" />}</Route>').length - 1).toBe(2);
    const cargos = read("client/src/pages/cargos.tsx");
    for (const v of ["lista", "generacion", "extraordinarios", "recargos"]) expect(cargos).toContain('<TabsTrigger value="' + v + '">');
    for (const panel of ["GeneracionMensual", "GeneracionDesdeCatalogo", "RecargosYMora"]) expect(cargos).toContain("<" + panel + " />");
    expect(read("server/assistant-knowledge.ts")).not.toContain('route: "/emision-cargos"');
  });
});
