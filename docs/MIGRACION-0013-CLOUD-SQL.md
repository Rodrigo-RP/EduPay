# Aplicar la migración 0013 en Cloud SQL (producción)

**Estado:** preparada el 03-dic-2026; **no aplicada**. Requiere la autorización explícita de Karla ("Autorizo…") antes del paso 4.

## Qué hace
`drizzle/migrations/0013_identidad_usuario_y_tutor.sql`:

```sql
ALTER TABLE "external_identities" DROP CONSTRAINT "external_identities_exactly_one_target";
ALTER TABLE "external_identities" ADD CONSTRAINT "external_identities_at_least_one_target"
  CHECK ((user_id IS NOT NULL) OR (guardian_id IS NOT NULL));
```

- Una identidad de Firebase puede apuntar a un usuario de personal, a un tutor, o a ambos (personal que el Dashboard también lista como padre). Antes la restricción exigía exactamente uno y el puente cancelaba toda la sincronización al intentar crear el tutor de esa persona.
- La restricción nueva es más permisiva que la anterior: toda fila actual (una sola columna con valor) la cumple, así que no puede fallar por datos existentes.
- No borra ni modifica datos. Los índices únicos por (proveedor, usuario) y (proveedor, tutor) siguen igual.
- El inicio de sesión por SSO no cambia: si la identidad tiene usuario, entra como usuario (`server/lib/sso/service.ts`). Ser también tutor no abre otra sesión; solo da el registro de tutor, la familia y el vínculo con sus hijos.

## Por qué va ANTES de desplegar la imagen nueva
La imagen nueva del puente completa la fila de identidad existente con `guardian_id` (UPDATE). Con la restricción vieja ese UPDATE falla. La imagen vigente no depende de la restricción nueva, así que **migrar primero es seguro**.

## Procedimiento
Igual que la 0012: a través del proxy de Cloud SQL, con `db:migrate:prod` (el `db:migrate` común rechaza producción).

1. **Estado de partida** (solo lectura): simulacro con `APP_ENV=production DATABASE_URL=… npm run db:migrate:prod`. Debe decir `historial: 13 de 14 migraciones` y `Pendientes (1): 0013_identidad_usuario_y_tutor`. Si dice otra cosa, **detenerse**.
2. **Respaldo manual**:
   `gcloud sql backups create --instance=edupay-pg --project=edupay-514413 --description="antes de migracion 0013"`
   y confirmar `SUCCESSFUL` con `gcloud sql backups list --instance=edupay-pg --project=edupay-514413`.
3. No correr el Job `edupay-sync-puente` durante la migración.
4. **Aplicar** (con la autorización de Karla): `npm run db:migrate:prod -- --apply --confirm=edupay`. Va en una transacción. Debe terminar con `Migraciones aplicadas correctamente (14 en el historial)`.
5. **Verificar** (solo lectura): `npm run db:verify:prod` debe reportar la estructura idéntica a `drizzle/schema-catalog.json`.
6. **Comprobar a mano** (solo lectura):
   `SELECT conname FROM pg_constraint WHERE conrelid = 'external_identities'::regclass AND contype = 'c';` debe devolver solo `external_identities_at_least_one_target`.
7. **Desplegar** la imagen nueva y **actualizar el Job** `edupay-sync-puente` con esa imagen. Después, simulacro del puente: `warnings.tutorEsUsuarioDelSistema` debe contar a esas personas y `guardiansToCreate` incluirlas.

## Si algo sale mal
- Falla el paso 4: no queda nada aplicado (una transacción). No reintentar a ciegas.
- Revertir (solo si hace falta y antes de que existan filas con usuario y tutor a la vez): quitar `external_identities_at_least_one_target` y volver a crear `external_identities_exactly_one_target`. Si ya hay filas con ambos destinos, la restricción vieja no se podrá crear; la salida limpia es restaurar el respaldo del paso 2.

## Pruebas
- `server/tests/firebase-bridge-dual-identity.test.ts` (DI-01 a DI-04), con PostgreSQL real, y TU-01/TU-02 en `server/safety-tests/firebase-bridge-sync.test.ts`.
- [NO VERIFICADO] Que producción esté en 13 migraciones: el 0012 se aplicó el 30-nov-2026, pero no consulté producción hoy.
