# Aplicar la migración 0015 (tenant_id NOT NULL) en Cloud SQL / Cloud Run (producción)

**Estado:** preparada y probada solo en bases PostgreSQL 18 desechables. **No está aplicada en producción.** La aplica Karla; cada paso en producción exige su autorización explícita y un respaldo confirmado. Los valores entre `<...>` son marcadores: este repositorio es público, no se escriben aquí ids de proyecto, URLs ni cuentas.

## Qué hace
`drizzle/migrations/0015_tenant_id_no_nulo.sql`, en una sola transacción:

1. Relleno defensivo de filas con `tenant_id` nulo, solo si las hubiera: `students` y `guardians` desde `campuses.tenant_id` por `campus_id`; `charges` y `scholarships` desde `students`; `payments` desde `charges`; `bank_transactions` desde `campuses`.
2. Guarda: si después del relleno queda alguna fila nula, la migración aborta con el mensaje `Migración 0015 abortada: quedan filas sin tenant_id que no se pudieron deducir (...)` y revierte todo.
3. `ALTER TABLE ... ALTER COLUMN "tenant_id" SET NOT NULL` en `students`, `guardians`, `charges`, `payments`, `bank_transactions` y `scholarships`.

Conteo previo en producción (23-dic-2026, corrido por Karla): 0 filas con `tenant_id` nulo en las seis tablas, así que el relleno no debe tocar nada. Aun así se repite el conteo justo antes de aplicar (paso 2).

## Cambios en el repositorio que acompañan (pendientes de commit)
- `shared/schema.ts` y `drizzle/physical/schema.ts`: `.notNull()` en `tenant_id` de las seis tablas.
- `drizzle/migrations/0015_tenant_id_no_nulo.sql`, `meta/_journal.json`, `meta/0015_snapshot.json`.
- `drizzle/schema-catalog.json`: `not_null: true` en esas seis columnas. Sin esto `db:verify:prod` reporta diferencia.
- `.github/workflows/ci.yml`: contador de migraciones 15 a 16.
- `server/seed-demo.ts`: los dos alumnos del seed ahora llevan `tenant_id` (antes el seed fallaba en silencio con la restricción).
- `server/routes/conciliacion.ts`: `POST /api/caja/transferencia-manual`, `POST /api/conciliacion/importar` y `POST /api/conciliacion/importar-pdf` responden 403 si la sesión no trae escuela (antes habrían dado 500 al violar la restricción).
- Pruebas: `server/tests/tenant-nulo-endurecimiento.test.ts` (reescrita: la base rechaza NULL con código 23502; se conservan los casos de otra escuela; 403 por sesión sin escuela) y alta de `tenant_id` en las inserciones de cinco pruebas que lo omitían.

## Orden: migración y código nuevo juntos, migración primero
- En el código actual del repositorio todas las rutas de la aplicación insertan con `tenant_id` (revisadas una por una). [NO VERIFICADO] que la imagen que hoy corre en producción sea idéntica en esos puntos: antes de aplicar, confirmar que la revisión vigente corresponde a un commit posterior a `7a9d2c7` (endurecimiento por escuela). Si lo es, **migrar primero es seguro** para ella y el rollback de revisión sigue disponible.
- La imagen nueva solo agrega las tres respuestas 403; no depende de la migración para funcionar, pero conviene desplegarla en la misma ventana.
- Mientras no se despliegue la imagen nueva, una sesión sin escuela en esas tres rutas daría 500 en lugar de 403 (no hay sesiones así en uso normal).

## Procedimiento
Mismo mecanismo que 0012 a 0014: proxy de Cloud SQL y `db:migrate:prod` (el `db:migrate` común rechaza producción).

0. **Antes de empezar**: CI en verde sobre el commit a desplegar (valida historial de 16 migraciones y esquema exacto contra el catálogo).
1. **Estado de partida** (solo lectura): `APP_ENV=production DATABASE_URL=<cadena por proxy> npm run db:migrate:prod`. Debe decir `historial: 15 de 16 migraciones` y `Pendientes (1): 0015_tenant_id_no_nulo`. Si dice otra cosa, **detenerse**.
2. **Conteo previo** (solo lectura, solo conteos, sin datos de personas): ejecutar la consulta de conteo de nulos (abajo). Debe dar 0 en las seis tablas. Si no da 0, no aplicar: correr la consulta de detalle y consultar antes de continuar.
3. **Respaldo manual**: `gcloud sql backups create --instance=<instancia> --project=<proyecto> --description="antes de migracion 0015"` y confirmar `SUCCESSFUL` con `gcloud sql backups list`.
4. No correr el Job `edupay-sync-puente` ni el Job de sincronización durante la migración: insertan alumnos y tutores, y `SET NOT NULL` toma un bloqueo breve sobre cada tabla.
5. **Aplicar** (con autorización): `npm run db:migrate:prod -- --apply --confirm=<nombre de la base que imprime el simulacro del paso 1>`. Debe terminar con `Migraciones aplicadas correctamente (16 en el historial)`. Con 671 alumnos, 600 tutores y 338 cargos, la validación de `SET NOT NULL` recorre cada tabla una vez y es cuestión de milisegundos.
6. **Verificar** (solo lectura): `npm run db:verify:prod` debe reportar estructura idéntica a `drizzle/schema-catalog.json`.
7. **Comprobar a mano** (solo lectura): la consulta de `information_schema` (abajo) debe devolver `NO` en las seis filas.
8. **Construir la imagen** con Cloud Build (según `docs/DESPLIEGUE-CLOUD-RUN.md`), con autorización.
9. **Desplegar revisión sin tráfico** (`--no-traffic` con etiqueta) y probar con la URL etiquetada: ingreso por SSO, Familias, Cargos, Caja (transferencia manual de prueba solo en un entorno que no sea real), importación bancaria. Solo entonces pasar el tráfico, con autorización. Rollback: la revisión anterior.
10. **Reanudar** los Jobs de sincronización y ejecutar primero el simulacro del puente (sin escritura).

