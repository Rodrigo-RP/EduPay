/**
 * REPORTES DE COBRANZA — contenido calculado con las cuentas y las actividades reales de la pantalla
 * Cuentas por Cobrar. Funciones puras, sin DOM ni red, para poder probarlas y reutilizarlas en la
 * descarga CSV, TXT y la vista de impresión (PDF).
 *
 * Antes la pantalla descargaba datos de ejemplo escritos en el código; nada de aquí inventa cifras.
 */
import { SCHOOL_TIME_ZONE } from "./school-date";

export type CuentaReporte = {
  id: number;
  estudiante: string;
  responsable?: string | null;
  nivel_escolar?: string | null;
  grado?: string | null;
  concepto: string;
  pendiente_pagar_centavos: number;
  estado_cobranza: string;
  dias_vencido: number;
  fecha_vencimiento?: string | null;
};

export type ActividadReporte = {
  id: number;
  charge_id: number;
  estudiante: string;
  tipo: string;
  estado: string;
  titulo: string;
  descripcion?: string | null;
  fecha_programada?: string | null;
  monto_centavos?: number | null;
  canal?: string | null;
  created_at: string;
};

/** Tabla única: los indicadores del resumen también se expresan como filas "Indicador, Valor". */
export type ContenidoReporte = { columnas: string[]; filas: string[][] };

export type ReporteCobranzaId = "antiguedad" | "cartera-vencida" | "promesas" | "resumen";
export type FormatoReporte = "PDF" | "CSV";

export const REPORTES_COBRANZA: ReadonlyArray<{
  id: ReporteCobranzaId;
  nombre: string;
  descripcion: string;
  formato: FormatoReporte;
}> = [
  { id: "antiguedad", nombre: "Antigüedad de saldos", descripcion: "Saldo pendiente agrupado por días vencidos", formato: "PDF" },
  { id: "cartera-vencida", nombre: "Cartera vencida", descripcion: "Cuentas con saldo cuya fecha de vencimiento ya pasó", formato: "CSV" },
  { id: "promesas", nombre: "Seguimiento de promesas", descripcion: "Promesas de pago registradas en el historial de cobranza", formato: "CSV" },
  { id: "resumen", nombre: "Resumen ejecutivo de cobranza", descripcion: "Indicadores de cartera y de gestión al día de hoy", formato: "PDF" },
];

export type TipoReporteGestion = "ejecutivo" | "actividades" | "promesas";

const moneda = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
export const formatMxn = (centavos: number): string => moneda.format((Number(centavos) || 0) / 100);

/** dd/mm/aaaa. Una fecha sin hora se reordena tal cual; una marca de tiempo se pasa al día escolar de México. */
export function fechaCorta(valor?: string | null): string {
  if (!valor) return "—";
  const texto = String(valor);
  const soloFecha = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto);
  if (soloFecha) return `${soloFecha[3]}/${soloFecha[2]}/${soloFecha[1]}`;
  const fecha = new Date(texto);
  if (Number.isNaN(fecha.getTime())) return "—";
  return fecha.toLocaleDateString("es-MX", { timeZone: SCHOOL_TIME_ZONE, day: "2-digit", month: "2-digit", year: "numeric" });
}

const conSaldo = (cuentas: CuentaReporte[]) => cuentas.filter((c) => Number(c.pendiente_pagar_centavos) > 0);
const esVencida = (c: CuentaReporte) => ["VENCIDO", "MOROSO"].includes(c.estado_cobranza);
const esPendiente = (a: ActividadReporte) => a.estado === "pendiente" || a.estado === "programado";

const RANGOS: Array<{ etiqueta: string; contiene: (dias: number) => boolean }> = [
  { etiqueta: "Al corriente (sin vencer)", contiene: (d) => d <= 0 },
  { etiqueta: "1 a 30 días", contiene: (d) => d >= 1 && d <= 30 },
  { etiqueta: "31 a 60 días", contiene: (d) => d >= 31 && d <= 60 },
  { etiqueta: "61 a 90 días", contiene: (d) => d >= 61 && d <= 90 },
  { etiqueta: "Más de 90 días", contiene: (d) => d > 90 },
];

export function antiguedadDeSaldos(cuentas: CuentaReporte[]): ContenidoReporte {
  const abiertas = conSaldo(cuentas);
  const filas = RANGOS.map((rango) => {
    const grupo = abiertas.filter((c) => rango.contiene(Number(c.dias_vencido) || 0));
    const monto = grupo.reduce((suma, c) => suma + Number(c.pendiente_pagar_centavos), 0);
    return [rango.etiqueta, String(grupo.length), formatMxn(monto)];
  });
  const total = abiertas.reduce((suma, c) => suma + Number(c.pendiente_pagar_centavos), 0);
  filas.push(["Total", String(abiertas.length), formatMxn(total)]);
  return { columnas: ["Rango", "Cuentas", "Monto pendiente"], filas };
}

