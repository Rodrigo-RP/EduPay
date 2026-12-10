# Comandos de Cloud Shell: actualizar el Job `edupay-sync-puente` y correr su simulacro

Estado: **preparados, no ejecutados**. Es el requisito 2 de la Fase 0 de
[SINCRONIZACION-DASHBOARD-COMANDOS.md](SINCRONIZACION-DASHBOARD-COMANDOS.md).

Reglas de uso:

- Los bloques **SOLO LECTURA** se pueden correr sin riesgo.
- El bloque **ESCRIBE EN PRODUCCIÓN** (cambiar la imagen del Job) y el bloque de **ejecución del simulacro** requieren
  cada uno el "Autorizo..." explícito de Karla.
- Nada de este documento aplica cambios a la base de datos: el simulacro corre en una transacción de solo lectura
  (`BEGIN READ ONLY`) y no escribe. **No se corre `--apply` desde aquí.** Ese paso se prepara aparte, con respaldo,
  después de revisar el resultado del simulacro.
- Los comandos se escribieron sin ejecutarlos. Los marcados [NO VERIFICADO] dependen de la versión de `gcloud`: si
  rechaza una bandera, ver `--help` y ajustar.
- Pegar cada bloque completo y pegar la salida en el chat antes de pasar al siguiente. Si se reabre Cloud Shell,
  repetir el bloque 1.

Ya cumplido: producción está en 15 de 15 migraciones (0014 aplicada el 09-dic-2026), que es lo que la imagen de la
fase 6 necesita para leer `guardians.celular_dashboard`.

## 1. Variables y estado actual (SOLO LECTURA)

```bash
gcloud config set project edupay-514413
export PROJECT_ID=edupay-514413
export REGION=us-central1
export PUENTE_JOB=edupay-sync-puente

# Imagen que hoy sirve el servicio en la revisión de la fase 6 (la que se quiere en el Job).
export NEW_IMAGE=$(gcloud run revisions describe edupay-fase6-b0546b --region $REGION --format='value(spec.containers[0].image)')
# Imagen que hoy tiene el Job (para poder volver atrás).
export PREV_IMAGE=$(gcloud run jobs describe $PUENTE_JOB --region $REGION --format='value(spec.template.spec.template.spec.containers[0].image)')

echo "NEW_IMAGE  = $NEW_IMAGE"
echo "PREV_IMAGE = $PREV_IMAGE"
```

[NO VERIFICADO] La ruta del formato del Job (`spec.template.spec.template.spec.containers[0].image`). Si `PREV_IMAGE`
sale vacío, usar:

```bash
gcloud run jobs describe $PUENTE_JOB --region $REGION | grep -n "image:"
```

Qué revisar: que `NEW_IMAGE` no esté vacía, que contenga `/edupay/app` y sea distinta de `PREV_IMAGE`. Si salen
iguales, el Job ya tiene la imagen de la fase 6 y se salta al bloque 4. **Anotar `PREV_IMAGE`** en el chat: es la
reversa.

## 2. Comprobar que el Job es solo simulacro (SOLO LECTURA)

```bash
gcloud run jobs describe $PUENTE_JOB --region $REGION | grep -nE "image:|command:|args:|^ *- |dist/|--tenant|--apply|--confirm|secret|cloudsql|name: " | head -40
gcloud run jobs describe $PUENTE_JOB --region $REGION | grep -q -- "--apply" && echo "DETENER: el Job tiene --apply" || echo "OK: el Job no tiene --apply"
```

Esperado: `OK: el Job no tiene --apply`, con `--tenant=1` y el script `dist/scripts/sync-firebase-bridge.js`. Si dice
`DETENER`, no continuar y avisar.

La salida de este bloque muestra nombres de variables y referencias a secretos, no sus valores. Revisar antes de pegar
que no haya ninguna URL ni clave en claro; si la hay, no pegarla y avisar (debe rotarse).

## 3. Cambiar la imagen del Job (ESCRIBE EN PRODUCCIÓN)

Solo cambia la imagen: conserva variables, secretos, conexión a Cloud SQL y argumentos.

```bash
gcloud run jobs update $PUENTE_JOB --region $REGION --image "$NEW_IMAGE"
```

Verificación (SOLO LECTURA):