## Consultas (solo lectura)

Conteo de nulos (paso 2):

```sql
SELECT 'students' AS tabla, count(*) FILTER (WHERE tenant_id IS NULL) AS sin_tenant, count(*) AS total FROM students
UNION ALL SELECT 'guardians',         count(*) FILTER (WHERE tenant_id IS NULL), count(*) FROM guardians
UNION ALL SELECT 'charges',           count(*) FILTER (WHERE tenant_id IS NULL), count(*) FROM charges
UNION ALL SELECT 'payments',          count(*) FILTER (WHERE tenant_id IS NULL), count(*) FROM payments
UNION ALL SELECT 'bank_transactions', count(*) FILTER (WHERE tenant_id IS NULL), count(*) FROM bank_transactions
UNION ALL SELECT 'scholarships',      count(*) FILTER (WHERE tenant_id IS NULL), count(*) FROM scholarships
ORDER BY 1;
```

Comprobación posterior (paso 7):

```sql
SELECT table_name, is_nullable
  FROM information_schema.columns
 WHERE table_schema = 'public' AND column_name = 'tenant_id'
   AND table_name IN ('students','guardians','charges','payments','bank_transactions','scholarships')
 ORDER BY 1;
```

## Si algo sale mal
- Falla el paso 5 (por ejemplo, la guarda detecta filas sin escuela): una transacción, no queda nada aplicado. No reintentar a ciegas; correr la consulta de detalle del conteo (por campus, sin nombres) y decidir qué escuela corresponde.
- Después de aplicar, un error `null value in column "tenant_id" ... violates not-null constraint` en los registros de la aplicación indica un punto de inserción sin escuela que esta revisión no cubrió: regresar el tráfico a la revisión anterior no lo resuelve (la restricción ya está), así que se revierte la restricción solo en la tabla afectada:
  `ALTER TABLE <tabla> ALTER COLUMN tenant_id DROP NOT NULL;` (no pierde datos) y se corrige el punto de inserción. Si se revierte, también hay que revertir el catálogo o `db:verify:prod` marcará diferencia.
- Salida limpia ante cualquier duda: restaurar el respaldo del paso 3.

## Pruebas y lo que NO se verificó
- Verificado en PostgreSQL 18 desechable: migración desde copia con filas nulas (relleno correcto), desde copia con un tutor sin escuela ni campus (aborta por la guarda y revierte todo), desde base vacía (historial de 16, idempotente, `db:validate-baseline`, `verify-schema-exact --pg18-not-null` con cero diferencias); `tsc` sin errores; `db:check`; `check:migration-policy`; suite unitaria completa; suite de seguridad completa (66 archivos); e2e 09, 24, 25, 27, 28 y 31.
- Verificado en rojo: las tres pruebas de sesión sin escuela fallan (500, 200 y 409) si se quitan las guardas de `conciliacion.ts`.
- [NO VERIFICADO] Que producción esté en 15 migraciones y con cero nulos al momento de aplicar: lo confirman los pasos 1 y 2.
- [NO VERIFICADO] Scripts de carga antiguos (`server/import-real-data.ts`, `server/import-students-jfr.ts`, `server/seed-demo-data.ts`, `server/seed-admissions-data.ts`, con `// @ts-nocheck`): insertan sin `tenant_id` y fallarían con la restricción. No se usan en producción ni en CI, salvo `POST /api/seed-admissions-data` (`server/routes/guardian.ts`), que llama a `server/seed-admissions-data.ts`: inserta alumnos con `campus_id: 24` fijo y sin escuela, y **no valida rol ni permiso** (cualquier sesión autenticada puede invocarlo). Con la restricción dejará de insertar (responderá 500), lo cual es inocuo, pero conviene retirar el endpoint; no lo toqué porque queda fuera de esta migración.
- [NO VERIFICADO] Revisión manual de pantallas con datos reales.
