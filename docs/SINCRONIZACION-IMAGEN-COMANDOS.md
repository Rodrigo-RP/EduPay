# Comandos de Cloud Shell: imagen de EduPay con el endpoint de aviso

Estado: **ejecutados el 11-dic-2026** (build `e3522e38-c06c-477b-bc27-08fc4e33546d`, revisión `edupay-aviso-e3522e` al 100 %,
Job en la misma imagen). Se conservan como referencia para la próxima imagen. Es el requisito 3 de la Fase 0 de
[SINCRONIZACION-DASHBOARD-COMANDOS.md](SINCRONIZACION-DASHBOARD-COMANDOS.md). Sigue el mismo flujo que la fase 6:
Cloud Build, revisión sin tráfico, pruebas de humo, y solo después tráfico.

La **segunda imagen** (commit `379b4e3`: lista de uids ausentes y corrección de teléfonos) está preparada, sin
ejecutar, al final de este documento. Los bloques 1 a 9 describen la primera imagen y **no deben pegarse** para la segunda.

## Qué incluye la imagen nueva

Código del commit `839cb07` (incluye `c984a96` y el cambio de
`sync-status-banner.tsx` y `client/src/lib/sync-age.ts`): endpoint
`POST /api/internal/bridge/notify`, espera de candado de la sincronización, `GET /api/admin/sync-status`, aviso de
frescura en Cargos y bloqueo opcional de cargos. Todo apagado por defecto salvo dos cosas visibles:

1. **El aviso ámbar de Cargos aparecerá solo.** `GET /api/admin/sync-status` calcula la frescura desde la última fila
   `firebase_bridge.sync` de la auditoría. Hoy las sincronizaciones son manuales (la última, el 11-dic a las 14:45 UTC),
   así que 60 minutos después de cada una Cargos mostrará "datos desactualizados". Decisión de Karla (11-dic-2026): se
   deja el aviso real desde el primer día, sin umbral temporal (`SYNC_STALE_MINUTES` sin definir, 60 minutos). Es un
   aviso verdadero y desaparece solo cuando exista una sincronización reciente: tras un apply manual o, más adelante,
   con el aviso por evento y el Scheduler. Si en algún momento molesta, se puede subir el umbral con
   `--update-env-vars=SYNC_STALE_MINUTES=<minutos>`.
2. **Una consulta más a la auditoría** cada 60 s por navegador con Cargos abierto (la del aviso). Es una consulta
   agregada, de lectura.

El endpoint de aviso **sigue apagado** (responde 404) hasta que se definan `EDUPAY_NOTIFY_ENABLED` y compañía, en la
Fase D de [SINCRONIZACION-DASHBOARD-COMANDOS.md](SINCRONIZACION-DASHBOARD-COMANDOS.md). Esta imagen no trae migraciones:
el esquema de producción (15 de 15) no cambia.

## Reglas de uso

- Los bloques **SOLO LECTURA** se corren sin riesgo.
- Cada bloque **ESCRIBE EN PRODUCCIÓN** (construir la imagen, crear la revisión, mover el tráfico, actualizar el Job)
  requiere su propio "Autorizo..." de Karla.
- La clave publicable de Stripe (`pk_...`) se teclea al construir; **debe ser la misma** que usa la imagen actual, o
  los formularios de pago de Stripe dejarían de funcionar. Nunca teclear una clave secreta (`sk_...`).
- Los comandos de `gcloud` se escribieron sin ejecutarlos. Los marcados [NO VERIFICADO] pueden necesitar ajuste con
  `--help`.
- Pegar la salida de cada bloque antes de pasar al siguiente.

## 1. Variables y estado actual (SOLO LECTURA)

```bash
export PROJECT_ID=edupay-514413 REGION=us-central1 SERVICE=edupay
gcloud config set project $PROJECT_ID
gcloud run services describe $SERVICE --region $REGION --format='value(status.traffic[].revisionName,status.traffic[].percent,status.traffic[].tag)'
gcloud run services describe $SERVICE --region $REGION --format='value(spec.template.spec.containers[0].image)'
```

