import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/** Fase 5: una sola fórmula de score de riesgo. Pruebas sobre el texto del código: no ejecutan SQL. */
const root = resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");

describe("Fase 5 - una sola fórmula de riesgo", () => {
  it("el alias /api/riesgo/semaforo usa computeRiesgoScore y no trae su propia fórmula", () => {
    const misc = read("server/routes/misc.ts");
    const bloque = misc.slice(misc.indexOf('app.get("/api/riesgo/semaforo"'), misc.indexOf('app.get("/api/riesgo/semaforo"') + 2500);
    expect(bloque).toContain("computeRiesgoScore(");
    expect(bloque).not.toContain("let score = 100");
    expect(bloque).not.toMatch(/score\s*>=\s*75/);
  });

  it("solo conciliacion.ts define la fórmula (let score = 100)", () => {
    for (const rel of ["server/routes/misc.ts", "server/routes/reportes-riesgo.ts"]) {
      expect(read(rel), rel).not.toContain("let score = 100");
    }
    expect(read("server/routes/conciliacion.ts")).toContain("let score = 100");
  });
});
