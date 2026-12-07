import { getTableColumns } from "drizzle-orm";
import { students } from "@shared/schema";

/** Lista de columnas de `students` sin credenciales para SQL directo (en lugar de `SELECT *`): `username` y `password_hash` no salen (Q-49). */
export const STUDENT_PUBLIC_COLUMNS_SQL = Object.entries(getTableColumns(students))
  .filter(([key]) => key !== "username" && key !== "password_hash")
  .map(([, column]) => `"${column.name}"`)
  .join(", ");
