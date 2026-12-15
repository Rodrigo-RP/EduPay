import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";

// El sincronizador importa la cola de auditoría y la base; aquí se sustituyen.
vi.mock("../audit-retry", () => ({ enqueueAuditLog: vi.fn() }));
vi.mock("../db", () => ({ pool: { query: vi.fn() } }));

import { planFirebaseSync, type BridgePayload, type LocalState, type LocalGuardianData } from "../lib/firebase-bridge-plan";
import { DASHBOARD_MANAGED_GUARDIAN_FIELDS, isDashboardManagedGuardianField } from "@shared/dashboard-managed-fields";

// Datos ficticios. El Dashboard manda sobre los datos personales del tutor; EduPay conserva los complementarios.
const SCHOOL = "ESC1";
const alumno = (uid: string) => ({
  uid, estado: "activo", idEscuela: SCHOOL, nivel: "primaria", grado: "4to.", grupo: "A", turno: "Matutino",
  nombre: `Alu${uid}`, primerApellido: "Prueba", segundoApellido: "Uno",
});
const tutor = (uid: string, over: Record<string, unknown> = {}) => ({
  uid, estado: "activo", rol: "Padre de familia", idEscuela: SCHOOL, nombre: "ANA", primerApellido: "PRUEBA",
  segundoApellido: "DOS", email: `${uid}@correo.example`, telefono: "4421234567", telefonoCasa: null, ...over,
});
const payload = (tutores: unknown[]): BridgePayload => ({
  generadoEn: "2026-12-08T00:00:00Z", escuelas: [SCHOOL], alumnos: [alumno("a1")], tutores,
  vinculos: tutores.map((t: any) => ({ tutorUid: t.uid, alumnoUid: "a1", declaradoPorTutor: true, declaradoPorAlumno: false })),
} as BridgePayload);

const current = (over: Partial<LocalGuardianData> = {}): LocalGuardianData => ({
  tipoGuardian: "tutor", nombres: "ANA", apellidoPaterno: "PRUEBA", apellidoMaterno: "DOS",
  curp: null, celular: "4421234567", telefonoCasa: null, ...over,
});
const local = (over: Partial<LocalState> = {}): LocalState => ({
  tenantId: 8, firebaseIdEscuela: SCHOOL, campusByNivel: new Map([["primaria", 3]]),
  studentByUid: new Map(), guardianByUid: new Map(), existingLinks: new Set(), unlinkedStudentKeys: new Set(),
  unlinkedGuardianEmails: new Set(), staffByUid: new Map(), ...over,
});
const enlazado = (cur: LocalGuardianData, email = "t1@correo.example", extra: Partial<LocalState> = {}) =>
  local({ guardianByUid: new Map([["t1", { guardianId: 21, email, current: cur }]]), ...extra });

