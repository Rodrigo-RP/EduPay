import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Fase 4: las pantallas migradas usan una sola definición de cobrado y de mora (docs/DECISIONES-CIFRAS-FINANCIERAS.md).
 * Son pruebas sobre el texto del código: no ejecutan SQL.
 */
const root = resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");

const admin = read("server/routes/admin.ts");
const consejo = read("server/routes/reportes-consejo.ts");
const misc = read("server/routes/misc.ts");
const consejoCliente = read("client/src/pages/reporte-consejo.tsx");
const storage = read("server/storage.ts");
const charges = read("server/routes/charges.ts");
const cargosCliente = read("client/src/pages/cargos.tsx");
const portalCliente = read("client/src/pages/portal-padres-3clics.tsx");

describe("Fase 4 - cobrado = pagos exitosos", () => {
  it("el dashboard admin ya no cuenta cargos 'pagado' como cobrado", () => {
    expect(admin).not.toMatch(/c\.estado = 'pagado'\s+THEN c\.monto_base_centavos/);
    expect(admin).toContain('COBRADO_SQL("p")');
  });

  it("el reporte del consejo suma solo pagos exitosos por fecha de pago", () => {
    expect(consejo).not.toContain('schoolDateSQL("p.created_at")');
    expect((consejo.match(/COBRADO_SQL\("p"\)/g) || []).length).toBeGreaterThanOrEqual(3);
  });

  it("el centro de comandos suma solo pagos exitosos por fecha de pago", () => {
    const bloque = misc.slice(misc.indexOf('app.get("/api/dashboard/comandos"'), misc.indexOf('app.get("/api/dashboard/comandos"') + 3500);
    expect(bloque).toContain('COBRADO_SQL("p")');
    expect(bloque).toContain('FECHA_PAGO_SQL("p")');
  });
});

describe("Fase 4 - fecha de pago", () => {
  it("fecha_pago ya es el día escolar: no se le aplica schoolDateSQL (mostraría el día anterior)", () => {
    for (const src of [admin, consejo, misc]) expect(src).not.toContain('schoolDateSQL("p.fecha_pago")');
    expect(read("server/lib/cifras.ts")).toContain("fecha_pago::date");
  });
});

describe("Fase 4 - mora = índice de morosidad", () => {
  it("el consejo ya no calcula la mora como 100 menos la tasa de cobro", () => {
    expect(consejo).not.toMatch(/100\s*-\s*tasaCobro/);
    expect(consejo).not.toMatch(/100\s*-\s*tasa_cobro/);
    expect(consejo).toContain("indiceMorosidad(vencido");
  });

  it("el centro de comandos ya no calcula la mora como pendiente entre cobrado más pendiente", () => {
    expect(misc).not.toContain("Math.round(pendiente/total*100)");
    expect(misc).toContain("indiceMorosidad(vencido");
  });

  it("el cliente del consejo no dibuja una serie mensual de mora ni un delta inventado", () => {
    expect(consejoCliente).not.toContain('dataKey="mora"');
    expect(consejoCliente).toContain("kpis.mora_anterior == null ? 0");
  });
});

describe("Fase 4 - vencido con la fecha escolar del servidor", () => {
  it("cuentas por cobrar calcula los días vencidos en SQL, no con el reloj del servidor", () => {
    const bloque = storage.slice(storage.indexOf("async getAccountsReceivableByCampus"), storage.indexOf("async getPendingChargesByGuardian"));
    expect(bloque).toContain("SCHOOL_TODAY_SQL");
    expect(bloque).not.toContain("new Date()");
  });

  it("las tarjetas de Cargos salen del resumen de cartera del servidor", () => {
    expect(charges).toContain("/api/admin/cargos/resumen");
    expect(charges).toContain("portfolioTotalsSql()");
    expect(cargosCliente).toContain("/api/admin/cargos/resumen");
    expect(cargosCliente).not.toContain('c.estado === "vencido").length');
  });

  it("el portal del tutor no decide el vencido con el reloj del navegador", () => {
    expect(portalCliente).not.toContain("new Date(charge.fecha_vencimiento) < new Date()");
    expect(portalCliente).toContain("charge.vencido === true");
  });
});
