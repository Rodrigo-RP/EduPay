import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ACTIONS, MODULES, ROLE_HIERARCHY, hasPermission, type UserRole } from "../../shared/permissions";

/**
 * Fase 2 del plan de unificación: el menú, las rutas y los roles tienen que decir lo mismo.
 * Estas pruebas leen el código fuente del menú (sidebar.tsx) y de las rutas (App.tsx) para que un cambio que los
 * desalinee falle aquí en lugar de descubrirse en pantalla.
 */
const root = resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");

const sidebar = read("client/src/components/layout/sidebar.tsx");
const app = read("client/src/App.tsx");

const itemsBlock = sidebar.slice(sidebar.indexOf("const getAllMenuItems"), sidebar.indexOf("const getAdmisionesMenuItems"));
const ITEM_RE = /label:\s*"([^"]+)",\s*href:\s*"([^"]+)",[\s\S]*?category:\s*"([^"]+)",\s*module:\s*MODULES\.(\w+),\s*action:\s*ACTIONS\.(\w+)/g;
const items = Array.from(itemsBlock.matchAll(ITEM_RE)).map((m) => ({
  label: m[1], href: m[2], category: m[3], module: (MODULES as Record<string, string>)[m[4]], action: (ACTIONS as Record<string, string>)[m[5]],
  moduleKey: m[4], actionKey: m[5],
}));

