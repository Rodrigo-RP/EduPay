export type SearchResultKind = "alumno" | "tutor" | "pago" | "cargo";

/** Destino de un resultado de la búsqueda global. Estudiantes lee `studentId`; las demás pantallas aún no leen el parámetro. */
export function searchResultHref(kind: SearchResultKind | string, id: number | string): string {
  switch (kind) {
    case "alumno": return `/estudiantes?studentId=${id}`;
    case "tutor": return `/familias?guardian=${id}`;
    case "pago": return `/pagos?id=${id}`;
    default: return `/cargos?id=${id}`;
  }
}
