# Aplicar la migración 0012 en Cloud SQL (producción)

**Estado:** preparada el 30-nov-2026; **no aplicada**. Requiere la autorización explícita de Karla ("Autorizo…") antes del paso 4.

## Qué hace
`drizzle/migrations/0012_cargos_periodo_unico.sql`:

```sql
ALTER TABLE "charges" ADD COLUMN "periodo" varchar(40);
CREATE UNIQUE INDEX "charges_student_concept_periodo_unique" ON "charges" USING btree ("student_id","concept_id","periodo")
  WHERE ((periodo IS NOT NULL) AND ((estado)::text <> 'cancelado'::text));
```

- Agrega una columna **nullable** sin valor por defecto: no reescribe la tabla ni toca filas existentes.
- El índice único es **parcial** (`periodo IS NOT NULL`): todas las filas actuales tienen `periodo` NULL, así que no puede fallar por duplicados.
- No borra ni modifica datos. `CREATE UNIQUE INDEX` (sin `CONCURRENTLY`) bloquea escrituras en `charges` mientras se construye; con la tabla chica (aún sin datos de cobro en producción) son segundos.

## Por qué va ANTES de desplegar la imagen nueva
La imagen nueva lee y escribe `charges.periodo`. Si se despliega sin la columna, las consultas de cargos fallan. La imagen vigente (revisión 00013) no usa esa columna, así que **migrar primero es seguro** y desplegar después no deja ventana de error.

## Procedimiento
Todo desde una máquina autorizada, a través del proxy de Cloud SQL, como indica `docs/DESPLIEGUE-CLOUD-RUN.md`. No se corre `db:migrate` (rechaza producción): se usa `db:migrate:prod`.

1. **Confirmar el estado de partida** (solo lectura): `APP_ENV=production DATABASE_URL=… npm run db:migrate:prod` (simulacro). Debe decir `historial: 12 de 13 migraciones` y `Pendientes (1): 0012_cargos_periodo_unico`. Si dice otra cosa, **detenerse** y revisar.
2. **Respaldo manual** de la instancia antes de escribir (además del automático diario):
   `gcloud sql backups create --instance=edupay-pg --project=edupay-514413 --description="antes de migracion 0012"`
   y esperar a que el respaldo quede en estado correcto (`gcloud sql backups list --instance=edupay-pg --project=edupay-514413`).
3. **Revisar** que no haya trabajo en curso que escriba cargos (el Job `edupay-sync-puente` no los escribe; aun así, no correrlo durante la migración).
4. **Aplicar** (con la autorización de Karla): `npm run db:migrate:prod -- --apply --confirm=edupay`. Drizzle aplica en una transacción; si falla, no queda nada a medias. Debe terminar con `Migraciones aplicadas correctamente (13 en el historial)`.
5. **Verificar** (solo lectura): `npm run db:verify:prod`. Debe reportar la estructura idéntica a `drizzle/schema-catalog.json` (que ya incluye la columna y el índice).
6. **Comprobar a mano** (solo lectura), por ejemplo:
   `SELECT column_name FROM information_schema.columns WHERE table_name='charges' AND column_name='periodo';` (1 fila) y
   `SELECT indexname FROM pg_indexes WHERE tablename='charges' AND indexname='charges_student_concept_periodo_unique';` (1 fila).
7. **Desplegar** la imagen nueva (Cloud Build y luego la revisión de Cloud Run, conservando variables y secretos; ver `gcloud run services describe` antes) y **actualizar el Job** `edupay-sync-puente` con la misma imagen. Verificar arranque y rutas.

## Si algo sale mal
- Falla el paso 4: no queda nada aplicado (una sola transacción). Revisar el mensaje, no reintentar a ciegas.
- Se aplicó pero hay que deshacer (antes de desplegar la imagen nueva): `ALTER TABLE charges DROP COLUMN periodo;` elimina también el índice. Hay que sacar además la fila 13 de `drizzle.__drizzle_migrations` para que el historial cuadre (no hacerlo sin revisar con calma). La alternativa más limpia es restaurar el respaldo del paso 2.
- Después de desplegar la imagen nueva **no** quitar la columna: la aplicación la usa.

## Lo que lleva la imagen nueva (resumen de P1 a P10, a 30-nov-2026)
Saldo único con beca en todos los canales; efectivo idempotente y bloqueo de cobros tras el corte; emisión de cargos sin duplicados y por nivel (usa `periodo`); recargos con pagos parciales y convenios con cargos `reestructurado`; aprobaciones decididas una sola vez; guardas de permiso y alcance por campus; política de contraseña del personal; validaciones de captura; importaciones. Detalle en `docs/qa/plan-correcciones-2026-11.md`.

## Pendiente de confirmar (no lo pude verificar)
- El nombre de la instancia (`edupay-pg`) y del proyecto (`edupay-514413`) salen de la documentación del proyecto; confirmarlos antes de copiar los comandos.
- Que el simulacro del paso 1 muestre exactamente 12 de 13: el estado de producción documentado es "0000 a 0011" (20-nov-2026), pero no consulté producción.