```bash
gcloud run jobs describe $PUENTE_JOB --region $REGION --format='value(spec.template.spec.template.spec.containers[0].image)'
gcloud run jobs describe $PUENTE_JOB --region $REGION | grep -q -- "--apply" && echo "DETENER: el Job tiene --apply" || echo "OK: el Job no tiene --apply"
```

Esperado: la imagen igual a `NEW_IMAGE` y `OK: el Job no tiene --apply`.

Reversa:

```bash
gcloud run jobs update $PUENTE_JOB --region $REGION --image "$PREV_IMAGE"
```

## 4. Correr el simulacro (ESCRIBE EN PRODUCCIÓN: ejecuta un Job; no escribe datos de EduPay)

Ejecuta el Job tal como está definido (sin `--apply`) y espera a que termine:

```bash
gcloud run jobs execute $PUENTE_JOB --region $REGION --wait
```

Si el comando no devuelve el control tras unos minutos, no repetirlo: ver el estado con el bloque 5.

## 5. Leer el resultado (SOLO LECTURA)

```bash
gcloud run jobs executions list --job $PUENTE_JOB --region $REGION --limit 3
export EXEC=$(gcloud run jobs executions list --job $PUENTE_JOB --region $REGION --limit 1 --format='value(name)')
echo "EXEC=$EXEC"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$PUENTE_JOB\" AND labels.\"run.googleapis.com/execution_name\"=\"$EXEC\"" \
  --project=$PROJECT_ID --order=asc --freshness=30m --format="value(textPayload)" > "$HOME/simulacro-puente.txt"
wc -l "$HOME/simulacro-puente.txt"
cat "$HOME/simulacro-puente.txt"
```

[NO VERIFICADO] El nombre de la etiqueta de la ejecución en los registros. Si `wc -l` da 0, quitar el último filtro y
dejar solo `resource.labels.job_name`:

```bash
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$PUENTE_JOB\"" \
  --project=$PROJECT_ID --order=asc --freshness=30m --format="value(textPayload)"
```

La salida es el reporte del simulacro: solo conteos y avisos, sin datos de personas. Antes de pegarla en el chat,
revisarla; si aparece algún valor personal (nombre, correo, teléfono, CURP), no pegarla y avisar.

## 6. Qué revisar en el reporte

Referencia del simulacro del 20-nov-2026 (los números cambian por datos del Dashboard, no por escrituras):
`staffToCreate 23`, `studentsToUpdate 2`, `guardiansToCreate 1`, `linksToCreate 1`, `nivel_sin_campus 1`,
`tutor_sin_correo 2`, `vinculo_sin_alumno_o_tutor 2`.

Revisar, en este orden:

1. Que el reporte diga `"modo": "dry-run (no se escribió nada)"` (si dijera `aplicado`, avisar de inmediato).
2. **`warnings.telefonoTutorDistinto`**: tutores cuyo teléfono en EduPay difiere del que manda el Dashboard.
3. **`guardiansToUpdate` y `guardiansToCreate`**: con la imagen de la fase 6 pueden cambiar por la lógica de
   `celular_dashboard`; que el cambio sea explicable.
4. **Límites de seguridad**: `studentsBaja` frente al máximo permitido (max(5, 10 %)) y `usersToDeactivate` frente al
   suyo (max(2, 20 %)). Si algún límite se supera, la corrida real se abortaría; entender por qué antes de continuar.
5. **`staffToCreate`** (candidatos de personal sin acceso), **`studentsToUpdate`**, **`skipped`** y los avisos.
6. Que no haya errores del puente (HTTP 401/403/5xx) ni de conexión.

## 7. Después del simulacro (no es parte de este documento)

El primer `--apply` manual del rezago (requisito 1 de la Fase 0) necesita un respaldo previo y el "Autorizo..." de
Karla; sus comandos están en [SINCRONIZACION-APPLY-COMANDOS.md](SINCRONIZACION-APPLY-COMANDOS.md) y solo se usan
después de revisar este reporte. La imagen de EduPay con el endpoint de aviso se
construye aparte (requisito 4 de la Fase 0): si se construye antes del `--apply`, conviene volver a actualizar el Job
a esa imagen para que el aplicado y el endpoint usen el mismo código.
