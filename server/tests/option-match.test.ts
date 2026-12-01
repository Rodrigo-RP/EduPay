/**
 * TESTS — Comparación de opciones de filtro (nivel, grado, grupo, estatus)
 *
 * OM-01: mayúsculas, acentos y espacios no distinguen una opción de otra.
 * OM-02: las listas de opciones se deduplican y conservan la primera escritura (la predefinida).
 */
import { describe, it, expect } from "vitest";
import { dedupeOptions, matchOption, NIVEL_ALIASES, normalizeOption, sameOption } from "../../shared/option-match";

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
