import { describe, expect, it } from "vitest";
import {
  aCsv,
  aHtml,
  aTxt,
  antiguedadDeSaldos,
  carteraVencida,
  celdaCsv,
  construirReporte,
  construirReporteGestion,
  escapeHtml,
  fechaCorta,
  logoSeguro,
  listadoDeCuentas,
  resumenEjecutivo,
  seguimientoDePromesas,
  type ActividadReporte,
  type CuentaReporte,
} from "@shared/cobranza-reportes";

// Datos ficticios.
const cuentas: CuentaReporte[] = [
  { id: 1, estudiante: "Alumno Uno", responsable: "Tutor Uno", nivel_escolar: "Primaria", concepto: "Colegiatura", pendiente_pagar_centavos: 150000, estado_cobranza: "POR_VENCER", dias_vencido: 0, fecha_vencimiento: "2026-12-31" },
  { id: 2, estudiante: "Alumno Dos", responsable: "Tutor Dos", nivel_escolar: "Secundaria", concepto: "Colegiatura", pendiente_pagar_centavos: 200000, estado_cobranza: "VENCIDO", dias_vencido: 10, fecha_vencimiento: "2026-12-01" },
  { id: 3, estudiante: "Alumno Tres", responsable: null, concepto: "Libros", pendiente_pagar_centavos: 50000, estado_cobranza: "MOROSO", dias_vencido: 45, fecha_vencimiento: "2026-11-01" },
  { id: 4, estudiante: "Alumno Cuatro", responsable: "Tutor Cuatro", concepto: "Colegiatura", pendiente_pagar_centavos: 30000, estado_cobranza: "MOROSO", dias_vencido: 120, fecha_vencimiento: "2026-08-01" },
  { id: 5, estudiante: "Alumno Cinco", responsable: "Tutor Cinco", concepto: "Colegiatura", pendiente_pagar_centavos: 0, estado_cobranza: "PAGADO", dias_vencido: 0, fecha_vencimiento: "2026-10-01" },
];

const actividades: ActividadReporte[] = [
  { id: 10, charge_id: 2, estudiante: "Alumno Dos", tipo: "promesa", estado: "prometido", titulo: "Promesa", fecha_programada: "2026-12-20", monto_centavos: 100000, created_at: "2026-12-10T18:00:00.000Z" },
  { id: 11, charge_id: 3, estudiante: "Alumno Tres", tipo: "recordatorio", estado: "programado", titulo: "Recordatorio", canal: "email", created_at: "2026-12-11T18:00:00.000Z" },
  { id: 12, charge_id: 3, estudiante: "Alumno Tres", tipo: "nota", estado: "registrado", titulo: "Nota", descripcion: "Llamar en la tarde", created_at: "2026-12-12T18:00:00.000Z" },
];

