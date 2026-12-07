# Propuesta: índices únicos contra duplicados de alumnos y tutores

**Estado:** propuesta del 07-dic-2026. **No hay migración creada ni nada aplicado.** Requiere la autorización explícita de Karla ("Autorizo…") antes de crear la migración y otra antes de aplicarla en Cloud SQL.

## Qué evita hoy el código y qué no
Desde el 07-dic-2026 las importaciones (`server/lib/import-dedup.ts`) y la creación de familias (`family-service.ts`) comprueban si el alumno o el tutor ya existe, con bloqueos para que dos procesos no comprueben a la vez. Eso protege solo a los caminos que usan esa revisión. La base de datos no tiene ningún índice único sobre alumnos ni tutores, así que nada impide un duplicado si otro proceso escribe directo (el puente, un script, una importación futura).

## Paso 0: contar lo que ya existe (solo lectura)
Archivo: `scripts/sql/duplicados-lectura.sql`. Corre en una transacción de solo lectura y no muestra nombres ni correos, solo conteos e ids. Se ejecuta con el proxy de Cloud SQL y la clave en `PGPASSWORD`:

```
psql "host=127.0.0.1 port=5432 dbname=edupay user=<usuario de lectura>" -f scripts/sql/duplicados-lectura.sql
```

Da tres resultados:
1. **Resumen** de 12 métricas (alumnos con la misma CURP, con el mismo nombre en el campus, tutores con el mismo correo, etc.).
2. **Detalle**: un renglón por grupo repetido, con los ids de los registros.
3. **Correos compartidos**: para cada correo usado por más de un tutor, indica si esos tutores están vinculados al mismo alumno. Si lo están, probablemente son el padre y la madre compartiendo un correo familiar, no un tutor registrado dos veces.

Lo que digan esos resultados decide el resto de esta propuesta. **No hay que crear ningún índice mientras haya grupos repetidos**, porque la creación fallaría.

## Índices propuestos

### 1. Alumnos: una CURP por escuela (recomendado, condicionado al paso 0)
```sql
CREATE UNIQUE INDEX "students_tenant_curp_uidx"
  ON "students" ("tenant_id", (upper(btrim("curp"))))
  WHERE "curp" IS NOT NULL AND btrim("curp") <> '';
```
- Es seguro en concepto: una CURP identifica a una sola persona. Los hermanos tienen CURP distinta.
- Solo se puede crear si la métrica 03 del resumen da 0.
- **Riesgo con el puente:** el puente rellena la CURP de alumnos existentes (`curp` está en `UPDATABLE`, `firebase-bridge-sync.ts`). Si el Dashboard trae la misma CURP para dos alumnos (error de captura allá), el índice haría fallar esa actualización y, como la sincronización es una sola transacción, cancelaría toda la corrida. Antes de crear el índice, el plan del puente (`firebase-bridge-plan.ts`) debe detectar esa colisión y omitir ese dato con una advertencia. Es un cambio de código aparte, con pruebas.

### 2. Tutores: un correo por escuela (NO recomendado por ahora)
```sql
-- Solo si el paso 0 demuestra que ningún correo lo comparten tutores distintos.
CREATE UNIQUE INDEX "guardians_tenant_email_uidx"
  ON "guardians" ("tenant_id", (lower(btrim("email"))))
  WHERE "email" IS NOT NULL AND btrim("email") <> '';
```
Razones para no crearlo todavía:
- Un padre y una madre pueden compartir el correo familiar. Eso es dato legítimo y el índice lo prohibiría.
- El puente no revisa correos repetidos entre tutores **nuevos** del mismo envío (solo contra tutores locales sin vínculo, `tutor_posible_duplicado`). Con el índice, dos tutores nuevos con el mismo correo harían fallar toda la sincronización.
- Cubre solo la columna `email`; el correo también puede estar en `correo_institucional_familiar`.

Mientras tanto, la protección de tutores queda a cargo del código (importación, creación de familias y sus bloqueos). Si el paso 0 muestra que no hay correos compartidos, se puede reconsiderar después de que el puente deduplique su propio envío.

### 3. Nombres: no se pueden hacer únicos
Dos alumnos o tutores con el mismo nombre pueden ser personas distintas. Por eso el nombre solo se usa en el código para **omitir y avisar** durante una importación, nunca como restricción de la base.

## Limpiar los duplicados que ya existan
No lo cubre esta propuesta y no debe hacerse a ciegas. Un alumno duplicado puede tener cargos, pagos, becas y vínculos con tutores: borrar uno pierde historia financiera. Para cada grupo del detalle hay que decidir cuál conservar y mover sus cargos, pagos y vínculos antes de retirar el otro. Con cualquier escritura en producción: respaldo previo y "Autorizo" de Karla.

## Orden de trabajo sugerido
1. Ejecutar el paso 0 y revisar los resultados (solo lectura).
2. Limpiar los grupos repetidos, si los hay (con respaldo y autorización).
3. Hacer que el puente omita CURP duplicadas con advertencia, con pruebas.
4. Probar el índice de alumnos en un PostgreSQL 18 desechable con datos ficticios, incluida la suite de pruebas con base de datos, porque varias pruebas insertan alumnos y podrían repetir CURP dentro de una misma escuela.
5. Crear `drizzle/migrations/0014_…sql` con el índice y actualizar el catálogo del esquema (`drizzle/schema-catalog.json` y el manifiesto físico). Seguir el procedimiento de `docs/MIGRACION-0013-CLOUD-SQL.md`: simulacro, respaldo manual, aplicar con `db:migrate:prod -- --apply --confirm=edupay` y verificar con `db:verify:prod`.

## Si algo sale mal
- El índice no modifica datos. Revertir es `DROP INDEX "students_tenant_curp_uidx";`.
- Si falla al crearse, la transacción de la migración no deja nada aplicado; la causa será un grupo repetido que el paso 0 no mostró o que apareció después.

## Qué no está verificado
- [NO VERIFICADO] El SQL de `duplicados-lectura.sql` no se ejecutó contra ninguna base (no había PostgreSQL disponible al prepararlo). Probarlo primero en una base desechable con datos ficticios.
- [NO VERIFICADO] Cuántos duplicados hay hoy en producción: no se consultó.
- [NO VERIFICADO] Que las pruebas con base de datos pasen con el índice creado.
- [NO VERIFICADO] Cómo se genera `drizzle/schema-catalog.json` para un índice de expresión; confirmarlo en el paso 5.