Esperado: `edupay-fase6-b0546b` al 100 % y la imagen de la fase 6. **Anota el nombre de la revisión que sirve el 100 %**:
es la reversa del bloque 5.

## 2. Código exacto a construir (SOLO LECTURA de Git)

En Cloud Shell, en una carpeta nueva (no reutilizar `edupay-build` ni `edupay-check`):

```bash
cd ~
git clone --branch puente-firebase https://github.com/Rodrigo-RP/EduPay.git edupay-build-aviso
cd edupay-build-aviso
git checkout 839cb07
git log -1 --oneline
git status --short | wc -l
git merge-base --is-ancestor c984a96 HEAD && echo "OK: incluye c984a96 (endpoint de aviso)" || echo "DETENER: no incluye el endpoint"
test -f server/routes/bridge-notify.ts && echo "OK: existe bridge-notify.ts" || echo "DETENER: falta bridge-notify.ts"
test -f client/src/lib/sync-age.ts && echo "OK: existe sync-age.ts (texto nuevo del aviso)" || echo "DETENER: falta sync-age.ts"
```

Esperado: `git log -1` dice `839cb07` (para una imagen futura, sustituir por el hash que se ve en `git log -1` local tras
hacer push), `git status` cuenta 0 líneas, y los tres `OK`. Si algo dice `DETENER`, no
construir. `gcloud builds submit` sube la carpeta tal cual está: por eso se usa un clon limpio y una confirmación
fija, no la carpeta de trabajo de siempre.

## 3. Construir la imagen (ESCRIBE EN PRODUCCIÓN: crea una imagen en Artifact Registry; no cambia el servicio)

Dentro de `~/edupay-build-aviso`:

```bash
read -rp "Clave publicable de Stripe (pk_..., la misma de siempre): " STRIPE_PK
gcloud builds submit --config cloudbuild.yaml --substitutions=_STRIPE_PK="$STRIPE_PK"
unset STRIPE_PK
```

`cloudbuild.yaml` rechaza el build si la clave no empieza con `pk_test_` o `pk_live_`. El build tarda varios minutos.
Al terminar, anotar el `BUILD_ID` (aparece como `ID` y como etiqueta de la imagen) y confirmar `STATUS: SUCCESS`:

```bash
gcloud builds list --limit=2 --format='table(id,status,createTime,images)'
```

## 4. Revisión nueva sin tráfico (ESCRIBE EN PRODUCCIÓN: crea una revisión; el tráfico no cambia)

Sustituir `<BUILD_ID>` por el ID del bloque 3 y `<SUFIJO>` por sus primeros 6 caracteres:

```bash
export BUILD_ID=<BUILD_ID>
gcloud run deploy $SERVICE --region $REGION --project $PROJECT_ID \
  --image=us-central1-docker.pkg.dev/edupay-514413/edupay/app:${BUILD_ID} \
  --no-traffic --tag=aviso --revision-suffix=aviso-<SUFIJO>
```

`gcloud run deploy` sobre un servicio existente conserva variables, secretos y la conexión a Cloud SQL, y solo cambia
la imagen y lo que se indica. No se define `SYNC_STALE_MINUTES`: rige el umbral por defecto de 60 minutos.

Verificación (SOLO LECTURA):

```bash
gcloud run services describe $SERVICE --region $REGION --format='value(status.traffic[].revisionName,status.traffic[].percent,status.traffic[].tag)'
gcloud run revisions list --service $SERVICE --region $REGION --limit=3
```

Esperado: el 100 % sigue en la revisión que se anotó en el bloque 1, y la revisión `edupay-aviso-<SUFIJO>` aparece con la
etiqueta `aviso` y 0 %. Si la revisión no queda lista, ver los registros de arranque:

```bash
gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.revision_name=\"edupay-aviso-<SUFIJO>\" AND severity>=ERROR" \
  --project=$PROJECT_ID --freshness=30m --limit=10 --format="value(timestamp,textPayload)"
```

Reversa: no hace falta; la revisión nueva no recibe tráfico. Si sobra, se puede dejar.

## 5. Pruebas de humo en la revisión nueva (SOLO LECTURA de EduPay)

La etiqueta `aviso` da una URL propia que llega solo a esa revisión:

