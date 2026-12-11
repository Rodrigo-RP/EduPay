/**
 * Antigüedad legible de la última sincronización con el Dashboard: "hace 40 min", "hace 5 h", "hace 1 día 1 h".
 * Sin minutos sueltos más allá de la primera hora, para que el texto del aviso no cambie cada minuto.
 */
export function formatearAntiguedad(minutos: number | null | undefined): string {
  if (minutos === null || minutos === undefined || !Number.isFinite(minutos) || minutos < 0) return "hace tiempo";
  const total = Math.floor(minutos);
  if (total < 1) return "hace menos de 1 min";
  if (total < 60) return `hace ${total} min`;
  const horasTotales = Math.floor(total / 60);
  if (horasTotales < 24) return `hace ${horasTotales} h`;
  const dias = Math.floor(horasTotales / 24);
  const horas = horasTotales % 24;
  return `hace ${dias} ${dias === 1 ? "día" : "días"}${horas > 0 ? ` ${horas} h` : ""}`;
}
