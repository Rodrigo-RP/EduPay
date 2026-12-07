import { describe, expect, it } from "vitest";
import { COBRADO_SQL, cicloEscolarActual, indiceMorosidad, tasaCobro } from "../lib/cifras";

describe("Cifras financieras (decisión del 07-dic-2026)", () => {
  it("cobrado solo cuenta pagos exitosos", () => {
    expect(COBRADO_SQL()).toBe("p.estado = 'exitoso'");
    expect(COBRADO_SQL("pay")).toBe("pay.estado = 'exitoso'");
  });

  it("tasa de cobro: cobrado entre facturado, 0 si no hay facturado", () => {
    expect(tasaCobro(50, 100)).toBe(50);
    expect(tasaCobro(1, 3)).toBe(33);
    expect(tasaCobro(0, 100)).toBe(0);
    expect(tasaCobro(10, 0)).toBe(0);
  });

  it("índice de morosidad: vencido entre facturado del ciclo, con tope de 100", () => {
    expect(indiceMorosidad(25, 100)).toBe(25);
    expect(indiceMorosidad(0, 100)).toBe(0);
    expect(indiceMorosidad(10, 0)).toBe(0);
    expect(indiceMorosidad(150, 100)).toBe(100);
  });

  it("un cargo que aún no vence no es mora (antes: 100 menos la tasa de cobro)", () => {
    // Facturado 100, cobrado 40, el resto vence el mes próximo: vencido 0.
    expect(tasaCobro(40, 100)).toBe(40);
    expect(indiceMorosidad(0, 100)).toBe(0);
  });

  it("valores inválidos no producen NaN ni negativos", () => {
    expect(tasaCobro(Number.NaN, 100)).toBe(0);
    expect(tasaCobro(-5, 100)).toBe(0);
    expect(indiceMorosidad(Number.POSITIVE_INFINITY, 100)).toBe(0);
  });

  it("ciclo escolar: agosto abre el ciclo", () => {
    expect(cicloEscolarActual("2026-07-31")).toBe("2025-2026");
    expect(cicloEscolarActual("2026-08-01")).toBe("2026-2027");
    expect(cicloEscolarActual("2026-12-07")).toBe("2026-2027");
    expect(cicloEscolarActual("2027-01-15")).toBe("2026-2027");
  });
});
