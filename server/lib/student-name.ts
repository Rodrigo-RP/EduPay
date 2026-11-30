/**
 * Separa un "Nombre Completo" en nombres y apellidos para la importación legada (Q-21).
 *
 * Es una heurística, no una certeza: no hay forma de saber dónde termina el nombre de pila.
 * - Con coma se entiende "Apellidos, Nombres" (los apellidos son los dos primeros términos).
 * - Sin coma: 3 o más términos, los dos últimos son apellidos; 2 términos, nombre y apellido paterno; 1 término, solo nombres.
 */
export function splitStudentName(full: string): { nombres: string; apellido_paterno: string | null; apellido_materno: string | null } {
  const clean = (value: string) => value.replace(/\s+/g, " ").trim();
  const text = clean(full);
  const comma = text.indexOf(",");
  if (comma > 0 && comma < text.length - 1) {
    const surnames = clean(text.slice(0, comma)).split(" ");
    const given = clean(text.slice(comma + 1));
    if (given) {
      return {
        nombres: given,
        apellido_paterno: surnames[0] || null,
        apellido_materno: surnames.length > 1 ? surnames.slice(1).join(" ") : null,
      };
    }
  }
  const words = text.replace(/,/g, " ").split(/\s+/).filter(Boolean);
  if (words.length >= 3) {
    return { nombres: words.slice(0, -2).join(" "), apellido_paterno: words[words.length - 2], apellido_materno: words[words.length - 1] };
  }
  if (words.length === 2) return { nombres: words[0], apellido_paterno: words[1], apellido_materno: null };
  return { nombres: words[0] ?? "", apellido_paterno: null, apellido_materno: null };
}
