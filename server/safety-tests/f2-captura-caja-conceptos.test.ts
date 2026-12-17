/**
 * TESTS — Fase 2 de la ruta a producción: validación de la captura de transferencias manuales (F2-01) y de conceptos (F2-02).
 * Funciones puras: no necesitan servidor ni base de datos. Las pruebas por HTTP están en server/tests/f2-entradas-http.test.ts.
 *
 * F2-01a: la transferencia manual rechaza fecha futura o imposible, descripción ausente, tipo que no sea credito/debito,
 *         CLABE que no tenga 18 dígitos y textos con byte nulo o más largos que la columna.
 * F2-01b: una captura válida conserva su forma (fecha de hoy y crédito por omisión).
 * F2-02:  el concepto rechaza una periodicidad inventada, un nombre o tipo vacío o con byte nulo y un iva que no sea
 *         booleano; sigue aceptando las periodicidades que ya existen en datos (MENSUAL, Mensual, unica).
 */
import { describe, it, expect } from "vitest";
import { parseManualBankTransfer } from "../lib/manual-bank-transfer-input";
import { validateConceptFields, CONCEPT_PERIODICITIES } from "../lib/config-input";
import { FinancialInputError } from "../lib/financial-input";

const HOY = "2026-12-17";
const valida = { descripcion: "Transferencia SPEI", monto: 100 };
const falla = (body: unknown, mensaje: RegExp) => {
  expect(() => parseManualBankTransfer(body, HOY)).toThrow(FinancialInputError);
  expect(() => parseManualBankTransfer(body, HOY)).toThrow(mensaje);
};

describe("F2-01a: transferencia manual rechaza entradas inválidas", () => {
  it("fecha posterior a hoy", () => falla({ ...valida, fecha: "2031-01-01" }, /posterior a hoy/));
  it("fecha de mañana", () => falla({ ...valida, fecha: "2026-12-18" }, /posterior a hoy/));
  it("fecha imposible o con formato distinto", () => {
    falla({ ...valida, fecha: "2026-02-31" }, /fecha real/);
    falla({ ...valida, fecha: "17/12/2026" }, /fecha real/);
    falla({ ...valida, fecha: 20261217 }, /fecha real/);
  });
  it("descripción ausente, vacía, solo espacios o que no es texto", () => {
    for (const descripcion of [undefined, null, "", "   ", 5, [], {}]) falla({ ...valida, descripcion }, /descripci/i);
  });
  it("tipo que no es credito ni debito", () => {
    for (const tipo of ["cualquiera", "x", 5, true, [], {}]) falla({ ...valida, tipo }, /tipo/);
  });
  it("CLABE que no tiene exactamente 18 dígitos", () => {
    for (const clabe of ["abc", "1234567890123456", "12345678901234567890", "12345678901234567a", 123456789012345678]) {
      falla({ ...valida, clabe }, /CLABE/);
    }
  });
  it("byte nulo y caracteres de control", () => {
    for (const campo of ["descripcion", "referencia", "nombre"]) falla({ ...valida, [campo]: "a\u0000b" }, /no permitidos/);
    falla({ ...valida, referencia: "a\nb" }, /no permitidos/);
  });
  it("textos más largos que la columna (255)", () => {
    for (const campo of ["descripcion", "referencia", "nombre"]) falla({ ...valida, [campo]: "A".repeat(256) }, /255/);
  });
  it("campos que no son texto", () => {
    for (const campo of ["referencia", "nombre"]) for (const v of [5, true, [], {}]) falla({ ...valida, [campo]: v }, /texto/);
  });
  it("cuerpo ausente o que no es objeto se trata como vacío y falla por la descripción", () => {
    for (const body of [undefined, null, "texto", 5, []]) falla(body, /descripci/i);
  });
});