```bash
export TAG_URL=$(gcloud run services describe $SERVICE --region $REGION --format='value(status.traffic[].url)' | tr ';' '\n' | grep "aviso---" | head -1)
echo "TAG_URL=$TAG_URL"
curl -s -o /dev/null -w "raiz: %{http_code}\n" "$TAG_URL/"
curl -s -o /dev/null -w "sso config: %{http_code}\n" "$TAG_URL/api/auth/sso/config"
curl -s -w "\nsync-status sin token: %{http_code}\n" "$TAG_URL/api/admin/sync-status"
curl -s -o /dev/null -w "aviso apagado: %{http_code}\n" -X POST "$TAG_URL/api/internal/bridge/notify"
curl -s -o /dev/null -w "cargos sin token: %{http_code}\n" "$TAG_URL/api/admin/charges"
```

[NO VERIFICADO] El formato del campo `status.traffic[].url` y que la URL de la etiqueta comience con `aviso---`.
Esperado:

- `raiz: 200` y `sso config: 200`.
- `sync-status sin token: 401` con "Token requerido". Es la prueba de que la imagen trae la ruta nueva: la anterior
  respondería 404.
- `aviso apagado: 404`. El endpoint existe pero está apagado.
- `cargos sin token: 401`.

Si algún resultado no coincide, **no mover el tráfico** y pegar la salida.

## 6. Pasar el tráfico a la revisión nueva (ESCRIBE EN PRODUCCIÓN)

```bash
gcloud run services update-traffic $SERVICE --region $REGION --to-revisions=edupay-aviso-<SUFIJO>=100
```

Después del avance, el `describe` del bloque 4 debe mostrar la revisión `aviso` al 100 %.

**REVERSA: NO pegar junto con el avance.** Solo si algo falla; el nombre es el del bloque 1 (la revisión que servía el
100 %). Es casi idéntico al avance (solo cambia la revisión), y pegar los dos juntos deja el tráfico donde estaba:

```bash
gcloud run services update-traffic $SERVICE --region $REGION --to-revisions=edupay-fase6-b0546b=100
```

Pruebas con el servicio principal (SOLO LECTURA):

```bash
export SERVICE_URL=$(gcloud run services describe $SERVICE --region $REGION --format='value(status.url)')
curl -s -o /dev/null -w "raiz: %{http_code}\n" "$SERVICE_URL/"
curl -s -o /dev/null -w "sync-status sin token: %{http_code}\n" "$SERVICE_URL/api/admin/sync-status"
```

Luego, a mano y con una sesión normal: abrir Cargos y comprobar que carga igual que antes. El aviso ámbar de "datos desactualizados" puede aparecer si la última
sincronización exitosa tiene más de 60 minutos (la del apply del 11-dic ya los superó): es el comportamiento esperado,
no un fallo. En el servicio, `GET /api/admin/sync-status` con una sesión de administrador devuelve el estado
(`al_dia`, `desactualizado`, `abortado` o `sin_datos`).

## 7. El Job del puente a la misma imagen (ESCRIBE EN PRODUCCIÓN)

Solo después de que el bloque 6 quede bien. Mantiene el Job alineado con el servicio:

```bash
export PUENTE_JOB=edupay-sync-puente
export NEW_IMAGE=$(gcloud run revisions describe edupay-aviso-<SUFIJO> --region $REGION --format='value(spec.containers[0].image)')
export PREV_IMAGE=$(gcloud run jobs describe $PUENTE_JOB --region $REGION --format='value(spec.template.spec.template.spec.containers[0].image)')
echo "NEW_IMAGE  = $NEW_IMAGE"
echo "PREV_IMAGE = $PREV_IMAGE"
gcloud run jobs describe $PUENTE_JOB --region $REGION | grep -q -- "--apply" && echo "DETENER: el Job tiene --apply" || echo "OK: el Job no tiene --apply"
```

Solo si dice `OK`:

