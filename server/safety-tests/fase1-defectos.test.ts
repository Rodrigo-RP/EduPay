import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { canViewPaymentConcept, canViewPaymentStatus, paymentStatusLabel } from "../../client/src/lib/payment-visibility";
import { searchResultHref } from "../../client/src/lib/search-links";

const root = resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");

describe("Fase 1 - Pagos: visibilidad por rol y estado real 'exitoso'", () => {
  const staff = ["super_admin", "administrador_general", "administrador_campus", "contador_general", "auxiliar_contable"];

  it("los roles de administración y contabilidad ven todos los conceptos y estados (antes veían una lista vacía)", () => {
    for (const role of staff) {
      expect(canViewPaymentConcept(role, "Colegiatura Enero"), role).toBe(true);
      expect(canViewPaymentConcept(role, "Inscripción"), role).toBe(true);
      for (const estado of ["exitoso", "pendiente", "fallido"]) expect(canViewPaymentStatus(role, estado), `${role}/${estado}`).toBe(true);
    }
  });

  it("admisiones y asistente solo ven inscripciones, y 'exitoso' cuenta como pago completado", () => {
    for (const role of ["admisiones", "asistente"]) {
      expect(canViewPaymentConcept(role, "Inscripción 2026")).toBe(true);
      expect(canViewPaymentConcept(role, "Colegiatura Enero")).toBe(false);
      expect(canViewPaymentStatus(role, "exitoso")).toBe(true);
      expect(canViewPaymentStatus(role, "pendiente")).toBe(true);
      expect(canViewPaymentStatus(role, "fallido")).toBe(false);
    }
  });

  it("la etiqueta distingue 'exitoso' de 'fallido'", () => {
    expect(paymentStatusLabel("exitoso")).toBe("Exitoso");
    expect(paymentStatusLabel("pendiente")).toBe("Pendiente");
    expect(paymentStatusLabel("fallido")).toBe("Fallido");
  });

  it("la pantalla de pagos ya no compara contra el literal 'completado'", () => {
    expect(read("client/src/pages/pagos.tsx")).not.toMatch(/['"]completado['"]/);
  });
});

describe("Fase 1 - Dashboard del contador", () => {
  it("suma los pagos con el estado que el servidor realmente guarda ('exitoso')", () => {
    // Fase 5: el dashboard del contador se unificó con el de administración (/api/admin/dashboard/:campusId).
    const src = read("server/routes/admin.ts");
    const bloque = src.slice(src.indexOf('"/api/admin/dashboard/:campusId"'));
    const handler = bloque.slice(0, bloque.indexOf("app.get(", 10));
    expect(handler).not.toContain("'completado'");
    expect(handler).toContain("exitoso");
  });
});

describe("Fase 1 - /profile y /perfil", () => {
  it("el encabezado navega a /profile y esa ruta existe también para super_admin", () => {
    expect(read("client/src/components/layout/header.tsx")).toContain("setLocation('/profile')");
    const rutas = read("client/src/App.tsx").match(/<Route path="\/profile"/g) ?? [];
    expect(rutas.length).toBeGreaterThanOrEqual(2);
  });
});

describe("Fase 1 - Búsqueda global", () => {
  it("el resultado de alumno usa el parámetro que Estudiantes lee (studentId)", () => {
    expect(searchResultHref("alumno", 17)).toBe("/estudiantes?studentId=17");
    expect(read("client/src/pages/estudiantes.tsx")).toContain('get("studentId")');
  });

  it("los demás tipos conservan su destino", () => {
    expect(searchResultHref("tutor", 3)).toBe("/familias?guardian=3");
    expect(searchResultHref("pago", 5)).toBe("/pagos?id=5");
    expect(searchResultHref("cargo", 9)).toBe("/cargos?id=9");
  });

  it("el componente no arma enlaces por su cuenta", () => {
    expect(read("client/src/components/GlobalSearch.tsx")).not.toContain("/estudiantes?id=");
  });
});

describe("Fase 1 - EduPay no da de alta ni edita alumnos (solo consulta)", () => {
  it("la pantalla Estudiantes no ofrece alta manual", () => {
    const src = read("client/src/pages/estudiantes.tsx");
    expect(src).not.toContain("Agregar estudiante");
    expect(src).not.toContain("createStudentMutation");
    expect(src).not.toMatch(/apiRequest\('\/api\/admin\/students',\s*\{\s*method: 'POST'/);
  });

  it("el POST /api/admin/students responde 410 y ya no inserta alumnos", () => {
    const src = read("server/routes/admin.ts");
    const i = src.indexOf('app.post("/api/admin/students"');
    expect(i).toBeGreaterThan(-1);
    const handler = src.slice(i, src.indexOf("});", i) + 3);
    expect(handler).toContain("status(410)");
    expect(handler).not.toContain("createStudent");
  });

  it("la pantalla Estudiantes no ofrece edición, y conserva la importación", () => {
    const src = read("client/src/pages/estudiantes.tsx");
    expect(src).not.toContain("updateStudentMutation");
    expect(src).not.toContain("loadStudentForEdit");
    expect(src).not.toContain("Modal de edición del alumno");
    expect(src).not.toMatch(/method: 'PATCH'/);
    expect(src).toContain("/api/admin/students/import");
  });

  it("el PATCH /api/admin/students/:studentId responde 410 y ya no actualiza alumnos", () => {
    const src = read("server/routes/admin.ts");
    const i = src.indexOf('app.patch("/api/admin/students/:studentId"');
    expect(i).toBeGreaterThan(-1);
    const handler = src.slice(i, src.indexOf("});", i) + 3);
    expect(handler).toContain("status(410)");
    expect(handler).not.toMatch(/UPDATE students|db\.update/);
  });

  it("no existe ninguna ruta para eliminar alumnos", () => {
    const src = read("server/routes/admin.ts");
    expect(src).not.toMatch(/app\.delete\(["']\/api\/admin\/students/);
  });
});
