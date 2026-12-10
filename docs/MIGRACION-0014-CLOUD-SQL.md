# Aplicar la migración 0014 y desplegar la fase 6 en Cloud SQL / Cloud Run (producción)

**Estado:** **aplicada y verificada el 09-dic-2026** (historial 15 de 15; `db:verify:prod` reporta estructura idéntica al catálogo). Respaldo previo: 1796851219938. Los pasos de abajo se conservan como referencia del procedimiento; cada paso en producción exigió la autorización explícita de Karla ("Autorizo…") y un respaldo confirmado.

## Qué hace
`drizzle/migrations/0014_celular_dashboard_tutor.sql`:

```sql
ALTER TABLE "guardians" ADD COLUMN "celular_dashboard" varchar(20);
```

- Columna nullable, sin default: no reescribe la tabla ni toca datos existentes. No puede fallar por datos.
- Guarda el celular que manda el Dashboard cuando difiere del de EduPay; el personal elige cuál conservar en Familias (`POST /api/admin/families/guardians/:guardianId/celular-dashboard`).
- Política: el Dashboard manda en nombre, apellidos, CURP, correo y tipo; en teléfonos solo llena vacíos. El teléfono de casa solo se cuenta (`warnings.telefonoTutorDistinto`).

## Por qué la migración va ANTES de la imagen nueva
La imagen nueva del puente (`firebase-bridge-sync.ts`) y la lectura de tutores (`misc.ts`) seleccionan `g.celular_dashboard`. Sin la columna, fallan. La imagen vigente no la usa, así que **migrar primero es seguro** y revertible por rollback de revisión.

## Cambios en repositorio que acompañan (ya en el árbol de trabajo, pendientes de tu commit)
- `drizzle/schema-catalog.json`: columna `guardians.celular_dashboard` (posición 34, `character varying(20)`, nullable). Sin esto `db:verify:prod` reporta diferencia.
- `.github/workflows/ci.yml`: contador de migraciones 14 a 15.

## Procedimiento
Mismo mecanismo que 0012/0013: proxy de Cloud SQL y `db:migrate:prod` (el `db:migrate` común rechaza producción).

0. **Antes de empezar**: CI en verde sobre el commit a desplegar (incluye la prueba del contador y el esquema exacto contra el catálogo).
1. **Estado de partida** (solo lectura): `APP_ENV=production DATABASE_URL=… npm run db:migrate:prod`. Debe decir `historial: 14 de 15 migraciones` y `Pendientes (1): 0014_celular_dashboard_tutor`. Si dice otra cosa (por ejemplo que falta la 0013), **detenerse**.
2. **Respaldo manual**:
   `gcloud sql backups create --instance=edupay-pg --project=edupay-514413 --description="antes de migracion 0014"`
   y confirmar `SUCCESSFUL` con `gcloud sql backups list --instance=edupay-pg --project=edupay-514413`.
3. No correr el Job `edupay-sync-puente` durante la migración.
4. **Aplicar** (con autorización): `npm run db:migrate:prod -- --apply --confirm=edupay`. Debe terminar con `Migraciones aplicadas correctamente (15 en el historial)`.
5. **Verificar** (solo lectura): `npm run db:verify:prod` debe reportar estructura idéntica a `drizzle/schema-catalog.json`.
6. **Comprobar a mano** (solo lectura):
   `SELECT data_type, character_maximum_length, is_nullable FROM information_schema.columns WHERE table_name='guardians' AND column_name='celular_dashboard';` debe devolver `character varying`, 20, `YES`.
7. **Construir la imagen** con Cloud Build (según `docs/DESPLIEGUE-CLOUD-RUN.md`), con autorización.
8. **Desplegar revisión sin tráfico** (`--no-traffic` con etiqueta), probar con la URL etiquetada: inicio de sesión SSO, Cargos (lista y total), Caja (selector con buscador, cobro de prueba en un entorno que no sea real), Familias (aviso de celular distinto). Solo entonces pasar 100% del tráfico, con autorización. Rollback: la revisión `edupay-fases15` (y como último recurso `edupay-00017-paw`).
9. **Actualizar el Job** `edupay-sync-puente` con la imagen nueva (con autorización). Ejecutar primero el **simulacro** del puente (sin escritura) y revisar `warnings.telefonoTutorDistinto`, `guardiansToUpdate` y `guardiansToCreate` antes de cualquier ejecución real.

## Qué cambia de comportamiento al desplegar (fases 5 y 6)
- Cargos: una sola lectura `GET /api/admin/charges` (con límite y `X-Total-Count`); se retiran `GET /api/charges` y `GET /api/admin/cargos`.
- Caja: una sola función de cobro en efectivo (`lib/cash-payment.ts`); `pagar-manual` exige `PAYMENTS.PROCESS`.
- La pantalla de Pagos queda de solo lectura; Caja usa `GET /api/payments/manual-options` (solo alumnos con saldo abierto).
- Sigue vigente `POST /api/payments/manual` (decisión de Karla); su retiro, `/api/payment-rules` y `/api/migration/*` quedan para la fase 7.

## Si algo sale mal
- Falla el paso 4: una transacción, no queda nada aplicado. No reintentar a ciegas.
- Falla la revisión nueva: regresar el tráfico a `edupay-fases15`. La columna nueva es inocua para la imagen vieja.
- Revertir la migración (solo si hace falta): `ALTER TABLE guardians DROP COLUMN celular_dashboard;` pierde los celulares guardados ahí; la salida limpia ante cualquier duda es restaurar el respaldo del paso 2.

## Pruebas y lo que NO se verificó
- Verificado en local: `tsc` sin errores; suite de seguridad (`fase6-cargos`, `tutores-dashboard`) en verde salvo 3 archivos que fallan por el entorno de Windows (barrido-simulados, credit-refund-policy, financial-routes); `check:routes`; build del cliente.
- [NO VERIFICADO] Pruebas con PostgreSQL real (`charges-guard`, `tenant-http`, `charges-by-campus-concept-join`, `charges-create-update-role-guard`, `pagar-manual`, `payment-concurrency`, `cash-close-integrity`, `charge-balance-channels`, `audit-catch-sites`) y e2e 07, 23, 24, 27: no hay PostgreSQL en esta máquina; deben correr en CI o en una base de prueba antes de producción.
- [NO VERIFICADO] Que producción esté en 14 migraciones (0013 aplicada): no consulté producción; lo confirma el paso 1.
- [NO VERIFICADO] Revisión manual de las pantallas Cargos, Caja y Familias con datos reales.
