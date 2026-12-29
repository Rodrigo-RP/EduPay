import { describe, expect, it } from "vitest";
import { leerExtractoCsv, normalizarFecha, normalizarMonto, parseCsv } from "@shared/csv-bancario";

// Datos ficticios.
describe("parseCsv", () => {
  it("separa por comas y respeta comillas, comillas dobles y saltos de línea dentro del campo", () => {
    const filas = parseCsv('a,b,c\r\n1,"PAGO, COLEGIATURA",3\n"x ""y""","línea 1\nlínea 2",z\n');
    expect(filas).toEqual([
      ["a", "b", "c"],
      ["1", "PAGO, COLEGIATURA", "3"],
      ['x "y"', "línea 1\nlínea 2", "z"],
    ]);
  });

  it("conserva columnas vacías al final, ignora líneas vacías y el BOM", () => {
    expect(parseCsv("\uFEFFa,b\n\n1,2,,\n")).toEqual([["a", "b"], ["1", "2", "", ""]]);
  });

  it("una comilla en medio de un campo no abre una cadena", () => {
    expect(parseCsv('5" pulgadas,x')).toEqual([['5" pulgadas', "x"]]);
  });
});

describe("normalizarFecha y normalizarMonto", () => {
  it("fechas", () => {
    expect(normalizarFecha("2026-12-01")).toEqual({ fecha: "2026-12-01" });
    expect(normalizarFecha("1/2/2026")).toEqual({ fecha: "2026-02-01" });
    expect(normalizarFecha("30/12/2026")).toEqual({ fecha: "2026-12-30" });
    expect(normalizarFecha("31/02/2026").aviso).toBeTruthy();
    expect(normalizarFecha("").aviso).toBe("falta la fecha");
    expect(normalizarFecha("ayer").fecha).toBe("ayer");
  });

  it("montos", () => {
    expect(normalizarMonto("3500.00")).toEqual({ monto: "3500.00" });
    expect(normalizarMonto("$1,234.50")).toEqual({ monto: "1234.50" });
    expect(normalizarMonto("-1,000")).toEqual({ monto: "-1000" });
    expect(normalizarMonto("no-numero").aviso).toBe("monto no numérico");
    expect(normalizarMonto("").aviso).toBe("monto no numérico");
  });
});

describe("leerExtractoCsv", () => {
  it("lee filas con descripción entre comillas y avisa de lo que el servidor rechazaría", () => {
    const texto = [
      "fecha,descripcion,monto,referencia,nombre,clabe",
      '2026-12-01,"PAGO MAYO, JUAN PEREZ","1,500.00",REF1,JUAN PEREZ,012 345 678901234567',
      ",Sin fecha,10.00,REF2,,",
      "2026-12-02,Monto malo,abc,REF3,,123",
      "2026-12-03,Retiro,-200.00,REF4,,",
      "solo,dos",
    ].join("\n");
    const { filas, omitidas } = leerExtractoCsv(texto);
    expect(omitidas).toBe(1);
    expect(filas).toHaveLength(4);
    expect(filas[0]).toMatchObject({ linea: 2, fecha: "2026-12-01", descripcion: "PAGO MAYO, JUAN PEREZ", monto: "1500.00", tipo: "credito", referencia: "REF1", nombre: "JUAN PEREZ", clabe: "012345678901234567", avisos: [] });
    expect(filas[1].avisos).toEqual(["falta la fecha"]);
    expect(filas[2].avisos).toEqual(["monto no numérico", "la CLABE debe tener 18 dígitos"]);
    expect(filas[3]).toMatchObject({ tipo: "debito", monto: "-200.00", avisos: [] });
  });
});
