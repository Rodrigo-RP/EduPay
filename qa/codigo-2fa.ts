/**
 * Código de 6 dígitos para entrar con las cuentas del entorno LOCAL de pruebas, sin app autenticadora.
 *
 *   bash qa/codigo-2fa.sh <secreto>   -> pantalla "Configura la autenticación": el código manual que muestra la pantalla.
 *   bash qa/codigo-2fa.sh <correo>    -> cuenta que ya registró su 2FA: el código vigente para iniciar sesión.
 *
 * Solo funciona contra la base desechable (edupay:test): el lector de pruebas se niega con cualquier otra.
 * Un código dura unos 30 segundos; si caduca, vuelve a pedirlo.
 */
import { enrollmentCodeForTest, staffTotpCodeForTest } from "../server/test-support/staff-totp";
import { pool } from "../server/db";

const arg = (process.argv[2] ?? "").trim();
if (!arg) {
  console.error("Uso: bash qa/codigo-2fa.sh <correo | código manual de la pantalla de registro>");
  process.exit(2);
}
try {
  const code = arg.includes("@") ? await staffTotpCodeForTest(arg) : enrollmentCodeForTest(arg.replace(/\s+/g, ""));
  if (!code) {
    console.error(`${arg} todavía no tiene 2FA registrado: en la pantalla de registro copia el código manual y pídelo con ese texto.`);
    process.exit(1);
  }
  console.log(code);
} finally {
  await pool.end();
}