describe("reportes de cobranza", () => {
  it("antigüedad: agrupa por rangos y solo cuenta cuentas con saldo", () => {
    const { filas } = antiguedadDeSaldos(cuentas);
    expect(filas[0]).toEqual(["Al corriente (sin vencer)", "1", "$1,500.00"]);
    expect(filas[1]).toEqual(["1 a 30 días", "1", "$2,000.00"]);
    expect(filas[2]).toEqual(["31 a 60 días", "1", "$500.00"]);
    expect(filas[3]).toEqual(["61 a 90 días", "0", "$0.00"]);
    expect(filas[4]).toEqual(["Más de 90 días", "1", "$300.00"]);
    expect(filas[5]).toEqual(["Total", "4", "$4,300.00"]);
  });

  it("cartera vencida: ordena por días y excluye al corriente y a las pagadas", () => {
    const { filas } = carteraVencida(cuentas);
    expect(filas.map((f) => f[0])).toEqual(["Alumno Cuatro", "Alumno Tres", "Alumno Dos"]);
    expect(filas[1][1]).toBe("—");
  });

  it("promesas: solo las del tipo promesa, con fecha dd/mm/aaaa", () => {
    const { filas } = seguimientoDePromesas(actividades);
    expect(filas).toHaveLength(1);
    expect(filas[0].slice(0, 4)).toEqual(["Alumno Dos", "20/12/2026", "$1,000.00", "prometido"]);
    expect(seguimientoDePromesas(actividades, 3).filas).toHaveLength(0);
  });

  it("resumen: indicadores reales y alcance por cuenta", () => {
    const todos = Object.fromEntries(resumenEjecutivo(cuentas, actividades).filas);
    expect(todos["Total por cobrar"]).toBe("$4,300.00");
    expect(todos["Cuentas con saldo"]).toBe("4");
    expect(todos["Cuentas vencidas (incluye morosas)"]).toBe("3");
    expect(todos["Cuentas morosas (más de 30 días)"]).toBe("2");
    expect(todos["Promesas de pago activas"]).toBe("1");
    expect(todos["Recordatorios registrados sin envío"]).toBe("1");
    expect(todos["Actividades de cobranza registradas"]).toBe("3");

    const unaCuenta = Object.fromEntries(construirReporteGestion("ejecutivo", cuentas, actividades, 3).filas);
    expect(unaCuenta["Total por cobrar"]).toBe("$500.00");
    expect(unaCuenta["Actividades de cobranza registradas"]).toBe("2");
  });

  it("sin datos, los reportes salen vacíos y no inventan cifras", () => {
    expect(construirReporte("cartera-vencida", [], []).filas).toHaveLength(0);
    expect(construirReporte("promesas", [], []).filas).toHaveLength(0);
    expect(Object.fromEntries(construirReporte("resumen", [], []).filas)["Total por cobrar"]).toBe("$0.00");
  });

  it("listado: solo cuentas con saldo y vencimiento formateado", () => {
    const { columnas, filas } = listadoDeCuentas(cuentas);
    expect(columnas).toHaveLength(8);
    expect(filas).toHaveLength(4);
    expect(filas[0][7]).toBe("31/12/2026");
  });

  it("fechaCorta: fecha sin hora no se recorre por zona horaria y valores vacíos dan guion", () => {
    expect(fechaCorta("2026-01-01")).toBe("01/01/2026");
    expect(fechaCorta("2026-01-01T03:00:00.000Z")).toBe("31/12/2025");
    expect(fechaCorta(null)).toBe("—");
    expect(fechaCorta("no es fecha")).toBe("—");
  });
});

describe("formatos de salida", () => {
  it("CSV: BOM, comillas escapadas y fórmulas neutralizadas", () => {
    expect(celdaCsv('dijo "hola"')).toBe('"dijo ""hola"""');
    expect(celdaCsv("=HYPERLINK(\"x\")")).toBe('"\'=HYPERLINK(""x"")"');
    expect(celdaCsv("+1")).toBe("\"'+1\"");
    expect(celdaCsv("-5")).toBe("\"'-5\"");
    expect(celdaCsv("@cmd")).toBe("\"'@cmd\"");
    const csv = aCsv({ columnas: ["A", "B"], filas: [["1", "x,y"]] });
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toBe('\uFEFF"A","B"\r\n"1","x,y"\r\n');
  });

  it("HTML: escapa texto del usuario y solo admite logotipos seguros", () => {
    expect(escapeHtml(`<script>alert("x")</script>&'`)).toBe("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;&amp;&#39;");
    const meta = { institucion: "<b>Colegio</b>", generado: "hoy" };
    const html = aHtml("Reporte <i>", { columnas: ["<th>"], filas: [["<img src=x onerror=alert(1)>"]] }, { ...meta, logoUrl: 'javascript:alert(1)' });
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("<b>Colegio</b>");
    expect(html).not.toContain("javascript:");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    const conLogo = aHtml("R", { columnas: ["A"], filas: [] }, { ...meta, logoUrl: "data:image/png;base64,AAAA" });
    expect(conLogo).toContain('src="data:image/png;base64,AAAA"');
    expect(conLogo).toContain("Sin registros para este reporte.");
  });

  it("logoSeguro: solo imagen en línea o https", () => {
    expect(logoSeguro("data:image/png;base64,AAAA")).toBe("data:image/png;base64,AAAA");
    expect(logoSeguro("https://ejemplo.mx/logo.png")).toBe("https://ejemplo.mx/logo.png");
    expect(logoSeguro("javascript:alert(1)")).toBeNull();
    expect(logoSeguro("http://ejemplo.mx/logo.png")).toBeNull();
    expect(logoSeguro("data:text/html;base64,AAAA")).toBeNull();
    expect(logoSeguro(null)).toBeNull();
  });

  it("TXT: encabezado, columnas y conteo de registros", () => {
    const txt = aTxt("Cartera", { columnas: ["A", "B"], filas: [["1", "2"]] }, { institucion: "Colegio Demo", generado: "29/12/2026" });
    expect(txt).toContain("Colegio Demo");
    expect(txt).toContain("A | B");
    expect(txt).toContain("1 | 2");
    expect(txt).toContain("Registros: 1");
  });
});