const saBlock = app.slice(app.indexOf("Super Admin routing"), app.indexOf("Admin/staff routes"));
const staffBlock = app.slice(app.indexOf("Admin/staff routes"));
const routesOf = (block: string) => new Set(Array.from(block.matchAll(/<Route path="([^"]+)"/g)).map((m) => m[1]));

const ROLES = Object.keys(ROLE_HIERARCHY) as UserRole[];
const visibleFor = (role: UserRole) => items.filter((i) => hasPermission(role, i.module, i.action)).map((i) => i.label);

describe("Fase 2 - Menú: lectura del código", () => {
  it("se leen las 28 entradas del menú", () => {
    expect(items).toHaveLength(28);
    for (const i of items) {
      expect(i.module, `${i.label}: módulo ${i.moduleKey}`).toBeTruthy();
      expect(i.action, `${i.label}: acción ${i.actionKey}`).toBeTruthy();
    }
  });
});

describe("Fase 2 - Cada entrada del menú tiene ruta", () => {
  const sa = routesOf(saBlock);
  const staff = routesOf(staffBlock);

  it("super_admin llega a la pantalla de cada entrada (antes caía en el Dashboard)", () => {
    const faltan = items.filter((i) => !sa.has(i.href)).map((i) => `${i.label} -> ${i.href}`);
    expect(faltan).toEqual([]);
  });

  it("el resto del personal llega a la pantalla de cada entrada", () => {
    const faltan = items.filter((i) => !staff.has(i.href)).map((i) => `${i.label} -> ${i.href}`);
    expect(faltan).toEqual([]);
  });

  it("el menú de admisiones apunta a rutas que existen", () => {
    const admisiones = sidebar.slice(sidebar.indexOf("const getAdmisionesMenuItems"), sidebar.indexOf("// Filtrar elementos del menú según permisos"));
    const hrefs = Array.from(admisiones.matchAll(/href:\s*'([^']+)'/g)).map((m) => m[1]);
    for (const href of hrefs) expect(staff.has(href), href).toBe(true);
  });
});

describe("Fase 2 - Cada categoría del menú se dibuja", () => {
  it("no hay categorías definidas sin bloque (antes 'contador' no se mostraba a nadie)", () => {
    const categorias = Array.from(new Set(items.map((i) => i.category)));
    const nav = sidebar.slice(sidebar.indexOf("<nav"));
    const sinBloque = categorias.filter((c) => !nav.includes(`item.category === "${c}"`));
    expect(sinBloque).toEqual([]);
  });
});

describe("Fase 2 - El menú dice lo mismo que el servidor", () => {
  const guardOf = (file: string) => {
    const m = read(file).match(/hasPermissionForUser\(user,\s*MODULES\.(\w+),\s*ACTIONS\.(\w+)\)/);
    return m ? `${m[1]}.${m[2]}` : null;
  };
  const menuOf = (href: string) => {
    const i = items.find((x) => x.href === href);
    return i ? `${i.moduleKey}.${i.actionKey}` : null;
  };

  it("Reporte Consejo: el menú pide el mismo permiso que el servidor (antes lo veían roles que recibían 403)", () => {
    expect(menuOf("/reporte-consejo")).toBe(guardOf("server/routes/reportes-consejo.ts"));
  });

  it("Antigüedad de Saldos: el menú pide el mismo permiso que el servidor", () => {
    expect(menuOf("/reporte-antiguedad-saldos")).toBe(guardOf("server/routes/reportes-antiguedad-saldos.ts"));
  });
});

describe("Fase 2 - Solo roles que existen", () => {
  it("RoleBasedDashboard solo nombra roles reales", () => {
    const src = read("client/src/components/RoleBasedDashboard.tsx");
    const usados = Array.from(src.matchAll(/case '(\w+)'/g)).map((m) => m[1]);
    expect(usados.length).toBeGreaterThan(0);
    expect(usados.filter((r) => !ROLES.includes(r as UserRole))).toEqual([]);
  });

  it("admin-dashboard ya no redirige para el rol inexistente 'caja'", () => {
    expect(read("client/src/pages/admin-dashboard.tsx")).not.toMatch(/userRole === "caja"/);
  });

  it("la visibilidad de pagos no trae ramas de roles inexistentes", () => {
    const src = read("client/src/lib/payment-visibility.ts");
    expect(src).not.toMatch(/case "(caja|contador|admin)"/);
  });

  it("el aviso de filtrado de Pagos solo aparece para los roles que realmente están acotados", () => {
    const src = read("client/src/pages/pagos.tsx");
    expect(src).not.toContain("userRole !== 'admin' && userRole !== 'super_admin'");
  });
});

describe("Fase 2 - Dashboard e inicio por rol", () => {
  it("la entrada Dashboard lleva al inicio del rol ('/'), no siempre al panel de administración", () => {
    const dashboard = items.find((i) => i.label === "Dashboard");
    expect(dashboard?.href).toBe("/");
  });

  it("admisiones también tiene la entrada Dashboard (su inicio es DashboardAdmisiones)", () => {
    const admisiones = sidebar.slice(sidebar.indexOf("const getAdmisionesMenuItems"), sidebar.indexOf("// Filtrar elementos del menú según permisos"));
    expect(admisiones).toMatch(/admisionesItems = \[\s*'\/',/);
  });
});

describe("Fase 2 - Matriz rol por entrada del menú", () => {
  // Foto de lo que ve cada rol. Si cambia a propósito, actualizar esta tabla y decirlo en el commit.
  const TODAS = items.map((i) => i.label);
  const sin = (...quitar: string[]) => TODAS.filter((l) => !quitar.includes(l));
  const CONTABLES = ["Centro de Comandos", "Semáforo de Riesgo", "Reporte de Riesgo", "Planes de Pago", "Calendario Fiscal", "Reporte Consejo", "Antigüedad de Saldos"];

  const ESPERADO: Record<Exclude<UserRole, "admisiones">, string[]> = {
    super_admin: TODAS,
    administrador_general: TODAS,
    administrador_campus: sin("Importación de Datos", "Aprobaciones"),
    contador_general: [
      "Dashboard", "Estudiantes", "Familias", "Cargos", "Pagos", "Cuentas por Cobrar", "Caja y Conciliación", "Excepciones bancarias",
      "Reportes Financieros", "Becas y Descuentos", "Fiscal y Contable", "Reportes", "Historial", ...CONTABLES,
    ],
    auxiliar_contable: [
      "Dashboard", "Estudiantes", "Familias", "Cargos", "Pagos", "Cuentas por Cobrar", "Caja y Conciliación", "Excepciones bancarias",
      "Reportes Financieros", "Fiscal y Contable", "Reportes", ...CONTABLES.filter((l) => l !== "Reporte Consejo"),
    ],
    asistente: ["Dashboard", "Estudiantes", "Familias", "Cargos", "Pagos", "Reportes Financieros", "Reportes", "Antigüedad de Saldos"],
  };

  for (const [rol, esperado] of Object.entries(ESPERADO)) {
    it(`${rol} ve exactamente sus entradas`, () => {
      const real = visibleFor(rol as UserRole);
      const orden = (l: string) => TODAS.indexOf(l);
      expect(real).toEqual([...esperado].sort((a, b) => orden(a) - orden(b)));
    });
  }
});