```bash
gcloud run jobs update $PUENTE_JOB --region $REGION --image "$NEW_IMAGE"
gcloud run jobs execute $PUENTE_JOB --region $REGION --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$PUENTE_JOB\"" \
  --project=$PROJECT_ID --order=desc --freshness=5m --limit=80 --format="value(textPayload)" \
  | grep -E '"modo"|generadoEn|ToCreate|ToUpdate|studentsBaja|usersToDeactivate|"ok"|sync:' | head -30
```

Esperado: `"modo": "dry-run (no se escribió nada)"`, `guards.ok: true` y los pendientes en 0 (o solo cambios
explicables que haya hecho el Dashboard).

**REVERSA DEL JOB: NO pegar junto con el avance.** Solo si algo falla (deja el Job en la imagen anterior):

```bash
gcloud run jobs update $PUENTE_JOB --region $REGION --image "$PREV_IMAGE"
```

## 8. Listar los uids ausentes del puente (SOLO LECTURA de EduPay; imagen con `--listar-ausentes`)

Disponible solo en una imagen construida con el commit que agrega la bandera `--listar-ausentes` (el código está en el
repo, pendiente de commit y de imagen nueva: la de producción del 11-dic **no** la trae; esa misma imagen nueva trae
también la corrección de `phoneDigits`). Hacerlo después del bloque 7 de esa imagen.

Corre el Job en simulacro con una bandera más, **solo en esa ejecución** (el Job no cambia; el mismo mecanismo de
`--args` que se usó en el apply del 11-dic):

```bash
ARGS_ACTUALES=$(gcloud run jobs describe $PUENTE_JOB --region $REGION --format='value(spec.template.spec.template.spec.containers[0].args)')
export LISTAR_ARGS="$(echo "$ARGS_ACTUALES" | tr ';' ','),--listar-ausentes"
echo "ARGS actuales   : $ARGS_ACTUALES"
echo "ARGS del listado: $LISTAR_ARGS"
case "$LISTAR_ARGS" in *--apply*|*--allow-mass-changes*) echo "DETENER: trae --apply o --allow-mass-changes";; *--tenant=*,--listar-ausentes) echo "OK: argumentos correctos";; *) echo "DETENER: los argumentos no tienen la forma esperada";; esac
```

Solo si dice `OK: argumentos correctos`:

```bash
gcloud run jobs execute $PUENTE_JOB --region $REGION --args="$LISTAR_ARGS" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$PUENTE_JOB\"" \
  --project=$PROJECT_ID --order=desc --freshness=10m --limit=100 --format="value(textPayload)" \
  | grep -E 'sync:ausentes|"modo"|AusentesEnPuente|AusenteEnPuente' | head -10
```

Esperado: `"modo": "dry-run (no se escribió nada)"` y una línea
`[sync:ausentes] {"alumnos":[...],"vinculos":[{"alumnoUid":"...","tutorUid":"..."}],"personal":[...]}` cuyas longitudes
coinciden con los avisos `alumnosLocalesAusentesEnPuente`, `vinculosLocalesAusentesEnPuente` y
`personalLocalAusenteEnPuente` del mismo reporte. El JSON que sigue a `[sync:ausentes] ` es el contenido de
`ausentes.json` que pide el script `diagnosticarAusentesPuente.js` del Dashboard (mismas claves: `alumnos`,
`vinculos` con `alumnoUid` y `tutorUid`, y `personal`).

Solo trae uids (identificadores opacos de Firebase), sin nombres, correos ni CURP. Aun así queda en los registros del Job:
compartirlo solo con el equipo del Dashboard. Si el comando rechaza `--args`, no reintentar: avisar.

## 9. Después

- Seguir con las Fases A a G de [SINCRONIZACION-DASHBOARD-COMANDOS.md](SINCRONIZACION-DASHBOARD-COMANDOS.md); la Fase D
  crea otra revisión que enciende el endpoint con las variables `EDUPAY_NOTIFY_*`. Con el aviso por evento y el Scheduler
  funcionando, el aviso de Cargos debe volver a `al_dia` solo.
- Anotar en la memoria del proyecto el ID de build, el nombre de la revisión y la fecha.
- Si tras el bloque 6 algo falla en producción, aplicar la reversa del bloque 6 primero y diagnosticar después.

---

# Segunda imagen (commit `379b4e3`): preparada, no ejecutada

