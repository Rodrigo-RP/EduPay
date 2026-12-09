/**
 * Campos de un tutor que manda el Dashboard (puente de Firebase): se cambian solo allá.
 * Para un tutor enlazado a una identidad de Firebase, EduPay los muestra bloqueados y el servidor ignora cualquier
 * valor que reciba en ellos. RFC, domicilio y contacto de emergencia no figuran aquí: son datos complementarios que
 * solo existen en EduPay y siguen editables. Los teléfonos (celular y teléfono de casa) tampoco: el Dashboard solo
 * llena un teléfono vacío y, si EduPay ya tiene uno distinto, se conserva y se avisa (decisión de Karla, 9-dic-2026).
 * Fuente única para el servidor y el cliente.
 */
export const DASHBOARD_MANAGED_GUARDIAN_FIELDS = [
  "tipo_guardian", "nombres", "apellido_paterno", "apellido_materno", "curp",
  "correo_institucional_familiar", "email",
] as const;

export type DashboardManagedGuardianField = typeof DASHBOARD_MANAGED_GUARDIAN_FIELDS[number];

export const isDashboardManagedGuardianField = (key: string): boolean =>
  (DASHBOARD_MANAGED_GUARDIAN_FIELDS as readonly string[]).includes(key);
