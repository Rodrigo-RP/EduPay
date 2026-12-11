# Comandos de Cloud Shell: `--apply` manual del pendiente del puente

Contexto: según los registros del Job, ya hubo aplicaciones manuales el 17-nov (carga inicial), el 23-nov y el 3-dic-2026.
Este documento sirve para el siguiente aplicado, que hoy sería chico.

Estado: **preparados, no ejecutados**. Es el requisito 1 de la Fase 0 de
[SINCRONIZACION-DASHBOARD-COMANDOS.md](SINCRONIZACION-DASHBOARD-COMANDOS.md). Va después del simulacro de
[SINCRONIZACION-JOB-COMANDOS.md](SINCRONIZACION-JOB-COMANDOS.md).

## Qué hace un `--apply` (para decidir con los ojos abiertos)

Corre `server/scripts/sync-firebase-bridge.ts` con `--apply --confirm-tenant=<id>`. Una sola transacción; nunca borra.
Puede, según el reporte del simulacro:

- Crear alumnos, tutores, familias y vínculos nuevos, y los candidatos de personal sin acceso (`staffToCreate`).
- **Actualizar tutores ya enlazados con los datos del Dashboard** (nombre, CURP, correo, teléfonos): ahí el Dashboard
  manda y pisa lo que EduPay tenga (`guardiansToUpdate`).
- Actualizar alumnos existentes (`studentsToUpdate`) y llenar CURP, fecha de nacimiento o correo vacíos
  (`studentsPersonalDataToFill`).
- Pasar alumnos a baja (`studentsBaja`) y **desactivar usuarios de EduPay** cuya baja o cuenta deshabilitada declara el
  Dashboard (`usersToDeactivate`).
- Avisar por el canal en tiempo real a los navegadores abiertos de esa escuela.

**No hay un comando de deshacer.** Una vez confirmada la transacción, volver atrás significa restaurar un respaldo, lo
que descarta todo lo escrito en EduPay después de él. Por eso el respaldo previo y la revisión del simulacro no son
opcionales.

## Reglas de uso

- Los bloques **SOLO LECTURA** se pueden correr sin riesgo.
- Los bloques **ESCRIBE EN PRODUCCIÓN** (respaldo y apply) requieren cada uno el "Autorizo..." explícito de Karla, dado
  después de ver el reporte del simulacro.
- **Nunca** se usa `--allow-mass-changes` con este documento. Si el reporte dice que se superan los límites de
  seguridad, la corrida se aborta sin escribir y se decide aparte, con revisión de los casos.
- Los comandos se escribieron sin ejecutarlos. Los [NO VERIFICADO] dependen de la versión de `gcloud` o del cliente.
- Ninguna contraseña va en el chat ni en el repo: la clave de `edupay_app` se teclea con `read -rsp` en Cloud Shell.
- Pegar cada bloque completo y pegar la salida en el chat antes del siguiente. No pegar valores personales; los
  reportes solo traen conteos.

## 0. Condiciones para empezar (comprobar, no son comandos)

1. El simulacro del Job con la imagen de la fase 6 se corrió y Karla revisó el reporte. En particular:
   `guards.ok` es `true`, `usersToDeactivate` y `studentsBaja` son explicables, y `guardiansToUpdate` y
   `warnings.telefonoTutorDistinto` se entienden (el apply pisa esos datos).
2. El Job `edupay-sync-puente` ya tiene la imagen de la fase 6.
3. Nadie está operando cargos ni pagos en EduPay durante la corrida (ventana tranquila). Es una sola transacción corta,
   pero conviene no mezclarla con cobros.
4. El endpoint de aviso por evento **sigue apagado** (`EDUPAY_NOTIFY_ENABLED` sin definir), de modo que no puede haber
   una segunda sincronización a la vez.

## 1. Variables y comprobaciones (SOLO LECTURA)

```bash
gcloud config set project edupay-514413
export PROJECT_ID=edupay-514413
export REGION=us-central1
export PUENTE_JOB=edupay-sync-puente
export INSTANCE=edupay-pg
export TENANT=1

gcloud run jobs describe $PUENTE_JOB --region $REGION --format='value(spec.template.spec.template.spec.containers[0].image)'
gcloud run jobs describe $PUENTE_JOB --region $REGION --format='value(spec.template.spec.template.spec.containers[0].command)'
gcloud run jobs describe $PUENTE_JOB --region $REGION --format='value(spec.template.spec.template.spec.containers[0].args)'
gcloud sql instances describe $INSTANCE --format='value(state,databaseVersion)'
```