Estado: **preparados el 15-dic-2026, no ejecutados.** Cada bloque que ESCRIBE EN PRODUCCIÓN necesita su propio
"Autorizo..." de Karla; las reversas van en recuadros aparte y **no se pegan junto con el avance**.

Qué trae respecto a la imagen que corre hoy (commit `839cb07`):

- **`--listar-ausentes`** en el script del Job (bloque 8 de este documento): lista de uids de EduPay que el puente ya no
  trae. Solo lectura.
- **Corrección de `phoneDigits`** (commit `3137ba3`): los teléfonos con formato (`442 123 4567`) se comparan por dígitos.
  La imagen actual quita la letra `D` en lugar de los no dígitos, así que con teléfonos con formato generaría falsos
  `telefonoTutorDistinto` y un `celular_dashboard` espurio.
- Sin migraciones, sin cambios de esquema y sin cambios de interfaz. CI verde del commit (corrida #159, PostgreSQL 16 y 18).

Qué cambia frente a los bloques 1 a 9 de arriba, que se escribieron para la primera imagen:

- El 100 % del tráfico está hoy en **`edupay-notify-e3522e`** (etiqueta `notify`, endpoint de aviso encendido), no en
  `edupay-fase6-b0546b`. La reversa de esta imagen es `edupay-notify-e3522e`.
- La revisión nueva debe **conservar** `EDUPAY_NOTIFY_ENABLED`, `EDUPAY_NOTIFY_AUDIENCE` y `EDUPAY_NOTIFY_ALLOWED_EMAILS`.
  Se comprueba en el bloque D antes de mover el tráfico. Con el endpoint encendido, un `POST` sin token da **401**; un
  **404** significaría que se perdieron las variables (la prueba de humo de la primera imagen esperaba 404: ya no aplica).
- La etiqueta `aviso` ya está en la revisión de reversa `edupay-aviso-e3522e`: se usa la etiqueta nueva `ausentes`.
- No hace falta respaldo adicional: la imagen no migra ni escribe datos por sí misma, y la sincronización automática ya
  corre con los mismos topes de seguridad. El efecto de `phoneDigits` se ve en las corridas siguientes (menos avisos
  `telefonoTutorDistinto`); si apareciera algo inesperado, la reversa del bloque F devuelve el código anterior.
- Las variables viven solo en esa sesión de Cloud Shell: si se reabre, repetir el bloque A. Con variables vacías los comandos
  fallan sin crear nada, pero conviene no depender de eso.

## A. Variables y estado actual (SOLO LECTURA)

```bash
export PROJECT_ID=edupay-514413 REGION=us-central1 SERVICE=edupay PUENTE_JOB=edupay-sync-puente
gcloud config set project $PROJECT_ID
export SERVICE_URL=$(gcloud run services describe $SERVICE --region $REGION --format='value(status.url)')
echo "SERVICE_URL=$SERVICE_URL"
gcloud run services describe $SERVICE --region $REGION --format='value(status.traffic[].revisionName,status.traffic[].percent,status.traffic[].tag)'
gcloud run services describe $SERVICE --region $REGION --format='value(spec.template.spec.containers[0].image)'
gcloud run jobs describe $PUENTE_JOB --region $REGION --format='value(spec.template.spec.template.spec.containers[0].image)'
gcloud scheduler jobs describe edupay-sync-respaldo --location=$REGION --format="yaml(state,schedule)"
```

Esperado: `SERVICE_URL=https://edupay-4ibsdri7ta-uc.a.run.app` (sin diagonal final); `edupay-notify-e3522e` al 100 % con la
etiqueta `notify` (las demás revisiones en 0 o vacías); la imagen del servicio y la del Job son las de la primera imagen
(build `e3522e38-c06c-477b-bc27-08fc4e33546d`); el Scheduler en `state: ENABLED`. **Anotar la imagen del Job**: es la
reversa del bloque H. Si algo no coincide, no seguir y pegar la salida.

## B. Código exacto a construir (SOLO LECTURA de Git)

En una carpeta nueva (no reutilizar las de builds anteriores):

```bash
cd ~
git clone --branch puente-firebase https://github.com/Rodrigo-RP/EduPay.git edupay-build-ausentes
cd edupay-build-ausentes
git checkout 379b4e3
git log -1 --oneline
git status --short | wc -l
git merge-base --is-ancestor 3137ba3 HEAD && echo "OK: incluye 3137ba3 (corrección de teléfonos)" || echo "DETENER: no incluye 3137ba3"
git merge-base --is-ancestor c984a96 HEAD && echo "OK: incluye c984a96 (endpoint de aviso)" || echo "DETENER: no incluye el endpoint"
grep -F 'const phoneDigits' server/lib/firebase-bridge-plan.ts | grep -qF '/\D/g' && echo "OK: phoneDigits corregido" || echo "DETENER: phoneDigits sin corregir"
grep -q 'listar-ausentes' server/scripts/sync-firebase-bridge.ts && echo "OK: trae --listar-ausentes" || echo "DETENER: falta --listar-ausentes"
test -f cloudbuild.yaml && test -f Dockerfile && echo "OK: cloudbuild.yaml y Dockerfile" || echo "DETENER: faltan archivos de build"
```

Esperado: `git log -1` dice `379b4e3`, `git status` cuenta 0 líneas y los cinco `OK`. Si algo dice `DETENER`, no construir.
`gcloud builds submit` sube la carpeta tal cual está: por eso se usa un clon limpio y una confirmación fija.

## C. Construir la imagen (ESCRIBE EN PRODUCCIÓN: crea una imagen en Artifact Registry; no cambia el servicio)

Dentro de `~/edupay-build-ausentes`:

```bash
read -rp "Clave publicable de Stripe (pk_..., la misma de siempre): " STRIPE_PK
gcloud builds submit --config cloudbuild.yaml --substitutions=_STRIPE_PK="$STRIPE_PK"
unset STRIPE_PK
```

La clave publicable (`pk_...`) **debe ser la misma** que usa la imagen actual, o los formularios de pago dejarían de
funcionar. Nunca teclear una clave secreta (`sk_...`). `cloudbuild.yaml` rechaza el build si la clave no empieza con
`pk_test_` o `pk_live_`. Al terminar, anotar el `BUILD_ID` y confirmar `STATUS: SUCCESS`:

```bash
gcloud builds list --limit=2 --format='table(id,status,createTime,images)'
```

## D. Revisión nueva sin tráfico (ESCRIBE EN PRODUCCIÓN: crea una revisión; el tráfico no cambia)

Sustituir `<BUILD_ID>` por el ID del bloque C y `<SUFIJO>` por sus primeros 6 caracteres:

```bash
export BUILD_ID=<BUILD_ID>
export SUFIJO=<SUFIJO>
export NUEVA=edupay-ausentes-${SUFIJO}
gcloud run deploy $SERVICE --region $REGION --project $PROJECT_ID \
  --image=us-central1-docker.pkg.dev/edupay-514413/edupay/app:${BUILD_ID} \
  --no-traffic --tag=ausentes --revision-suffix=ausentes-${SUFIJO}
```

`gcloud run deploy` sobre un servicio existente conserva variables, secretos y la conexión a Cloud SQL, y solo cambia la
imagen y lo indicado. Eso es lo que hay que **comprobar**, no suponer (SOLO LECTURA):

```bash
gcloud run services describe $SERVICE --region $REGION --format='value(status.traffic[].revisionName,status.traffic[].percent,status.traffic[].tag)'
diff <(gcloud run revisions describe edupay-notify-e3522e --region $REGION --format='value(spec.containers[0].env[].name)' | tr ';' '\n' | sort) \
     <(gcloud run revisions describe $NUEVA --region $REGION --format='value(spec.containers[0].env[].name)' | tr ';' '\n' | sort) \
  && echo "OK: mismas variables" || echo "DETENER: las variables difieren"
gcloud run revisions describe $NUEVA --region $REGION --format='value(spec.containers[0].env[].name)' | tr ';' '\n' | grep -c .
gcloud run revisions describe $NUEVA --region $REGION --format=yaml | grep -A1 'name: EDUPAY_NOTIFY_'
gcloud run revisions describe edupay-notify-e3522e --region $REGION --format=yaml | grep -A1 'name: EDUPAY_NOTIFY_'
```

Esperado: el 100 % sigue en `edupay-notify-e3522e`; `edupay-ausentes-<SUFIJO>` aparece con la etiqueta `ausentes` y 0 %;
`OK: mismas variables` **con un conteo mayor que 0** (si el conteo fuera 0, el `diff` compararía dos listas vacías y el
`OK` no probaría nada); y, tanto en la revisión nueva como en la anterior, tres pares con `EDUPAY_NOTIFY_ENABLED` en `true`, `EDUPAY_NOTIFY_AUDIENCE` igual a
`SERVICE_URL` (sin diagonal final) y `EDUPAY_NOTIFY_ALLOWED_EMAILS` con `edupay-notify-push@edupay-514413.iam.gserviceaccount.com`.
Solo se imprimen esas tres (no son secretos). Sin `--format=yaml`, `gcloud run revisions describe` imprime un formato
propio sin `name:` y el `grep` no encuentra nada (así pasó el 15-dic-2026). [NO VERIFICADO] La forma exacta de
`spec.containers[0].env[].name` en tu versión de `gcloud`. Si algo sale vacío o el `diff` falla por formato y no por
diferencias reales, no seguir y pegar la salida. Si la revisión no queda lista:

```bash
gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.revision_name=\"${NUEVA}\" AND severity>=ERROR" \
  --project=$PROJECT_ID --freshness=30m --limit=10 --format="value(timestamp,textPayload)"
```

Reversa: no hace falta; la revisión nueva no recibe tráfico. Si sobra, se puede dejar.

## E. Pruebas de humo en la revisión nueva (SOLO LECTURA de EduPay)

```bash
export TAG_URL=$(gcloud run services describe $SERVICE --region $REGION --format='value(status.traffic[].url)' | tr ';' '\n' | grep "ausentes---" | head -1)
echo "TAG_URL=$TAG_URL"
curl -s -o /dev/null -w "raiz: %{http_code}\n" "$TAG_URL/"
curl -s -o /dev/null -w "sso config: %{http_code}\n" "$TAG_URL/api/auth/sso/config"
curl -s -w "\nsync-status sin token: %{http_code}\n" "$TAG_URL/api/admin/sync-status"
curl -s -o /dev/null -w "aviso sin token (debe seguir encendido): %{http_code}\n" -X POST "$TAG_URL/api/internal/bridge/notify"
curl -s -o /dev/null -w "cargos sin token: %{http_code}\n" "$TAG_URL/api/admin/charges"
```

Esperado: `raiz: 200`, `sso config: 200`, `sync-status sin token: 401` ("Token requerido"), **`aviso sin token: 401`** y
`cargos sin token: 401`. Un `404` en el aviso significa que se perdieron las variables `EDUPAY_NOTIFY_*`: **no mover el
tráfico**. [NO VERIFICADO] Que la URL de la etiqueta comience con `ausentes---`. Si algún resultado no coincide, no mover
el tráfico y pegar la salida.

## F. Pasar el tráfico a la revisión nueva (ESCRIBE EN PRODUCCIÓN)

```bash
gcloud run services update-traffic $SERVICE --region $REGION --to-revisions=$NUEVA=100
gcloud run services describe $SERVICE --region $REGION --format='value(status.traffic[].revisionName,status.traffic[].percent,status.traffic[].tag)'
```

Esperado: `edupay-ausentes-<SUFIJO>` al 100 %.

**REVERSA: NO pegar junto con el avance.** Solo si algo falla (devuelve el tráfico a la revisión de antes). Es casi idéntica
al avance y pegar las dos juntas deja el tráfico donde estaba:

```bash
gcloud run services update-traffic $SERVICE --region $REGION --to-revisions=edupay-notify-e3522e=100
```

Pruebas con el servicio principal (SOLO LECTURA):

```bash
curl -s -o /dev/null -w "raiz: %{http_code}\n" "$SERVICE_URL/"
curl -s -o /dev/null -w "sync-status sin token: %{http_code}\n" "$SERVICE_URL/api/admin/sync-status"
curl -s -o /dev/null -w "aviso sin token: %{http_code}\n" -X POST "$SERVICE_URL/api/internal/bridge/notify"
```

Esperado: 200, 401 y 401. Luego, a mano y con una sesión normal: abrir Cargos y confirmar que carga igual y que el aviso
de sincronización dice "al día".

## G. Comprobar que el respaldo automático sigue funcionando (SOLO LECTURA)

Esperar a la siguiente corrida del Scheduler (minutos `:00`, `:15`, `:30` o `:45` UTC) más un par de minutos:

```bash
date -u
gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"${SERVICE}\" AND httpRequest.requestUrl:\"/api/internal/bridge/notify\" AND httpRequest.requestMethod=\"POST\"" \
  --project=$PROJECT_ID --freshness=30m --limit=6 --format="table(timestamp,resource.labels.revision_name,httpRequest.status,httpRequest.userAgent)"
gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.revision_name=\"${NUEVA}\" AND severity>=ERROR" \
  --project=$PROJECT_ID --freshness=30m --limit=10 --format="value(timestamp,textPayload)"
```

Esperado: una fila `200` de `Google-Cloud-Scheduler` servida por `edupay-ausentes-<SUFIJO>` y ningún error en la segunda
consulta. Después, en la consola SQL (solo lectura): una fila `firebase_bridge.sync` nueva y ninguna corrida con cambios
inesperados:

```sql
SELECT action, created_at FROM audit_log
WHERE action IN ('firebase_bridge.sync', 'firebase_bridge.sync_aborted')
ORDER BY created_at DESC LIMIT 6;
```

## H. El Job del puente a la misma imagen (ESCRIBE EN PRODUCCIÓN)

Solo después de que los bloques F y G queden bien:

```bash
export NEW_IMAGE=$(gcloud run revisions describe $NUEVA --region $REGION --format='value(spec.containers[0].image)')
export PREV_IMAGE=$(gcloud run jobs describe $PUENTE_JOB --region $REGION --format='value(spec.template.spec.template.spec.containers[0].image)')
echo "NEW_IMAGE  = $NEW_IMAGE"
echo "PREV_IMAGE = $PREV_IMAGE"
gcloud run jobs describe $PUENTE_JOB --region $REGION | grep -q -- "--apply" && echo "DETENER: el Job tiene --apply" || echo "OK: el Job no tiene --apply"
```

Solo si dice `OK`:

```bash
gcloud run jobs update $PUENTE_JOB --region $REGION --image "$NEW_IMAGE"
gcloud run jobs execute $PUENTE_JOB --region $REGION --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$PUENTE_JOB\"" \
  --project=$PROJECT_ID --order=desc --freshness=5m --limit=80 --format="value(textPayload)" \
  | grep -E '"modo"|generadoEn|ToCreate|ToUpdate|studentsBaja|usersToDeactivate|"ok"|sync:' | head -30
```

Esperado: `"modo": "dry-run (no se escribió nada)"`, `guards.ok: true` y los pendientes en 0 (o solo cambios explicables
que haya hecho el Dashboard).

**REVERSA DEL JOB: NO pegar junto con el avance.** Solo si algo falla (deja el Job en la imagen anterior, la del
bloque A):

```bash
gcloud run jobs update $PUENTE_JOB --region $REGION --image "$PREV_IMAGE"
```

## I. Entregar la lista de ausentes al Dashboard

Con el Job ya en la imagen nueva, seguir el **bloque 8** de este documento (`--listar-ausentes`). El JSON que imprime
(`[sync:ausentes] {...}`) es el `ausentes.json` que pide el script `diagnosticarAusentesPuente.js` del Dashboard.

## J. Después

- Anotar en la memoria del proyecto el ID del build, el nombre de la revisión y la fecha.
- Las revisiones anteriores (`edupay-notify-e3522e`, `edupay-aviso-e3522e`, `edupay-fase6-b0546b`, `edupay-fases15` y
  `edupay-00024-gav`) se conservan como reversa; no borrar ninguna sin autorización aparte.
- Si tras el bloque F algo falla en producción, aplicar la reversa del bloque F primero y diagnosticar después.