export function carteraVencida(cuentas: CuentaReporte[]): ContenidoReporte {
  const filas = conSaldo(cuentas)
    .filter((c) => Number(c.dias_vencido) > 0)
    .sort((a, b) => Number(b.dias_vencido) - Number(a.dias_vencido) || Number(b.pendiente_pagar_centavos) - Number(a.pendiente_pagar_centavos))
    .map((c) => [
      c.estudiante,
      c.responsable || "—",
      c.concepto,
      formatMxn(c.pendiente_pagar_centavos),
      String(c.dias_vencido),
      c.estado_cobranza,
    ]);
  return { columnas: ["Estudiante", "Responsable de pago", "Concepto", "Monto pendiente", "Días vencido", "Estado"], filas };
}

export function seguimientoDePromesas(actividades: ActividadReporte[], chargeId?: number | null): ContenidoReporte {
  const filas = actividades
    .filter((a) => a.tipo === "promesa" && (chargeId == null || a.charge_id === chargeId))
    .sort((a, b) => String(a.fecha_programada || "").localeCompare(String(b.fecha_programada || "")))
    .map((a) => [
      a.estudiante,
      fechaCorta(a.fecha_programada),
      a.monto_centavos ? formatMxn(Number(a.monto_centavos)) : "—",
      a.estado,
      fechaCorta(a.created_at),
    ]);
  return { columnas: ["Estudiante", "Fecha prometida", "Monto prometido", "Estado", "Registrada el"], filas };
}

export function resumenEjecutivo(
  cuentas: CuentaReporte[],
  actividades: ActividadReporte[],
  chargeId?: number | null,
): ContenidoReporte {
  const cuentasDelAlcance = chargeId == null ? cuentas : cuentas.filter((c) => c.id === chargeId);
  const actividadesDelAlcance = chargeId == null ? actividades : actividades.filter((a) => a.charge_id === chargeId);
  const abiertas = conSaldo(cuentasDelAlcance);
  const total = abiertas.reduce((suma, c) => suma + Number(c.pendiente_pagar_centavos), 0);
  const filas: string[][] = [
    ["Total por cobrar", formatMxn(total)],
    ["Cuentas con saldo", String(abiertas.length)],
    ["Cuentas vencidas (incluye morosas)", String(abiertas.filter(esVencida).length)],
    ["Cuentas morosas (más de 30 días)", String(abiertas.filter((c) => c.estado_cobranza === "MOROSO").length)],
    ["Promesas de pago activas", String(actividadesDelAlcance.filter((a) => a.tipo === "promesa" && a.estado === "prometido").length)],
    ["Recordatorios registrados sin envío", String(actividadesDelAlcance.filter((a) => a.tipo === "recordatorio" && esPendiente(a)).length)],
    ["Actividades de cobranza registradas", String(actividadesDelAlcance.length)],
  ];
  return { columnas: ["Indicador", "Valor"], filas };
}

export function registroDeActividades(actividades: ActividadReporte[], chargeId?: number | null): ContenidoReporte {
  const filas = actividades
    .filter((a) => chargeId == null || a.charge_id === chargeId)
    .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
    .map((a) => [
      fechaCorta(a.created_at),
      a.estudiante,
      a.tipo,
      a.estado,
      a.canal || "—",
      a.descripcion || a.titulo || "—",
    ]);
  return { columnas: ["Fecha", "Estudiante", "Tipo", "Estado", "Canal", "Detalle"], filas };
}

export function construirReporte(
  id: ReporteCobranzaId,
  cuentas: CuentaReporte[],
  actividades: ActividadReporte[],
): ContenidoReporte {
  switch (id) {
    case "antiguedad": return antiguedadDeSaldos(cuentas);
    case "cartera-vencida": return carteraVencida(cuentas);
    case "promesas": return seguimientoDePromesas(actividades);
    case "resumen": return resumenEjecutivo(cuentas, actividades);
  }
}

export function construirReporteGestion(
  tipo: TipoReporteGestion,
  cuentas: CuentaReporte[],
  actividades: ActividadReporte[],
  chargeId?: number | null,
): ContenidoReporte {
  switch (tipo) {
    case "ejecutivo": return resumenEjecutivo(cuentas, actividades, chargeId);
    case "actividades": return registroDeActividades(actividades, chargeId);
    case "promesas": return seguimientoDePromesas(actividades, chargeId);
  }
}

