import { describe, expect, it } from "vitest";
import { importeEnLetras } from "@shared/importe-en-letras";

const pesos = (n: number) => n * 100;

describe("importe en letras", () => {
  it("casos básicos y centavos", () => {
    expect(importeEnLetras(0)).toBe("CERO PESOS 00/100 M.N.");
    expect(importeEnLetras(pesos(1))).toBe("UN PESO 00/100 M.N.");
    expect(importeEnLetras(pesos(2))).toBe("DOS PESOS 00/100 M.N.");
    expect(importeEnLetras(350050)).toBe("TRES MIL QUINIENTOS PESOS 50/100 M.N.");
    expect(importeEnLetras(99999)).toBe("NOVECIENTOS NOVENTA Y NUEVE PESOS 99/100 M.N.");
    expect(importeEnLetras(5)).toBe("CERO PESOS 05/100 M.N.");
  });

  it("decenas, centenas y el caso de cien", () => {
    expect(importeEnLetras(pesos(16))).toBe("DIECISÉIS PESOS 00/100 M.N.");
    expect(importeEnLetras(pesos(21))).toBe("VEINTIÚN PESOS 00/100 M.N.");
    expect(importeEnLetras(pesos(31))).toBe("TREINTA Y UN PESOS 00/100 M.N.");
    expect(importeEnLetras(pesos(100))).toBe("CIEN PESOS 00/100 M.N.");
    expect(importeEnLetras(pesos(101))).toBe("CIENTO UN PESOS 00/100 M.N.");
    expect(importeEnLetras(pesos(555))).toBe("QUINIENTOS CINCUENTA Y CINCO PESOS 00/100 M.N.");
  });

  it("miles y millones", () => {
    expect(importeEnLetras(pesos(1000))).toBe("MIL PESOS 00/100 M.N.");
    expect(importeEnLetras(pesos(2100))).toBe("DOS MIL CIEN PESOS 00/100 M.N.");
    expect(importeEnLetras(pesos(21000))).toBe("VEINTIÚN MIL PESOS 00/100 M.N.");
    expect(importeEnLetras(pesos(100000))).toBe("CIEN MIL PESOS 00/100 M.N.");
    expect(importeEnLetras(pesos(1_000_000))).toBe("UN MILLÓN DE PESOS 00/100 M.N.");
    expect(importeEnLetras(pesos(1_500_000))).toBe("UN MILLÓN QUINIENTOS MIL PESOS 00/100 M.N.");
    expect(importeEnLetras(pesos(2_000_000))).toBe("DOS MILLONES DE PESOS 00/100 M.N.");
    expect(importeEnLetras(pesos(21_000_001))).toBe("VEINTIÚN MILLONES UN PESOS 00/100 M.N.");
  });

  it("entradas inválidas devuelven vacío", () => {
    expect(importeEnLetras(-1)).toBe("");
    expect(importeEnLetras(1.5)).toBe("");
    expect(importeEnLetras(Number.NaN)).toBe("");
  });
});