[NO VERIFICADO] Las rutas de formato del Job. Alternativa: `gcloud run jobs describe $PUENTE_JOB --region $REGION | grep -nE "image:|command:|args:|- "`.

Qué revisar: la imagen es la de la fase 6, la instancia está `RUNNABLE` con `POSTGRES_18`, y los argumentos actuales son
los del simulacro, algo como `--tenant=1` (solos, o precedidos por la ruta del script si el comando es solo `node`).
Pegar la salida: de ella depende el bloque 4. Si los argumentos salen vacíos, **detenerse**: el script está dentro de
`command` y el bloque 4 hay que ajustarlo.

## 2. Respaldo bajo demanda (ESCRIBE EN PRODUCCIÓN: crea un respaldo, no cambia datos)

```bash
gcloud sql backups create --instance=$INSTANCE --description="Antes del primer apply del puente (dic-2026)"
gcloud sql backups list --instance=$INSTANCE --limit=3
```

Esperado: el respaldo nuevo con estado `SUCCESSFUL`. **Anotar su ID**: es la única vía de regreso. No avanzar si no
dice `SUCCESSFUL`.

## 3. Conteos previos por el proxy de Cloud SQL (SOLO LECTURA)

Ventana de Cloud Shell A (se deja abierta):

```bash
./cloud-sql-proxy --gcloud-auth edupay-514413:us-central1:edupay-pg --port 5432
```

Ventana B:

```bash
read -rsp "Clave de edupay_app: " PGPASSWORD; echo; export PGPASSWORD
cat > "$HOME/conteos.sql" <<'SQL'
SELECT 'students por estado' AS dato, status AS clave, count(*) AS n FROM students WHERE tenant_id = 1 GROUP BY status
UNION ALL SELECT 'guardians', '', count(*) FROM guardians WHERE tenant_id = 1
UNION ALL SELECT 'families', '', count(*) FROM families WHERE tenant_id = 1
UNION ALL SELECT 'firebase_students', '', count(*) FROM firebase_students WHERE tenant_id = 1
UNION ALL SELECT 'external_identities', '', count(*) FROM external_identities WHERE tenant_id = 1
UNION ALL SELECT 'firebase_staff_candidates', estado, count(*) FROM firebase_staff_candidates WHERE tenant_id = 1 GROUP BY estado
UNION ALL SELECT 'users activos', is_active::text, count(*) FROM users WHERE tenant_id = 1 GROUP BY is_active
ORDER BY 1, 2;
SQL
psql "host=127.0.0.1 port=5432 dbname=edupay user=edupay_app" -f "$HOME/conteos.sql" | tee "$HOME/conteos-antes.txt"
```

Son solo conteos. Pegar la salida. [NO VERIFICADO] Los nombres de columna (`students.status`,
`firebase_staff_candidates.estado`, `users.is_active`) salen del código de `firebase-bridge-sync.ts`; si algún
`SELECT` falla por una columna, quitar esa línea y seguir.

## 4. Ejecutar el apply (ESCRIBE EN PRODUCCIÓN)

Solo con el "Autorizo..." de Karla y los bloques 1 a 3 correctos. Se ejecuta el Job **sobreescribiendo los argumentos
solo en esa ejecución**: la definición del Job sigue siendo de simulacro, de modo que una ejecución normal posterior
nunca escribe.

```bash
ARGS_ACTUALES=$(gcloud run jobs describe $PUENTE_JOB --region $REGION --format='value(spec.template.spec.template.spec.containers[0].args)')
export APPLY_ARGS="$(echo "$ARGS_ACTUALES" | tr ';' ','),--apply,--confirm-tenant=${TENANT}"
echo "ARGS actuales : $ARGS_ACTUALES"
echo "ARGS del apply: $APPLY_ARGS"
case "$APPLY_ARGS" in *--allow-mass-changes*) echo "DETENER: trae --allow-mass-changes";; *--tenant=${TENANT},--apply,--confirm-tenant=${TENANT}) echo "OK: argumentos correctos";; *) echo "DETENER: los argumentos no tienen la forma esperada";; esac
```

Solo si dice `OK: argumentos correctos`:

```bash
gcloud run jobs execute $PUENTE_JOB --region $REGION --args="$APPLY_ARGS" --wait
```

[NO VERIFICADO] El separador `;` de la lista en `value(...)` y que `--args` reemplace los argumentos del contenedor
solo en esa ejecución (no modifica el Job). Si el comando devuelve un error de argumentos, no reintentar: avisar.
Si no devuelve el control tras unos minutos, no repetirlo: ver el estado con el bloque 5.

Resultados posibles:

- Termina bien con `"modo": "aplicado"`: pasar al bloque 5.
- `[sync:abortado]` (código 1): se superaron los límites de seguridad y **no se escribió nada**. No reintentar ni usar
  `--allow-mass-changes`; revisar el reporte y decidir aparte.
- `[sync:omitida]`: había otra corrida en curso; no se escribió nada. Esperar y avisar.
- Error del puente (`[puente:...]`) o de conexión: no se escribió nada; avisar con el mensaje.

## 5. Leer el resultado (SOLO LECTURA)

```bash
gcloud run jobs executions list --job $PUENTE_JOB --region $REGION --limit 3
export EXEC=$(gcloud run jobs executions list --job $PUENTE_JOB --region $REGION --limit 1 --format='value(name)')
echo "EXEC=$EXEC"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$PUENTE_JOB\"" \
  --project=$PROJECT_ID --order=asc --freshness=30m --format="value(textPayload)" | tee "$HOME/apply-puente.txt"
```

Qué revisar: `"modo": "aplicado"`, y que los conteos del reporte coincidan con los del simulacro revisado
(`studentsToCreate`, `guardiansToCreate`, `guardiansToUpdate`, `staffToCreate`, `usersToDeactivate`...). El reporte solo
trae conteos; antes de pegarlo, confirmar que no aparezca ningún dato personal.

## 6. Conteos posteriores y auditoría (SOLO LECTURA)

En la ventana B (el proxy sigue abierto):

```bash
psql "host=127.0.0.1 port=5432 dbname=edupay user=edupay_app" -f "$HOME/conteos.sql" | tee "$HOME/conteos-despues.txt"
diff "$HOME/conteos-antes.txt" "$HOME/conteos-despues.txt"
psql "host=127.0.0.1 port=5432 dbname=edupay user=edupay_app" -c "SELECT created_at, metadata FROM audit_log WHERE action = 'firebase_bridge.sync' ORDER BY created_at DESC LIMIT 1;"
psql "host=127.0.0.1 port=5432 dbname=edupay user=edupay_app" -c "SELECT count(*) AS desactivados_por_dashboard FROM audit_log WHERE action = 'user.deactivated_by_dashboard' AND created_at > now() - interval '1 hour';"
```

Qué revisar: la diferencia de conteos corresponde al reporte (por ejemplo, alumnos y tutores nuevos = `studentsToCreate`
y `guardiansToCreate`; candidatos de personal nuevos = `staffToCreate`), la fila de auditoría `firebase_bridge.sync`
existe con la hora de la corrida, y los desactivados coinciden con `usersToDeactivate`.

## 7. Prueba de idempotencia (ESCRIBE EN PRODUCCIÓN: solo ejecuta el Job en simulacro)

Una ejecución normal del Job, sin sobreescribir argumentos (simulacro), debe mostrar que ya no queda nada por hacer:

```bash
gcloud run jobs execute $PUENTE_JOB --region $REGION --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$PUENTE_JOB\"" \
  --project=$PROJECT_ID --order=asc --freshness=15m --format="value(textPayload)"
```

Esperado: `"modo": "dry-run (no se escribió nada)"` y `studentsToCreate`, `guardiansToCreate`, `linksToCreate`,
`familiesToCreate`, `staffToCreate`, `studentsToUpdate`, `guardiansToUpdate` y `usersToDeactivate` en 0 (o, si el
Dashboard cambió entre las dos corridas, solo esas diferencias explicables). Si siguen apareciendo pendientes iguales,
algo no se aplicó o no es idempotente: avisar antes de seguir.

## 8. Si algo salió mal

- **No escribió nada** (abortado, omitida, error de puente o de conexión): no hay nada que deshacer; corregir la causa.
- **Escribió algo inesperado**: no correr más sincronizaciones. No hay comando de deshacer. La salida de emergencia es
  restaurar el respaldo del bloque 2, que descarta todo lo escrito después de él; es una decisión de Karla, con su
  autorización explícita y fuera de este documento. Antes de eso, evaluar una corrección hacia adelante.
- **Efecto visible en la operación** (un tutor con datos cambiados, un usuario desactivado por error): el Dashboard es
  la fuente de verdad; la corrección normalmente se hace en el Dashboard y se vuelve a sincronizar.

## 9. Al terminar

Cerrar el proxy de la ventana A (Ctrl+C) y borrar la variable de la contraseña: `unset PGPASSWORD`. Borrar los
archivos de `$HOME` con los conteos si ya no se necesitan: `rm "$HOME"/conteos*.txt "$HOME"/conteos.sql "$HOME"/apply-puente.txt`.
Registrar en la memoria del proyecto la fecha del primer apply y el ID del respaldo.
