import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(resolve(__dirname, "../..", p), "utf8");

describe("Fase 6 - Generación de cargos", () => {
  it("F6-01: generar-mensual y extraordinario guardan el ciclo completo (AAAA-AAAA), no solo el año", () => {
    const src = read("server/routes/charges.ts");
    // Con 'ciclo_escolar = 2026' los reportes filtrados por ciclo (p. ej. 2026-2027) no veían esos cargos.
    expect(src).not.toMatch(/ciclo_escolar:[^\n]*schoolDate\(\)\.slice\(0, 4\)/);
    expect(src.match(/ciclo_escolar:[^\n]*cicloEscolarActual\(\)/g)?.length).toBe(2);
    expect(src).toContain('import { cicloEscolarActual } from "../lib/cifras"');
  });

  it("F6-02: ninguna emisión inventa un monto: sin el respaldo de 450000 y con rechazo de conceptos sin monto", () => {
    const src = read("server/routes/charges.ts");
    expect(src).not.toContain("450000");
    expect(src).toContain("conceptos_sin_monto");
    expect(src).toContain("monto_base_centavos: Number(concept.monto_centavos)");
  });

  it("F6-03: el endpoint de cargos en masa se retiró y nada del código ni de los contratos lo referencia", () => {
    for (const f of ["server/routes/charges.ts", "server/lib/financial-request-validation.ts", "server/tests/charges-guard.test.ts", "server/tests/tenant-http.test.ts", "server/safety-tests/financial-routes.test.ts"]) {
      expect(read(f), f).not.toContain("/api/admin/charges/bulk");
    }
  });

  it("F6-04: el archivo de acceso de demostración con credencial fija ya no existe", () => {
    expect(() => read("test_login.html")).toThrow();
  });

  it("F6-05: Emisión de cargos quedó fusionada en Cargos y /emision-cargos redirige", () => {
    expect(() => read("client/src/pages/emision-cargos.tsx")).toThrow();
    const app = read("client/src/App.tsx");
    expect(app).not.toContain("EmisionCargos");
    expect(app.split('<Route path="/emision-cargos">{() => <Redirect to="/cargos" />}</Route>').length - 1).toBe(2);
    const cargos = read("client/src/pages/cargos.tsx");
    for (const v of ["lista", "generacion", "extraordinarios", "recargos"]) expect(cargos).toContain('<TabsTrigger value="' + v + '">');
    for (const panel of ["GeneracionMensual", "GeneracionDesdeCatalogo", "RecargosYMora"]) expect(cargos).toContain("<" + panel + " />");
    expect(read("server/assistant-knowledge.ts")).not.toContain('route: "/emision-cargos"');
  });

  it("F6-06: los tres cobros manuales escriben el pago por la misma función y ninguna ruta inserta en payments por su cuenta", () => {
    for (const f of ["server/routes/payments.ts", "server/routes/conciliacion.ts", "server/routes/charges.ts"]) {
      const src = read(f);
      expect(src, f).toContain("registrarCobroEfectivo(client");
      expect(src, f).toContain("CashPaymentError");
    }
    const manual = read("server/routes/payments.ts");
    const bloque = manual.slice(manual.indexOf('app.post("/api/payments/manual"'));
    expect(bloque.slice(0, bloque.indexOf("Error registrando pago manual"))).not.toContain("INSERT INTO payments");
    const caja = read("server/routes/conciliacion.ts");
    const cajaBloque = caja.slice(caja.indexOf('app.post("/api/caja/pago-efectivo"'));
    expect(cajaBloque.slice(0, cajaBloque.indexOf("/api/caja/pagos-efectivo"))).not.toContain("INSERT INTO payments");
    const core = read("server/lib/cash-payment.ts");
    expect(core).toContain("FOR UPDATE OF c");
    expect(core).toContain("c.tenant_id = $2 AND s.campus_id = $3");
    expect(core.split("INSERT INTO payments").length - 1).toBe(1);
  });

  it("F6-07: pagar-manual exige PAYMENTS.PROCESS y valida el método contra una lista cerrada", () => {
    const src = read("server/routes/charges.ts");
    const bloque = src.slice(src.indexOf('app.post("/api/admin/charges/:chargeId/pagar-manual"'));
    expect(bloque).toContain("hasPermissionForUser((req as any).user, MODULES.PAYMENTS, ACTIONS.PROCESS)");
    expect(bloque).not.toContain("MODULES.CHARGES, ACTIONS.UPDATE");
    expect(bloque).toContain("METODOS_PAGO_MANUAL as readonly string[]");
    expect(read("server/lib/cash-payment.ts")).toContain('METODOS_PAGO_MANUAL = ["efectivo", "transferencia", "spei", "tarjeta"]');
  });

  it("F6-08: Pagos es solo lectura (sin captura ni recibos nuevos) y Caja es la única pantalla que cobra efectivo", () => {
    const pagos = read("client/src/pages/pagos.tsx");
    for (const prohibido of ["/api/payments/manual", "/api/caja/pago-efectivo", "pagar-manual", "useMutation", "handleRegistrarPago", "showRegistrarPago"]) {
      expect(pagos, prohibido).not.toContain(prohibido);
    }
    expect(pagos).toContain('<Link href="/caja-conciliacion">');
    const caja = read("client/src/pages/caja-conciliacion.tsx");
    expect(caja).toContain("/api/caja/pago-efectivo");
    expect(caja).toContain('title="Vista previa del recibo"');
    // Ninguna otra pantalla cobra efectivo por su cuenta (planes de pago usa pagar-manual para sus cuotas).
    const otras = ["cargos.tsx", "emision-cargos.tsx", "estudiantes.tsx", "familias.tsx"];
    for (const f of otras) {
      let src = "";
      try { src = read("client/src/pages/" + f); } catch { continue; }
      expect(src, f).not.toContain("/api/payments/manual");
      expect(src, f).not.toContain("/api/caja/pago-efectivo");
    }
  });

  it("F6-09: el selector de alumno de Cargos y de Caja busca por texto y avisa cuando la lista falla o viene vacía", () => {
    const combo = read("client/src/components/student-combobox.tsx");
    expect(combo).toContain("CommandInput");
    expect(combo).toContain('normalize("NFD")');
    expect(combo).toContain("errorText");
    expect(combo).toContain("emptyText");
    for (const f of ["client/src/pages/cargos.tsx", "client/src/pages/caja-conciliacion.tsx"]) {
      const src = read(f);
      expect(src, f).toContain("<StudentCombobox");
      expect(src, f).toContain("errorText=");
    }
    // El de Cargos ya no es un Select sin buscador con la opción "todos".
    expect(read("client/src/pages/cargos.tsx")).not.toContain('value={extForm.student_id || "todos"}');
  });

  it("F6-10: la lectura de cargos es un solo endpoint, filtrado por escuela y campus, con límite y total real", () => {
    const sources = ["server/routes/admin.ts", "server/routes/charges.ts", "server/routes/misc.ts"].map((f) => read(f));
    const todo = sources.join("\n");
    expect(todo.split('app.get("/api/admin/charges"').length - 1).toBe(1);
    expect(todo).not.toContain('app.get("/api/charges"');
    expect(todo).not.toContain('app.get("/api/admin/cargos",');
    const misc = sources[2];
    const bloque = misc.slice(misc.indexOf('app.get("/api/admin/charges"'));
    const ruta = bloque.slice(0, bloque.indexOf("// ── FAMILIAS"));
    expect(ruta).toContain("MODULES.CHARGES, ACTIONS.READ");
    expect(ruta).toContain("s.campus_id = $1 AND s.tenant_id = $2");
    expect(ruta).toContain("LIMIT $3");
    expect(ruta).toContain("X-Total-Count");
    expect(ruta).toContain("concepto_nombre");
    expect(ruta).toContain("concepto_tipo");
    const pantalla = read("client/src/pages/cargos.tsx");
    expect(pantalla).toContain("X-Total-Count");
    expect(pantalla).toContain("totalCargos > cargos.length");
  });
});
