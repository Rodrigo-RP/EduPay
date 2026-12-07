import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { GuardianIdentityIndex, StudentIdentityIndex, normName } from "../lib/import-dedup";

const root = resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");

describe("Importación - normalización de nombres", () => {
  it("ignora mayúsculas, acentos y espacios repetidos", () => {
    expect(normName("  José   PÉREZ  ")).toBe("jose perez");
    expect(normName("Jose Perez")).toBe(normName("JOSÉ  pérez"));
    expect(normName(null)).toBe("");
  });
});

describe("Importación - duplicados de alumnos", () => {
  const existentes = [
    { id: 1, campus_id: 10, nombre_completo: "María Fernández López", curp: "FELM100101MDFRPR01" },
    { id: 2, campus_id: 10, nombre_completo: "Luis Ramírez", curp: null },
    { id: 3, campus_id: 20, nombre_completo: "Ana Gómez", curp: "" },
  ];
  const idx = () => new StudentIdentityIndex(existentes);

  it("detecta la misma CURP aunque el nombre cambie y aunque esté en otro campus de la escuela", () => {
    const r = idx().find({ campus_id: 20, nombre_completo: "Otra Persona", curp: "felm100101mdfrpr01" });
    expect(r).toMatchObject({ id: 1, razon: "curp" });
  });

  it("detecta el mismo nombre en el campus sin distinguir acentos, mayúsculas ni espacios", () => {
    const r = idx().find({ campus_id: 10, nombre_completo: "MARIA  FERNANDEZ LOPEZ", curp: null });
    expect(r).toMatchObject({ id: 1, razon: "nombre" });
  });

  it("el mismo nombre con otra CURP también se omite: no se arriesga un duplicado", () => {
    const r = idx().find({ campus_id: 10, nombre_completo: "Luis Ramírez", curp: "RALL100101HDFMPS09" });
    expect(r).toMatchObject({ id: 2, razon: "nombre" });
  });

  it("el mismo nombre en otro campus no cuenta como duplicado", () => {
    expect(idx().find({ campus_id: 30, nombre_completo: "Ana Gómez", curp: null })).toBeNull();
  });

  it("una CURP vacía no coincide con alumnos que tampoco la tienen", () => {
    expect(idx().find({ campus_id: 20, nombre_completo: "Nuevo Alumno", curp: "" })).toBeNull();
    expect(idx().find({ campus_id: 20, nombre_completo: "Nuevo Alumno", curp: null })).toBeNull();
  });

  it("un alumno agregado durante la importación se detecta como repetido dentro del archivo", () => {
    const i = idx();
    const nuevo = { campus_id: 10, nombre_completo: "Pedro Nuevo", curp: "NUPP100101HDFVRD01" };
    expect(i.find(nuevo)).toBeNull();
    i.add(nuevo, 99);
    expect(i.find({ ...nuevo, curp: null })).toMatchObject({ id: 99, razon: "nombre", origen: "archivo" });
    expect(i.find({ campus_id: 30, nombre_completo: "Otro", curp: nuevo.curp })).toMatchObject({ id: 99, razon: "curp", origen: "archivo" });
  });
});

describe("Importación - duplicados de tutores", () => {
  const existentes = [
    { id: 1, campus_id: 10, nombre_completo: "Carmen Soto", email: "carmen@example.test", correo_institucional_familiar: null, celular: "5512345678" },
    { id: 2, campus_id: 10, nombre_completo: "Jorge Díaz", email: null, correo_institucional_familiar: "JDiaz@Example.test ", celular: null },
    { id: 3, campus_id: 10, nombre_completo: "Rosa Peña", email: null, correo_institucional_familiar: null, celular: null },
  ];
  const idx = () => new GuardianIdentityIndex(existentes);

  it("detecta el mismo correo en cualquiera de las dos columnas, sin distinguir mayúsculas", () => {
    expect(idx().find({ campus_id: 99, nombre_completo: "Otro Nombre", email: "CARMEN@example.test", celular: null })).toMatchObject({ id: 1, razon: "correo" });
    expect(idx().find({ campus_id: 99, nombre_completo: "Otro", email: "jdiaz@example.test", celular: null })).toMatchObject({ id: 2, razon: "correo" });
  });

  it("detecta mismo nombre y mismo celular aunque el correo sea distinto o falte", () => {
    const r = idx().find({ campus_id: 10, nombre_completo: "CARMEN  SOTO", email: "otro@example.test", celular: "5512345678" });
    expect(r).toMatchObject({ id: 1, razon: "nombre y celular" });
  });

  it("el mismo nombre con correo distinto y sin celular no es duplicado (pueden ser homónimos)", () => {
    expect(idx().find({ campus_id: 10, nombre_completo: "Carmen Soto", email: "distinto@example.test", celular: null })).toBeNull();
  });

  it("sin correo ni celular se compara el nombre dentro del campus y se omite", () => {
    expect(idx().find({ campus_id: 10, nombre_completo: "rosa peña", email: null, celular: null })).toMatchObject({ id: 3, razon: "nombre en el campus" });
    expect(idx().find({ campus_id: 11, nombre_completo: "rosa peña", email: null, celular: null })).toBeNull();
  });

  it("un tutor agregado durante la importación se detecta como repetido dentro del archivo", () => {
    const i = idx();
    const nuevo = { campus_id: 10, nombre_completo: "Tutor Nuevo", email: "nuevo@example.test", celular: null };
    expect(i.find(nuevo)).toBeNull();
    i.add(nuevo, null);
    expect(i.find(nuevo)).toMatchObject({ razon: "correo", origen: "archivo" });
  });
});

describe("Importación - las rutas usan la revisión y se bloquean entre sí", () => {
  const admin = read("server/routes/admin.ts");
  const payments = read("server/routes/payments.ts");
  const importHandler = admin.slice(admin.indexOf('app.post("/api/admin/students/import"'));

  it("la importación de alumnos de admin.ts usa el índice de identidad y el bloqueo del puente", () => {
    expect(importHandler).toContain("new StudentIdentityIndex(");
    expect(importHandler).toContain("firebase-bridge:");
    expect(importHandler).not.toContain("lower(btrim(nombre_completo)) = lower($3)");
  });

  it("la respuesta de la importación de alumnos informa los omitidos con su detalle, en simulación y en real", () => {
    const real = importHandler.slice(importHandler.indexOf("Respuesta"));
    expect(importHandler.match(/skipped_details/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(real).toContain("skipped_duplicates");
  });

  it("la importación estudiantes/estudiantes de payments.ts toma el bloqueo del puente antes de insertar", () => {
    const bloque = payments.slice(payments.indexOf("category === 'estudiantes' && templateId === 'estudiantes'", payments.indexOf("Process based on category and template")));
    expect(bloque.slice(0, 1500)).toContain("firebase-bridge:");
  });

  it("la importación estudiantes/tutores ya no inserta a ciegas: revisa duplicados con el índice", () => {
    const i = payments.indexOf("category === 'estudiantes' && templateId === 'tutores'", payments.indexOf("Process based on category and template"));
    const bloque = payments.slice(i, payments.indexOf("category === 'adeudos'", i));
    expect(bloque).toContain("new GuardianIdentityIndex(");
    expect(bloque).toContain("results.skipped++");
    expect(bloque).toContain("skipped_details.push");
  });
});