describe("F2-01b: captura válida", () => {
  it("usa la fecha de hoy y crédito por omisión; opcionales ausentes quedan en null", () => {
    expect(parseManualBankTransfer(valida, HOY)).toEqual({
      fecha: HOY, descripcion: "Transferencia SPEI", tipo: "credito", referencia: null, clabe: null, nombre: null,
    });
  });
  it("acepta hoy y una fecha pasada, recorta espacios y normaliza el tipo", () => {
    const r = parseManualBankTransfer({
      fecha: "2026-12-17", descripcion: "  Colegiatura  ", tipo: " DEBITO ", referencia: " REF-1 ",
      clabe: "012345678901234567", nombre: "Ordenante QA",
    }, HOY);
    expect(r).toEqual({
      fecha: "2026-12-17", descripcion: "Colegiatura", tipo: "debito", referencia: "REF-1",
      clabe: "012345678901234567", nombre: "Ordenante QA",
    });
    expect(parseManualBankTransfer({ ...valida, fecha: "2026-01-02" }, HOY).fecha).toBe("2026-01-02");
  });
  it("una fecha vacía o nula equivale a hoy, como antes", () => {
    for (const fecha of ["", null, undefined]) expect(parseManualBankTransfer({ ...valida, fecha }, HOY).fecha).toBe(HOY);
  });
  it("acepta exactamente 255 caracteres en referencia", () => {
    expect(parseManualBankTransfer({ ...valida, referencia: "R".repeat(255) }, HOY).referencia).toHaveLength(255);
  });
});

describe("F2-02: validación de conceptos", () => {
  const ok = { nombre: "Colegiatura QA", tipo: "colegiatura", periodicidad: "mensual", monto_centavos: 150000 };

  it("un concepto válido pasa", () => expect(validateConceptFields(ok, true)).toBeNull());
  it("sin tipo o sin periodicidad al crear", () => {
    expect(validateConceptFields({ ...ok, tipo: undefined }, true)).toMatch(/tipo/);
    expect(validateConceptFields({ ...ok, periodicidad: undefined }, true)).toMatch(/periodicidad/);
  });
  it("una periodicidad inventada se rechaza, también al editar", () => {
    for (const periodicidad of ["quincenal-inventada", "diaria", "x", "mensual2", "mensual;"]) {
      expect(validateConceptFields({ ...ok, periodicidad }, true), periodicidad).toMatch(/periodicidad debe ser una de/);
    }
    expect(validateConceptFields({ periodicidad: "quincenal" }, false)).toMatch(/periodicidad debe ser una de/);
  });
  it("las periodicidades que ya existen en datos siguen siendo válidas, sin distinguir mayúsculas", () => {
    for (const periodicidad of [...CONCEPT_PERIODICITIES, "MENSUAL", "Mensual", "ANUAL", " mensual "]) {
      expect(validateConceptFields({ ...ok, periodicidad }, true), periodicidad).toBeNull();
    }
  });
  it("nombre vacío, solo espacios, con byte nulo o de más de 255 caracteres", () => {
    for (const nombre of ["", "   ", "a\u0000b", "A".repeat(256), 5, null]) {
      expect(validateConceptFields({ ...ok, nombre }, true), String(nombre).slice(0, 10)).toMatch(/nombre/);
    }
  });
  it("tipo con byte nulo o de más de 50 caracteres; el tipo personalizado de la escuela sí pasa", () => {
    for (const tipo of ["a\u0000b", "T".repeat(51)]) expect(validateConceptFields({ ...ok, tipo }, true)).toMatch(/tipo/);
    expect(validateConceptFields({ ...ok, tipo: "Taller de robótica" }, true)).toBeNull();
  });
  it("iva solo acepta verdadero o falso", () => {
    for (const iva of ["no", "false", 0, 1, null, []]) expect(validateConceptFields({ ...ok, iva }, true), String(iva)).toMatch(/iva/);
    expect(validateConceptFields({ ...ok, iva: false }, true)).toBeNull();
    expect(validateConceptFields({ ...ok, iva: true }, true)).toBeNull();
  });
  it("al editar solo se validan los campos que vienen", () => {
    expect(validateConceptFields({ nombre: "Nuevo nombre" }, false)).toBeNull();
    expect(validateConceptFields({}, false)).toBeNull();
  });
});
