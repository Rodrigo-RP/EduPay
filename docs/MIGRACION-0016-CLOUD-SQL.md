# Aplicar la migración 0016 (índice único de una factura por pago) en Cloud SQL / Cloud Run (producción)

**Estado:** preparada y probada solo en bases PostgreSQL 18 desechables. **No está aplicada en producción.** La aplica Karla; cada paso en producción exige su autorización explícita y un respaldo confirmado. Los valores entre `<...>` son marcadores: este repositorio es público, no se escriben aquí ids de proyecto, URLs ni cuentas.

## Por qué
`POST /api/fiscal/timbrar-lote` guardaba la factura con `INSERT ... ON CONFLICT (payment_id)`, pero `invoices` no tenía índice único sobre `payment_id` (solo la llave primaria). PostgreSQL rechazaba ese INSERT después de que el proveedor ya había timbrado el CFDI (hallazgo FIS-01 de `docs/REVISION-PANTALLAS-BITACORA.md`, reproducido en PG18 desechable). El código nuevo (`server/lib/invoicing/stamp-batch.ts`) ya no usa `ON CONFLICT` y se protege con un candado por pago y una revisión de factura previa; **no depende de esta migración para funcionar**. El índice es la última defensa de la base contra dos CFDI del mismo pago.

## Qué hace
`drizzle/migrations/0016_invoices_payment_id_unico.sql`:

1. Guarda: si algún `payment_id` tiene más de una fila en `invoices`, aborta con `Migración 0016 abortada: N pagos tienen más de una factura...` y no cambia nada.
2. `CREATE UNIQUE INDEX "invoices_payment_id_unique" ON "invoices" USING btree ("payment_id")`. Las filas con `payment_id` nulo no cuentan (PostgreSQL admite varios NULL en un índice único).

No cambia columnas ni datos. La tabla `invoices` es pequeña (hoy ningún campus tiene PAC activo, así que se espera vacía); el bloqueo de escritura dura milisegundos.

## Cambios en el repositorio que acompañan (pendientes de commit)
- `drizzle/migrations/0016_invoices_payment_id_unico.sql`, `meta/_journal.json`, `meta/0016_snapshot.json`.
- `drizzle/physical/schema.ts` y `shared/schema.ts`: el índice único en `invoices`.
- `drizzle/schema-catalog.json`: la entrada del índice. Sin esto `db:verify:prod` reporta diferencia.
- `.github/workflows/ci.yml`: contador de migraciones 16 a 17.
- Pruebas: `server/tests/fiscal-timbrado-lote.test.ts` (FTL-12 verifica el error 23505 de la base).

## Orden
Se puede aplicar antes o después de desplegar el código nuevo; son independientes. Con la imagen anterior en producción, el timbrado sigue fallando por `ON CONFLICT` hasta que se despliegue la imagen nueva, pero hoy ningún campus puede timbrar (el PAC no está activo y el registro del CSD con la llave de pruebas responde 422).

## Procedimiento
Mismo mecanismo que 0012 a 0015: proxy de Cloud SQL y `db:migrate:prod` (el `db:migrate` común rechaza producción).

0. **Antes de empezar**: CI en verde sobre el commit a desplegar (valida historial de 17 migraciones y esquema exacto contra el catálogo). La 0015 debe estar aplicada primero (el historial es lineal).
1. **Estado de partida** (solo lectura): `APP_ENV=production DATABASE_URL=<cadena por proxy> npm run db:migrate:prod`. Debe decir `historial: 16 de 17 migraciones` y `Pendientes (1): 0016_invoices_payment_id_unico`. Si dice otra cosa, **detenerse**.
2. **Conteo previo** (solo lectura, solo conteos, sin datos de personas): la consulta de duplicados (abajo). Debe devolver cero filas. Si devuelve alguna, no aplicar: decidir con el contador cuál factura se conserva por cada pago.
3. **Respaldo manual**: `gcloud sql backups create --instance=<instancia> --project=<proyecto> --description="antes de migracion 0016"` y confirmar `SUCCESSFUL` con `gcloud sql backups list`.
4. **Aplicar** (con autorización): `npm run db:migrate:prod -- --apply --confirm=<nombre de la base que imprime el simulacro del paso 1>`. Debe terminar con `Migraciones aplicadas correctamente (17 en el historial)`.
5. **Verificar** (solo lectura): `npm run db:verify:prod` debe reportar estructura idéntica a `drizzle/schema-catalog.json`.
6. **Comprobar a mano** (solo lectura): la consulta del índice (abajo) debe devolver una fila.

## Consultas (solo lectura)

Duplicados (paso 2):

```sql
SELECT payment_id, count(*) AS facturas
  FROM invoices
 WHERE payment_id IS NOT NULL
 GROUP BY payment_id
HAVING count(*) > 1
 ORDER BY 2 DESC;
```

Índice (paso 6):

```sql
SELECT indexname, indexdef FROM pg_indexes
 WHERE schemaname = 'public' AND tablename = 'invoices' AND indexname = 'invoices_payment_id_unique';
```

## Si algo sale mal
- Falla el paso 4 por la guarda: una transacción, no queda nada aplicado. Correr la consulta de duplicados y decidir cuál factura se conserva (las demás se cancelan ante el SAT o se archivan; no borrar sin acuerdo con el contador).
- Salida limpia: `DROP INDEX "invoices_payment_id_unique";` (no pierde datos) y revertir el catálogo, o restaurar el respaldo del paso 3. El código nuevo sigue funcionando sin el índice.

## Pruebas y lo que NO se verificó
- Verificado en PostgreSQL 18 desechable: migración desde base vacía (historial de 17), `verify-schema-exact --pg18-not-null` con cero diferencias, `drizzle-kit check` y `generate` sin cambios pendientes, `check:migration-policy`; la guarda aborta con duplicados y deja pasar varios `payment_id` nulos; la base rechaza una segunda factura del mismo pago (FTL-12).
- [NO VERIFICADO] `scripts/verify-drizzle-generation.ts` en esta máquina: falla por permisos de enlaces simbólicos de Windows (EPERM); lo corre el CI.
- [NO VERIFICADO] PostgreSQL 16 (matriz de CI).
- [NO VERIFICADO] Que producción esté en 16 migraciones y sin duplicados al momento de aplicar: lo confirman los pasos 1 y 2.
