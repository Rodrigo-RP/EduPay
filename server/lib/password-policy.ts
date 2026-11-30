/**
 * Política de contraseña del personal: al menos 12 caracteres y no más de 72 bytes (bcrypt trunca lo que pase de 72).
 * La misma regla que ya exigía el cambio de la contraseña inicial; se aplica también al alta de usuarios y al cambio voluntario (Q-02, Q-03).
 */
export const STAFF_PASSWORD_MIN_LENGTH = 12;
export const STAFF_PASSWORD_MAX_BYTES = 72;
export const STAFF_PASSWORD_MESSAGE = "La contraseña debe tener al menos 12 caracteres y máximo 72 bytes.";

export function isValidStaffPassword(value: unknown): value is string {
  return typeof value === "string"
    && value.length >= STAFF_PASSWORD_MIN_LENGTH
    && Buffer.byteLength(value, "utf8") <= STAFF_PASSWORD_MAX_BYTES;
}

/** Correo con forma usuario@dominio.tld, sin espacios y de hasta 255 caracteres. */
export function isValidEmail(value: unknown): value is string {
  return typeof value === "string" && value.length <= 255 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
