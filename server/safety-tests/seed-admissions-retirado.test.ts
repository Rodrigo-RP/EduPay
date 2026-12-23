import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const routesDir = resolve(__dirname, "../routes");
const routeFiles = readdirSync(routesDir).filter((f) => f.endsWith(".ts"));

describe("Endpoint de seed de admisiones retirado", () => {
  it("SA-01: ninguna ruta registra /api/seed-admissions-data", () => {
    for (const file of routeFiles) {
      const src = readFileSync(resolve(routesDir, file), "utf8");
      expect(src, file).not.toContain("/api/seed-admissions-data");
    }
  });

  it("SA-02: ninguna ruta importa ni invoca seedAdmissionsData", () => {
    for (const file of routeFiles) {
      const src = readFileSync(resolve(routesDir, file), "utf8");
      expect(src, file).not.toMatch(/seedAdmissionsData|seed-admissions-data/);
    }
  });
});
