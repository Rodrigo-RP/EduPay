/**
 * Visibilidad de pagos en la pantalla Pagos. El servidor ya filtra por escuela y permiso (/api/payments);
 * aquí solo se acota lo que ven admisiones y asistente. El estado que el servidor guarda para un pago
 * cobrado es 'exitoso'; 'completado' se acepta por compatibilidad con datos históricos.
 */
const COBRADO = ["exitoso", "completado"];

const incluye = (nombre: string, palabras: string[]) => {
  const n = (nombre || "").toLowerCase();
  return palabras.some((p) => n.includes(p));
};

export function canViewPaymentConcept(role: string, conceptName: string): boolean {
  switch (role) {
    case "admisiones":
    case "asistente":
      return incluye(conceptName, ["inscripción", "inscripcion"]);
    default:
      return true;
  }
}

export function canViewPaymentStatus(role: string, status: string): boolean {
  switch (role) {
    case "admisiones":
    case "asistente":
      return COBRADO.includes(status) || status === "pendiente";
    default:
      return true;
  }
}

/** El pago ya entró (estado cobrado). Misma definición que el servidor: 'exitoso'. */
export const isPaymentCollected = (status: string): boolean => COBRADO.includes(status);

export function paymentStatusLabel(status: string): string {
  if (COBRADO.includes(status)) return "Exitoso";
  return status === "pendiente" ? "Pendiente" : "Fallido";
}

export function paymentStatusClass(status: string): string {
  if (COBRADO.includes(status)) return "bg-green-100 text-green-800";
  return status === "fallido" ? "bg-red-100 text-red-800" : "bg-yellow-100 text-yellow-800";
}