describe("Tutores del Dashboard: el Dashboard manda sobre sus datos", () => {
  it("TD-01: un tutor al día no genera cambios", () => {
    const plan = planFirebaseSync(payload([tutor("t1")]), enlazado(current()));
    expect(plan.guardianUpdates).toEqual([]);
    expect(plan.report.guardiansToUpdate).toBe(0);
  });

  it("TD-02: la CURP y el tipo del Dashboard se aplican y reemplazan el valor distinto de EduPay", () => {
    const plan = planFirebaseSync(
      payload([tutor("t1", { curp: "aaaa000101hdfxxx00".replace("xxx", "BCD"), tipoTutor: "Madre" })]),
      enlazado(current({ curp: "OTRA000101HDFXXX01" })),
    );
    expect(plan.guardianUpdates).toHaveLength(1);
    expect(plan.guardianUpdates[0]).toMatchObject({ guardianId: 21, uid: "t1", fields: { curp: "AAAA000101HDFBCD00", tipo_guardian: "madre" } });
    expect(plan.report.guardiansToUpdate).toBe(1);
  });

  it("TD-03: nombre y apellidos distintos reemplazan el valor de EduPay y recalculan nombre_completo", () => {
    const plan = planFirebaseSync(payload([tutor("t1", { nombre: "ANAHI", primerApellido: "MUESTRA" })]), enlazado(current()));
    expect(plan.guardianUpdates[0].fields).toMatchObject({ nombres: "ANAHI", apellido_paterno: "MUESTRA", nombre_completo: "ANAHI MUESTRA DOS" });
  });

  it("TD-04: un dato vacío en el Dashboard NO borra el de EduPay", () => {
    const plan = planFirebaseSync(
      payload([tutor("t1", { segundoApellido: null, telefono: null, curp: null, tipoTutor: null })]),
      enlazado(current({ curp: "AAAA000101HDFBCD00", celular: "4429998888", apellidoMaterno: "DOS" })),
    );
    expect(plan.guardianUpdates).toEqual([]);
  });

  it("TD-05: los teléfonos del Dashboard solo llenan los vacíos; si EduPay ya tiene otro se conserva y se avisa", () => {
    // Mismo número con o sin +52: no es cambio ni conflicto.
    const igual = planFirebaseSync(payload([tutor("t1", { telefono: "4421234567" })]), enlazado(current({ celular: "+524421234567" })));
    expect(igual.guardianUpdates).toEqual([]);
    expect(igual.report.warnings.telefonoTutorDistinto).toBe(0);
    // EduPay ya tiene un celular distinto: el celular de EduPay no se toca; el del Dashboard se guarda aparte y se cuenta para que la escuela decida.
    const conflicto = planFirebaseSync(payload([tutor("t1", { telefono: "4425550000" })]), enlazado(current()));
    expect(conflicto.guardianUpdates[0].fields).not.toHaveProperty("celular");
    expect(conflicto.guardianUpdates[0].fields).toHaveProperty("celular_dashboard");
    expect(conflicto.report.warnings.telefonoTutorDistinto).toBe(1);
    // EduPay no tiene teléfono: el del Dashboard lo llena (celular y teléfono de casa).
    const vacio = planFirebaseSync(
      payload([tutor("t1", { telefono: "4425550000", telefonoCasa: "4426660000" })]),
      enlazado(current({ celular: null, telefonoCasa: null })),
    );
    expect(vacio.guardianUpdates[0].fields).toMatchObject({ celular: "4425550000", telefono_casa_oficina: "4426660000" });
    expect(vacio.report.warnings.telefonoTutorDistinto).toBe(0);
  });

  it("TD-06: el correo distinto se aplica; si ya es de otro tutor no se aplica y se cuenta", () => {
    const libre = planFirebaseSync(payload([tutor("t1", { email: "nuevo@correo.example" })]), enlazado(current()));
    expect(libre.guardianUpdates[0].fields.email).toBe("nuevo@correo.example");
    const ocupado = planFirebaseSync(
      payload([tutor("t1", { email: "nuevo@correo.example" })]),
      enlazado(current(), "t1@correo.example", { guardianEmailOwners: new Map([["nuevo@correo.example", 99]]) }),
    );
    expect(ocupado.guardianUpdates).toEqual([]);
    expect(ocupado.report.warnings.correoTutorEnUsoPorOtro).toBe(1);
  });

  it("TD-07: una CURP que ya tiene otro tutor no se aplica y se cuenta; una inválida se ignora y se cuenta", () => {
    const enUso = planFirebaseSync(
      payload([tutor("t1", { curp: "AAAA000101HDFBCD00" })]),
      enlazado(current(), "t1@correo.example", { guardianCurpOwners: new Map([["AAAA000101HDFBCD00", 99]]) }),
    );
    expect(enUso.guardianUpdates).toEqual([]);
    expect(enUso.report.warnings.curpTutorEnUsoPorOtro).toBe(1);
    const invalida = planFirebaseSync(payload([tutor("t1", { curp: "NO-ES-CURP" })]), enlazado(current()));
    expect(invalida.guardianUpdates).toEqual([]);
    expect(invalida.report.warnings.curpTutorInvalidaEnPuente).toBe(1);
  });

  it("TD-08: un tipo de tutor desconocido se ignora y se cuenta; tutor equivale a otro", () => {
    const raro = planFirebaseSync(payload([tutor("t1", { tipoTutor: "abuelo" })]), enlazado(current()));
    expect(raro.guardianUpdates).toEqual([]);
    expect(raro.report.warnings.tipoTutorInvalidoEnPuente).toBe(1);
    const otro = planFirebaseSync(payload([tutor("t1", { tipoTutor: "Tutor" })]), enlazado(current({ tipoGuardian: "padre" })));
    expect(otro.guardianUpdates[0].fields.tipo_guardian).toBe("otro");
  });

  it("TD-09: el plan nunca toca los datos complementarios (RFC, domicilio, contacto de emergencia)", () => {
    const plan = planFirebaseSync(
      payload([tutor("t1", { nombre: "ANAHI", curp: "AAAA000101HDFBCD00", tipoTutor: "madre", telefono: "4425550000", email: "nuevo@correo.example" })]),
      enlazado(current()),
    );
    const campos = Object.keys(plan.guardianUpdates[0].fields);
    expect(campos.filter((c) => /rfc|calle|numero_|colonia|codigo_postal|municipio|estado|contacto_emergencia/.test(c))).toEqual([]);
  });

  it("TD-10: sin datos locales para comparar (estado heredado) no hay cambios, y las altas nuevas traen CURP y tipo solo si son válidos", () => {
    const sinActual = planFirebaseSync(payload([tutor("t1", { nombre: "OTRO" })]), local({ guardianByUid: new Map([["t1", { guardianId: 21, email: "t1@correo.example" }]]) }));
    expect(sinActual.guardianUpdates).toEqual([]);
    const alta = planFirebaseSync(payload([tutor("t2", { curp: "AAAA000101HDFBCD00", tipoTutor: "padre" })]), local());
    expect(alta.guardianCreates[0]).toMatchObject({ curp: "AAAA000101HDFBCD00", tipo_guardian: "padre" });
    const altaSinDatos = planFirebaseSync(payload([tutor("t3")]), local());
    expect(altaSinDatos.guardianCreates[0]).not.toHaveProperty("curp");
    expect(altaSinDatos.guardianCreates[0]).not.toHaveProperty("tipo_guardian");
  });
});

