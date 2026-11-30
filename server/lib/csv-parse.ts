/**
 * Lector de CSV (RFC 4180) para las importaciones: respeta comas, saltos de línea y comillas dobles escapadas ("")
 * dentro de campos entre comillas, acepta CRLF y quita el BOM de UTF-8 que agrega Excel (Q-21, Q-22).
 * Devuelve las filas como listas de campos; ignora las filas totalmente vacías.
 */
export function parseCsv(input: string, delimiter = ","): string[][] {
  const text = input.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let field = "";
  let row: string[] = [];
  let inQuotes = false;

  const endField = () => { row.push(field); field = ""; };
  const endRow = () => {
    endField();
    if (row.some((value) => value.trim() !== "")) rows.push(row);
    row = [];
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"' && field === "") {
      inQuotes = true;
    } else if (ch === delimiter) {
      endField();
    } else if (ch === "\n") {
      endRow();
    } else if (ch === "\r") {
      if (text[i + 1] === "\n") i++;
      endRow();
    } else field += ch;
  }
  if (field !== "" || row.length > 0) endRow();
  return rows;
}

/** Convierte las filas de `parseCsv` en objetos usando la primera fila como encabezados. */
export function csvToObjects(input: string, delimiter = ","): Record<string, string>[] {
  const [headers, ...rows] = parseCsv(input, delimiter);
  if (!headers) return [];
  const names = headers.map((h) => h.trim());
  return rows.map((values) => {
    const obj: Record<string, string> = {};
    names.forEach((name, index) => { obj[name] = (values[index] ?? "").trim(); });
    return obj;
  });
}
