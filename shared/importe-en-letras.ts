/**
 * Importe en letras para comprobantes en pesos mexicanos: "CINCO MIL TRESCIENTOS PESOS 50/100 M.N.".
 * Entrada en centavos (entero). Cubre hasta 999,999,999,999 pesos.
 */
const UNIDADES = [
  "CERO", "UN", "DOS", "TRES", "CUATRO", "CINCO", "SEIS", "SIETE", "OCHO", "NUEVE", "DIEZ", "ONCE", "DOCE", "TRECE",
  "CATORCE", "QUINCE", "DIECISÉIS", "DIECISIETE", "DIECIOCHO", "DIECINUEVE", "VEINTE", "VEINTIÚN", "VEINTIDÓS",
  "VEINTITRÉS", "VEINTICUATRO", "VEINTICINCO", "VEINTISÉIS", "VEINTISIETE", "VEINTIOCHO", "VEINTINUEVE",
];
const DECENAS = ["", "", "", "TREINTA", "CUARENTA", "CINCUENTA", "SESENTA", "SETENTA", "OCHENTA", "NOVENTA"];
const CENTENAS = [
  "", "CIENTO", "DOSCIENTOS", "TRESCIENTOS", "CUATROCIENTOS", "QUINIENTOS", "SEISCIENTOS", "SETECIENTOS",
  "OCHOCIENTOS", "NOVECIENTOS",
];

function menorDeMil(n: number): string {
  if (n === 100) return "CIEN";
  const partes: string[] = [];
  const centenas = Math.floor(n / 100);
  const resto = n % 100;
  if (centenas) partes.push(CENTENAS[centenas]);
  if (resto) {
    if (resto < 30) {
      partes.push(UNIDADES[resto]);
    } else {
      const decena = Math.floor(resto / 10);
      const unidad = resto % 10;
      partes.push(unidad ? `${DECENAS[decena]} Y ${UNIDADES[unidad]}` : DECENAS[decena]);
    }
  }
  return partes.join(" ");
}

function enteroEnLetras(n: number): string {
  if (n === 0) return "CERO";
  const millones = Math.floor(n / 1_000_000);
  const miles = Math.floor((n % 1_000_000) / 1000);
  const resto = n % 1000;
  const partes: string[] = [];
  if (millones) partes.push(millones === 1 ? "UN MILLÓN" : `${enteroEnLetras(millones)} MILLONES`);
  if (miles) partes.push(miles === 1 ? "MIL" : `${menorDeMil(miles)} MIL`);
  if (resto) partes.push(menorDeMil(resto));
  return partes.join(" ");
}

export function importeEnLetras(centavos: number): string {
  if (!Number.isSafeInteger(centavos) || centavos < 0 || centavos >= 1e14) return "";
  const pesos = Math.floor(centavos / 100);
  const cc = String(centavos % 100).padStart(2, "0");
  const redondo = pesos > 0 && pesos % 1_000_000 === 0;
  const letras = pesos === 1 ? "UN" : enteroEnLetras(pesos);
  return `${letras}${redondo ? " DE" : ""} ${pesos === 1 ? "PESO" : "PESOS"} ${cc}/100 M.N.`;
}