describe("Tutores del Dashboard: bloqueo de campos (texto del código)", () => {
  const read = (p: string) => readFileSync(resolve(__dirname, "../..", p), "utf8");

  it("TD-11: la lista compartida cubre los datos del Dashboard y no incluye los complementarios", () => {
    for (const k of ["nombres", "apellido_paterno", "apellido_materno", "curp", "correo_institucional_familiar", "tipo_guardian"]) {
      expect(isDashboardManagedGuardianField(k), k).toBe(true);
    }
    // Los teléfonos quedan editables en EduPay: si el Dashboard no trae número, EduPay registra uno.
    for (const k of ["celular", "telefono_casa_oficina", "rfc", "calle", "numero_exterior", "numero_interior", "colonia", "codigo_postal", "municipio", "estado",
      "contacto_emergencia_nombre", "contacto_emergencia_telefono", "contacto_emergencia_relacion"]) {
      expect(isDashboardManagedGuardianField(k), k).toBe(false);
    }
    expect(DASHBOARD_MANAGED_GUARDIAN_FIELDS.length).toBeGreaterThan(0);
  });

  it("TD-12: el servidor de familias descarta esos campos para tutores del Dashboard y sigue exigiendo el celular del principal", () => {
    const src = read("server/lib/family-service.ts");
    expect(src).toContain("dashboardManagedGuardianIds(");
    expect(src).toContain("normalizedTutor(t, managedIds.has(Number(t?.guardian_id)))");
    // El celular ya no lo bloquea el Dashboard: si no trae número, EduPay debe poder registrar uno.
    expect(src).not.toMatch(/managedIds\.has\(principal\.id\)/);
    expect(src).toContain("requirePrincipalMobile(updatedPrincipal?.celular !== undefined ? updatedPrincipal : principal)");
    expect(src).toContain("provider = 'firebase' AND guardian_id = ANY");
  });

  it("TD-13: la lista de familias entrega la bandera y el formulario bloquea solo esos inputs", () => {
    expect(read("server/routes/misc.ts")).toContain("AS dashboard_vinculado");
    const ui = read("client/src/components/family-editor.tsx");
    expect(ui).toContain("isDashboardManagedGuardianField(key)");
    expect(ui).toContain("disabled={Boolean(tutor.dashboard_vinculado)}");
  });

  it("TD-14: el perfil propio del tutor del Dashboard rechaza cambiar nombre y correo, pero no el teléfono", () => {
    const src = read("server/routes/users.ts");
    const bloque = src.slice(src.indexOf('app.put("/api/guardian/profile"'));
    const perfil = bloque.slice(0, bloque.indexOf("Q-52"));
    expect(perfil).toContain("se editan desde el Dashboard");
    expect(perfil).toContain("if (nombre_completo !== undefined || email !== undefined) {");
    expect(perfil).not.toMatch(/telefono !== undefined\) \{\s*const managed/);
  });

  it("TD-15: la aplicación del plan solo escribe columnas de una lista cerrada y con valores parametrizados", () => {
    const src = read("server/lib/firebase-bridge-sync.ts");
    expect(src).toContain("GUARDIAN_UPDATABLE");
    expect(src).toMatch(/UPDATE guardians SET \$\{sets\.join\(", "\)\}, updated_at = now\(\) WHERE id = \$\$\{keys\.length \+ 1\} AND tenant_id = \$\$\{keys\.length \+ 2\}/);
  });

  it("TD-16: el celular distinto del Dashboard se guarda aparte; no se repite si ya está guardado y se limpia al coincidir", () => {
    const nuevo = planFirebaseSync(payload([tutor("t1", { telefono: "4425550000" })]), enlazado(current()));
    expect(nuevo.guardianUpdates[0].fields).toEqual({ celular_dashboard: "4425550000" });
    expect(nuevo.report.warnings.telefonoTutorDistinto).toBe(1);
    const repetido = planFirebaseSync(payload([tutor("t1", { telefono: "4425550000" })]), enlazado(current({ celularDashboard: "+524425550000" })));
    expect(repetido.guardianUpdates).toEqual([]);
    const coincide = planFirebaseSync(payload([tutor("t1", { telefono: "4421234567" })]), enlazado(current({ celularDashboard: "4425550000" })));
    expect(coincide.guardianUpdates[0].fields).toEqual({ celular_dashboard: null });
    // EduPay sin celular: el del Dashboard lo llena y no queda nada pendiente.
    const vacio = planFirebaseSync(payload([tutor("t1", { telefono: "4425550000" })]), enlazado(current({ celular: null })));
    expect(vacio.guardianUpdates[0].fields).toEqual({ celular: "4425550000" });
  });

  it("TD-18: los teléfonos con formato (espacios, guiones, paréntesis) se comparan por sus dígitos", () => {
    // Mismo número escrito distinto: no es cambio ni conflicto, en cualquier sentido.
    for (const [local, dashboard] of [
      ["442 123 4567", "4421234567"],
      ["(442) 123-4567", "4421234567"],
      ["4421234567", "442-123-4567"],
      ["+52 (442) 123 4567", "4421234567"],
    ] as const) {
      const plan = planFirebaseSync(payload([tutor("t1", { telefono: dashboard })]), enlazado(current({ celular: local })));
      expect(plan.guardianUpdates, `${local} vs ${dashboard}`).toEqual([]);
      expect(plan.report.warnings.telefonoTutorDistinto, `${local} vs ${dashboard}`).toBe(0);
    }
    // Un número realmente distinto, aunque tenga formato, sigue contando como conflicto.
    const distinto = planFirebaseSync(payload([tutor("t1", { telefono: "442 555 0000" })]), enlazado(current({ celular: "(442) 123-4567" })));
    expect(distinto.guardianUpdates[0].fields).toHaveProperty("celular_dashboard");
    expect(distinto.report.warnings.telefonoTutorDistinto).toBe(1);
    // Al coincidir (con formato distinto) el celular guardado aparte se limpia.
    const coincide = planFirebaseSync(
      payload([tutor("t1", { telefono: "442 123 4567" })]),
      enlazado(current({ celular: "(442) 123-4567", celularDashboard: "4425550000" })),
    );
    expect(coincide.guardianUpdates[0].fields).toEqual({ celular_dashboard: null });
  });

  it("TD-19: un teléfono del Dashboard sin dígitos (N/A) no se reescribe en cada corrida ni cuenta como conflicto", () => {
    // Caso visto en producción el 15-dic-2026: EduPay ya tiene "N/A" en casa y el Dashboard manda "NO TIENE". Debe converger.
    for (const [casaLocal, casaDashboard] of [["N/A", "NO TIENE"], ["N/A", "N/A"], ["---", "N/A"], [null, "N/A"]] as const) {
      const plan = planFirebaseSync(payload([tutor("t1", { telefonoCasa: casaDashboard })]), enlazado(current({ telefonoCasa: casaLocal })));
      expect(plan.guardianUpdates, `${casaLocal} vs ${casaDashboard}`).toEqual([]);
      expect(plan.report.warnings.telefonoTutorDistinto, `${casaLocal} vs ${casaDashboard}`).toBe(0);
    }
    // Un valor sin dígitos tampoco desplaza un número real ni se cuenta como conflicto contra él.
    const contraReal = planFirebaseSync(payload([tutor("t1", { telefono: "N/A" })]), enlazado(current({ celular: "4421234567" })));
    expect(contraReal.guardianUpdates).toEqual([]);
    expect(contraReal.report.warnings.telefonoTutorDistinto).toBe(0);
    // Si el Dashboard ya trae un número real, sí reemplaza el "N/A" de EduPay (y una segunda corrida ya no cambia nada).
    const llena = planFirebaseSync(payload([tutor("t1", { telefonoCasa: "442 555 0000" })]), enlazado(current({ telefonoCasa: "N/A" })));
    expect(llena.guardianUpdates[0].fields).toEqual({ telefono_casa_oficina: "442 555 0000" });
    const segunda = planFirebaseSync(payload([tutor("t1", { telefonoCasa: "442 555 0000" })]), enlazado(current({ telefonoCasa: "442 555 0000" })));
    expect(segunda.guardianUpdates).toEqual([]);
  });

  it("TD-17: el endpoint que resuelve el celular filtra por escuela y campus, valida la acción y exige permiso de familias", () => {
    const src = read("server/routes/admin.ts");
    const bloque = src.slice(src.indexOf("/celular-dashboard\""));
    const ruta = bloque.slice(0, bloque.indexOf("PATCH /api/admin/families/:familyId/status"));
    expect(ruta).toContain("hasPermissionForUser(req.user, MODULES.FAMILIES, ACTIONS.UPDATE)");
    expect(ruta).toContain("[\"usar_dashboard\", \"mantener_edupay\"].includes(accion)");
    expect(ruta.split("WHERE id = $1 AND tenant_id = $2 AND campus_id = $3").length - 1).toBe(2);
  });
});