/** Listado de cuentas (el que se ve en pantalla, ya filtrado) para los botones TXT, CSV y PDF del encabezado. */
export function listadoDeCuentas(cuentas: CuentaReporte[]): ContenidoReporte {
  const filas = conSaldo(cuentas).map((c) => [
    c.estudiante,
    c.responsable || "—",
    c.nivel_escolar || c.grado || "—",
    c.concepto,
    formatMxn(c.pendiente_pagar_centavos),
    c.estado_cobranza,
    String(c.dias_vencido),
    fechaCorta(c.fecha_vencimiento),
  ]);
  return {
    columnas: ["Estudiante", "Responsable de pago", "Nivel", "Concepto", "Monto pendiente", "Estado", "Días vencido", "Vencimiento"],
    filas,
  };
}

// ── Formatos de salida ───────────────────────────────────────────────────────────────────────────

export function escapeHtml(valor: unknown): string {
  return String(valor ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Celda CSV: comillas dobladas y sin fórmulas ejecutables (una celda que empieza con = + - @ se abre como texto). */
export function celdaCsv(valor: unknown): string {
  let texto = String(valor ?? "");
  if (/^[=+\-@\t\r]/.test(texto)) texto = `'${texto}`;
  return `"${texto.replace(/"/g, '""')}"`;
}

export function aCsv(contenido: ContenidoReporte): string {
  const lineas = [contenido.columnas, ...contenido.filas].map((fila) => fila.map(celdaCsv).join(","));
  return `\uFEFF${lineas.join("\r\n")}\r\n`;
}

export function aTxt(titulo: string, contenido: ContenidoReporte, meta: { institucion: string; generado: string }): string {
  const lineas = [
    meta.institucion,
    titulo,
    `Generado el ${meta.generado}`,
    "",
    contenido.columnas.join(" | "),
    "-".repeat(Math.max(20, contenido.columnas.join(" | ").length)),
    ...contenido.filas.map((fila) => fila.join(" | ")),
    "",
    `Registros: ${contenido.filas.length}`,
  ];
  return `${lineas.join("\r\n")}\r\n`;
}

/** Solo se incrusta un logotipo que sea una imagen en línea o una dirección https; cualquier otra cosa se omite. */
export function logoSeguro(logoUrl?: string | null): string | null {
  if (!logoUrl) return null;
  return /^(data:image\/(png|jpeg|jpg|gif|webp|svg\+xml);base64,|https:\/\/)/i.test(logoUrl) ? logoUrl : null;
}

/** HTML imprimible (el PDF se guarda desde el diálogo de impresión). Todo valor se escapa. */
export function aHtml(
  titulo: string,
  contenido: ContenidoReporte,
  meta: { institucion: string; generado: string; logoUrl?: string | null },
): string {
  const logo = logoSeguro(meta.logoUrl);
  const encabezados = contenido.columnas.map((c) => `<th>${escapeHtml(c)}</th>`).join("");
  const filas = contenido.filas.length
    ? contenido.filas.map((fila) => `<tr>${fila.map((celda) => `<td>${escapeHtml(celda)}</td>`).join("")}</tr>`).join("")
    : `<tr><td colspan="${contenido.columnas.length}">Sin registros para este reporte.</td></tr>`;
  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<title>${escapeHtml(titulo)} - ${escapeHtml(meta.institucion)}</title>
<style>
  body { font-family: Arial, sans-serif; margin: 20px; color: #222; }
  .encabezado { text-align: center; border-bottom: 2px solid #333; padding-bottom: 10px; margin-bottom: 20px; }
  .logo { max-width: 60px; max-height: 60px; margin: 0 auto 10px; display: block; }
  table { width: 100%; border-collapse: collapse; margin-top: 20px; font-size: 13px; }
  th, td { border: 1px solid #ddd; padding: 6px 8px; text-align: left; }
  th { background-color: #f2f2f2; }
  .pie { margin-top: 30px; text-align: center; border-top: 1px solid #ddd; padding-top: 12px; color: #666; font-size: 12px; }
</style>
</head>
<body>
<div class="encabezado">
${logo ? `<img class="logo" src="${escapeHtml(logo)}" alt="Logotipo">` : ""}
<h1>${escapeHtml(meta.institucion)}</h1>
<h2>${escapeHtml(titulo)}</h2>
<p>Generado el ${escapeHtml(meta.generado)}</p>
</div>
<table><thead><tr>${encabezados}</tr></thead><tbody>${filas}</tbody></table>
<div class="pie">Registros: ${contenido.filas.length}</div>
</body>
</html>`;
}
