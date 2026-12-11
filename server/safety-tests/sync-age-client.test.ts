import { describe, expect, it } from "vitest";
import { formatearAntiguedad } from "../../client/src/lib/sync-age";

describe("Cliente: antigüedad legible de la última sincronización", () => {
  it("SA-01: minutos en la primera hora, horas hasta un día y días con horas después", () => {
    expect(formatearAntiguedad(0)).toBe("hace menos de 1 min");
    expect(formatearAntiguedad(0.4)).toBe("hace menos de 1 min");
    expect(formatearAntiguedad(1)).toBe("hace 1 min");
    expect(formatearAntiguedad(59)).toBe("hace 59 min");
    expect(formatearAntiguedad(60)).toBe("hace 1 h");
    expect(formatearAntiguedad(125)).toBe("hace 2 h");
    expect(formatearAntiguedad(1439)).toBe("hace 23 h");
    expect(formatearAntiguedad(1440)).toBe("hace 1 día");
    expect(formatearAntiguedad(1500)).toBe("hace 1 día 1 h");
    expect(formatearAntiguedad(2 * 1440 + 3 * 60)).toBe("hace 2 días 3 h");
  });
  it("SA-02: sin dato o dato inválido no inventa una cifra", () => {
    expect(formatearAntiguedad(null)).toBe("hace tiempo");
    expect(formatearAntiguedad(undefined)).toBe("hace tiempo");
    expect(formatearAntiguedad(NaN)).toBe("hace tiempo");
    expect(formatearAntiguedad(-5)).toBe("hace tiempo");
  });
  it("SA-03: el texto no cambia dentro de la misma hora (no se vuelve a anunciar cada minuto)", () => {
    expect(formatearAntiguedad(125)).toBe(formatearAntiguedad(179));
    expect(formatearAntiguedad(1500)).toBe(formatearAntiguedad(1559));
  });
});
