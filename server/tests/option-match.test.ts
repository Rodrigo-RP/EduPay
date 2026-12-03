/**
 * TESTS — Comparación de opciones de filtro (nivel, grado, grupo, estatus)
 *
 * OM-01: mayúsculas, acentos y espacios no distinguen una opción de otra.
 * OM-02: las listas de opciones se deduplican y conservan la primera escritura (la predefinida).
 */
import { describe, it, expect } from "vitest";
import { dateOnly } from "../../shared/date-only";
import { dedupeOptions, matchGrade, matchOption, NIVEL_ALIASES, normalizeOption, ordinalGrade, sameGrade, sameOption } from "../../shared/option-match";

describe("Comparación de opciones", () => {
  it("OM-01: 'primaria' y 'Primaria' son la misma opción; 'Secundaria' no", () => {
    expect(sameOption("primaria", "Primaria")).toBe(true);
    expect(sameOption("  PRIMARIA ", "primaria")).toBe(true);
    expect(sameOption("Preparatoría", "preparatoria")).toBe(true);
    expect(sameOption("1° Primaria", "1°  primaria")).toBe(true);
    expect(sameOption("primaria", "secundaria")).toBe(false);
    expect(sameOption(null, "")).toBe(true);
    expect(sameOption(undefined, "primaria")).toBe(false);
    expect(normalizeOption("Kínder")).toBe("kinder");
  });

  it("OM-02: se deduplica sin distinguir mayúsculas y gana la primera escritura", () => {
    expect(dedupeOptions(["Kinder", "Primaria", "Secundaria", "primaria", "SECUNDARIA", "bachillerato"]))
      .toEqual(["Kinder", "Primaria", "Secundaria", "bachillerato"]);
    expect(dedupeOptions(["", "  ", "A", "a"])).toEqual(["A"]);
  });

  it("OM-03: un Select muestra el dato guardado en minúsculas con la opción capitalizada", () => {
    const niveles = ["Kinder", "Primaria", "Secundaria", "Preparatoria"];
    expect(matchOption(niveles, "primaria", NIVEL_ALIASES)).toBe("Primaria");
    expect(matchOption(niveles, "bachillerato", NIVEL_ALIASES)).toBe("Preparatoria");
    expect(matchOption(niveles, "preescolar", NIVEL_ALIASES)).toBe("Kinder");
    expect(matchOption(["Matutino", "Vespertino", "Mixto"], "matutino")).toBe("Matutino");
    expect(matchOption(niveles, "universidad", NIVEL_ALIASES), "sin coincidencia conserva el valor").toBe("universidad");
    expect(matchOption(niveles, null)).toBe("");
  });
});

describe("Grado del Dashboard frente a las opciones de la pantalla", () => {
  const opciones = ["1° Kinder", "4° Primaria", "6° Primaria", "7° (1° Secundaria)", "8° (2° Secundaria)", "9° (3° Secundaria)", "1° Primaria", "1° Semestre"];

  it("OM-04: '4to.' de primaria es '4° Primaria'; '7o.' de secundaria es '7° (1° Secundaria)'", () => {
    expect(sameGrade("4to.", "primaria", "4° Primaria")).toBe(true);
    expect(sameGrade("1ro.", "primaria", "1° Primaria")).toBe(true);
    expect(sameGrade("7o.", "secundaria", "7° (1° Secundaria)")).toBe(true);
    expect(sameGrade("9o.", "secundaria", "9° (3° Secundaria)")).toBe(true);
    expect(sameGrade("1ro.", "secundaria", "7° (1° Secundaria)"), "secundaria también admite el número del paréntesis").toBe(true);
    expect(sameGrade("4° PRIMARIA", "primaria", "4° Primaria")).toBe(true);
  });

  it("OM-05: no mezcla niveles ni números distintos", () => {
    expect(sameGrade("4to.", "secundaria", "4° Primaria")).toBe(false);
    expect(sameGrade("1ro.", "primaria", "1° Kinder")).toBe(false);
    expect(sameGrade("5to.", "primaria", "4° Primaria")).toBe(false);
    expect(sameGrade("7o.", "primaria", "7° (1° Secundaria)")).toBe(false);
    expect(sameGrade("Prueba", "primaria", "4° Primaria")).toBe(false);
    expect(sameGrade(null, "primaria", "4° Primaria")).toBe(false);
    expect(ordinalGrade("2do.")).toBe(2);
    expect(ordinalGrade("4° Primaria")).toBeNull();
  });

  it("OM-06: un Select muestra la opción correcta para el grado guardado", () => {
    expect(matchGrade(opciones, "4to.", "primaria")).toBe("4° Primaria");
    expect(matchGrade(opciones, "8o.", "secundaria")).toBe("8° (2° Secundaria)");
  });

  it("OM-07: la fecha de nacimiento llega como ISO y el campo de fecha solo acepta AAAA-MM-DD", () => {
    expect(dateOnly("2012-05-03T00:00:00.000Z")).toBe("2012-05-03");
    expect(dateOnly("2012-05-03")).toBe("2012-05-03");
    expect(dateOnly("2012-05-03 00:00:00")).toBe("2012-05-03");
    expect(dateOnly(null)).toBe("");
    expect(dateOnly(undefined)).toBe("");
    expect(dateOnly("03/05/2012")).toBe("");
    expect(dateOnly("basura")).toBe("");
  });
});
