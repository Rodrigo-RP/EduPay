/**
 * Lectura del extracto bancario en CSV que se pega en Caja y Conciliación (Importar SPEI).
 * Columnas, en orden: fecha, descripcion, monto, referencia, nombre_ordenante, clabe_ordenante.
 * Funciones puras. El servidor sigue siendo quien valida y decide: aquí solo se interpreta el texto
 * y se avisa de lo que probablemente va a rechazar.
 */

/** CSV con comas dentro de comillas, comillas dobles escapadas ("") y saltos de línea \n o \r\n. Omite líneas vacías. */
export function parseCsv(texto: string): string[][] {
  const s = texto.replace(/^\uFEFF/, "");
  const filas: string[][] = [];
  let fila: string[] = [];
  let campo = "";
  let enComillas = false;
  const cerrarCampo = () => { fila.push(campo.trim()); campo = ""; };
  const cerrarFila = () => {
    cerrarCampo();
    if (fila.some((valor) => valor !== "")) filas.push(fila);
    fila = [];
  };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (enComillas) {
      if (c === '"') {
        if (s[i + 1] === '"') { campo += '"'; i++; } else { enComillas = false; }
      } else {
        campo += c;
      }
    } else if (c === '"' && campo.trim() === "") {
      campo = "";
      enComillas = true;
    } else if (c === ",") {
      cerrarCampo();
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      cerrarFila();
    } else {
      campo += c;
    }
  }
  if (campo !== "" || fila.length > 0) cerrarFila();
  return filas;
}

function fechaIsoValida(iso: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return false;
  const [anio, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(anio, mes - 1, dia));
  return d.getUTCFullYear() === anio && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia;
}

/** Acepta AAAA-MM-DD y DD/MM/AAAA. Lo que no reconoce lo devuelve igual y con aviso. */
export function normalizarFecha(valor: string): { fecha: string; aviso?: string } {
  const v = valor.trim();
  if (v === "") return { fecha: "", aviso: "falta la fecha" };
  if (fechaIsoValida(v)) return { fecha: v };
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v);
  if (dmy) {
    const iso = `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
    if (fechaIsoValida(iso)) return { fecha: iso };
  }
  return { fecha: v, aviso: "fecha no válida (usa AAAA-MM-DD o DD/MM/AAAA)" };
}

/** Quita "$" y espacios, y las comas de miles ("1,234.50" pasa a "1234.50"). */
export function normalizarMonto(valor: string): { monto: string; aviso?: string } {
  let v = valor.replace(/[$\s]/g, "");
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(v)) v = v.replace(/,/g, "");
  if (v === "" || !Number.isFinite(Number(v))) return { monto: v, aviso: "monto no numérico" };
  return { monto: v };
}

export type FilaExtracto = {
  /** Número de línea del texto pegado (1 = encabezado). */
  linea: number;
  fecha: string;
  descripcion: string;
  monto: string;
  tipo: "credito" | "debito";
  referencia: string;
  nombre: string;
  clabe: string;
  avisos: string[];
};

export function leerExtractoCsv(texto: string): { filas: FilaExtracto[]; omitidas: number } {
  const registros = parseCsv(texto);
  const filas: FilaExtracto[] = [];
  let omitidas = 0;
  registros.slice(1).forEach((cols, indice) => {
    if (cols.length < 3) { omitidas++; return; }
    const avisos: string[] = [];
    const f = normalizarFecha(cols[0] ?? "");
    const m = normalizarMonto(cols[2] ?? "");
    if (f.aviso) avisos.push(f.aviso);
    if (m.aviso) avisos.push(m.aviso);
    const clabe = (cols[5] ?? "").replace(/[\s-]/g, "");
    if (clabe !== "" && !/^\d{18}$/.test(clabe)) avisos.push("la CLABE debe tener 18 dígitos");
    filas.push({
      linea: indice + 2,
      fecha: f.fecha,
      descripcion: cols[1] || "Sin descripción",
      monto: m.monto,
      tipo: Number(m.monto) > 0 ? "credito" : "debito",
      referencia: cols[3] ?? "",
      nombre: cols[4] ?? "",
      clabe,
      avisos,
    });
  });
  return { filas, omitidas };
}
