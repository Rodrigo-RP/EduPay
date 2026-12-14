# Comandos de Cloud Shell: sincronización Dashboard a EduPay por evento

Estado (11-dic-2026): **ejecutadas** la Fase B reducida (solo la API de Cloud Scheduler y la cuenta de servicio; sin
Pub/Sub), la C sin el paso 1 (el servicio es público y la aplicación valida el token), la D, la E y la G. **Pendientes**:
F (Pub/Sub y suscripción push), H (alertas) e I (Dashboard). La sincronización corre hoy solo con el respaldo de Cloud
Scheduler cada 15 minutos. Contexto y diseño en [SINCRONIZACION-DASHBOARD.md](SINCRONIZACION-DASHBOARD.md).

Reglas de uso:

- Cada bloque marcado **ESCRIBE EN PRODUCCIÓN** requiere el "Autorizo..." explícito de Karla para ese bloque.
- Los bloques **SOLO LECTURA** se pueden correr sin riesgo.
- Los comandos de `gcloud` se escribieron sin ejecutarlos. Los que llevan [NO VERIFICADO] dependen de la versión de
  `gcloud` o del comportamiento real de Google: si un comando rechaza una bandera, correr el mismo comando con `--help`
  y ajustar; no improvisar permisos más amplios.
- No hay secretos en este flujo. Ningún bloque pide pegar contraseñas ni llaves.
- Pegar cada bloque completo, tal cual, y pegar la salida en el chat antes de pasar al siguiente.

## Fase 0. Requisitos (no son comandos de Cloud)

1. `--apply` manual del pendiente (hoy chico: ver el simulacro del 10-dic), revisado y con respaldo (comandos en
   [SINCRONIZACION-APPLY-COMANDOS.md](SINCRONIZACION-APPLY-COMANDOS.md), después del simulacro del requisito 2).
   **No encender el endpoint antes de esto.**
2. Actualizar la imagen del Job `edupay-sync-puente` a la de la fase 6 y correr su simulacro (comandos en
   [SINCRONIZACION-JOB-COMANDOS.md](SINCRONIZACION-JOB-COMANDOS.md)).
3. Imagen de EduPay con el código del endpoint construida y desplegada (Cloud Build, como en la fase 6; comandos en
   [SINCRONIZACION-IMAGEN-COMANDOS.md](SINCRONIZACION-IMAGEN-COMANDOS.md)). Sin esa imagen el endpoint no existe.
4. La clave de la escuela (`firebase_id_escuela`) a la mano. Se obtiene con una consulta de solo lectura
   (`SELECT id, firebase_id_escuela FROM tenants;`) por el proxy de Cloud SQL.

## Fase A. Variables de la sesión (SOLO LECTURA)

```bash
gcloud config set project edupay-514413
export PROJECT_ID=edupay-514413
export REGION=us-central1
export SERVICE=edupay
export PROJECT_NUMBER=$(gcloud projects describe $PROJECT_ID --format='value(projectNumber)')
export SERVICE_URL=$(gcloud run services describe $SERVICE --region $REGION --format='value(status.url)')
export NOTIFY_SA=edupay-notify-push@${PROJECT_ID}.iam.gserviceaccount.com
export TOPIC=edupay-dashboard-cambios
export DLQ_TOPIC=edupay-dashboard-cambios-muertos
export SUB=edupay-dashboard-push
export JOB=edupay-sync-respaldo
echo "PROJECT_NUMBER=$PROJECT_NUMBER"
echo "SERVICE_URL=$SERVICE_URL"
gcloud services list --enabled --filter="name:(pubsub.googleapis.com OR cloudscheduler.googleapis.com)" --format="value(name)"
gcloud run services describe $SERVICE --region $REGION --format='value(status.traffic[].revisionName,status.traffic[].percent,status.traffic[].tag)'
gcloud run services get-iam-policy $SERVICE --region $REGION
```

Qué revisar: que `SERVICE_URL` sea la URL del servicio (sin diagonal final), qué APIs ya están habilitadas y si el
servicio es público (`allUsers` con `roles/run.invoker`) o privado. Aquí `JOB` es el Job de respaldo del Scheduler; el
Job del puente usa otra variable (`PUENTE_JOB`) en su propio documento. Las
variables viven solo en esa sesión de Cloud Shell: si se reabre, repetir este bloque.

Para el Scheduler hace falta la clave de la escuela. Definirla en la misma sesión (no es secreto, pero tampoco va al repo):

```bash
export ID_ESCUELA='<pegar-la-clave-firebase_id_escuela>'
```

## Fase B. Recursos que no cambian el comportamiento de EduPay (ESCRIBE EN PRODUCCIÓN)

Habilitar APIs, crear temas y cuenta de servicio. Nada de esto llama a EduPay.

```bash
gcloud services enable pubsub.googleapis.com cloudscheduler.googleapis.com --project=$PROJECT_ID

gcloud pubsub topics create $TOPIC --project=$PROJECT_ID
gcloud pubsub topics create $DLQ_TOPIC --project=$PROJECT_ID

gcloud iam service-accounts create edupay-notify-push \
  --project=$PROJECT_ID \
  --display-name="Aviso Dashboard a EduPay (Pub/Sub push y Scheduler)"
```

Verificación (SOLO LECTURA):

```bash
gcloud pubsub topics list --project=$PROJECT_ID --format="value(name)"
gcloud iam service-accounts describe $NOTIFY_SA --format="value(email)"
```

Reversa: `gcloud pubsub topics delete $TOPIC` / `$DLQ_TOPIC` y `gcloud iam service-accounts delete $NOTIFY_SA`
(borrar recursos recién creados y vacíos; pedir autorización otra vez).

## Fase C. Permisos (ESCRIBE EN PRODUCCIÓN)

```bash
# 1. La cuenta de servicio puede invocar el servicio. Si el servicio es privado, Cloud Run valida el token antes que la
#    aplicación; si es público (allUsers), este permiso no estorba y la aplicación sigue validando el token por su cuenta.
gcloud run services add-iam-policy-binding $SERVICE --region $REGION \
  --member="serviceAccount:${NOTIFY_SA}" --role="roles/run.invoker"

# 2. Dead-letter: el agente de servicio de Pub/Sub publica en el tema de muertos y confirma en la suscripción.
export PUBSUB_AGENT="service-${PROJECT_NUMBER}@gcp-sa-pubsub.iam.gserviceaccount.com"
gcloud pubsub topics add-iam-policy-binding $DLQ_TOPIC --project=$PROJECT_ID \
  --member="serviceAccount:${PUBSUB_AGENT}" --role="roles/pubsub.publisher"
```

El permiso `roles/pubsub.subscriber` del agente sobre la suscripción se otorga en la Fase E, después de crearla.

[NO VERIFICADO] Para que Pub/Sub firme el token con `edupay-notify-push`, el agente de servicio puede necesitar
`roles/iam.serviceAccountTokenCreator` sobre esa cuenta. En proyectos creados después de abril de 2021 suele no hacer
falta. Solo si la entrega falla con un error de permiso al firmar:

```bash
gcloud iam service-accounts add-iam-policy-binding $NOTIFY_SA \
  --member="serviceAccount:${PUBSUB_AGENT}" --role="roles/iam.serviceAccountTokenCreator"
```

Verificación (SOLO LECTURA):

```bash
gcloud run services get-iam-policy $SERVICE --region $REGION
gcloud pubsub topics get-iam-policy $DLQ_TOPIC --project=$PROJECT_ID
```

Reversa: `gcloud run services remove-iam-policy-binding ...` con los mismos argumentos.

## Fase D. Variables en una revisión sin tráfico (ESCRIBE EN PRODUCCIÓN)

Solo después de la Fase 0. Crea una revisión nueva con el endpoint encendido, sin recibir tráfico todavía. `--update-env-vars`
conserva las demás variables y los secretos.

```bash
gcloud run services update $SERVICE --region $REGION --project $PROJECT_ID \
  --no-traffic --tag=notify --revision-suffix=notify-<SUFIJO> \
  --update-env-vars="EDUPAY_NOTIFY_ENABLED=true,EDUPAY_NOTIFY_AUDIENCE=${SERVICE_URL},EDUPAY_NOTIFY_ALLOWED_EMAILS=${NOTIFY_SA}"
```

`<SUFIJO>` son los primeros 6 caracteres del ID de build de la imagen vigente. La revisión nueva se construye con la
plantilla de la última revisión creada, no con la que sirve el tráfico: si ambas difieren, la imagen y las variables
saldrían de la plantilla más reciente. Antes de correr el bloque, confirmar con el `describe` de la Fase A cuál es la
revisión que sirve el 100 % (el 11-dic fue `edupay-aviso-e3522e`, que también era la más reciente) y que la imagen de
esa revisión es la que se quiere desplegar. Con `--no-traffic` y el tráfico fijado a una revisión, la nueva no recibe
tráfico sola (verificado el 11-dic: la revisión `edupay-notify-e3522e` quedó con la etiqueta `notify` y sin porcentaje).
La bandera `--revision-suffix` en `services update` funcionó en esa ocasión.

Comprobar que las tres variables quedaron en la revisión, sin imprimir las demás:

```bash
gcloud run revisions describe edupay-notify-<SUFIJO> --region $REGION --format='yaml(spec.containers[0].env)' | grep -A1 'EDUPAY_NOTIFY'
```

Y probar el endpoint en la etiqueta (`notify---<servicio>.a.run.app`) antes de la Fase E: `POST` sin token debe dar `401`
(con el endpoint apagado daría `404`).

Verificación (SOLO LECTURA):

```bash
gcloud run services describe $SERVICE --region $REGION --format='value(status.traffic[].revisionName,status.traffic[].percent,status.traffic[].tag)'
gcloud run revisions list --service $SERVICE --region $REGION --limit=3
```

Pegar la salida para tomar el nombre de la revisión nueva (`<REV_NUEVA>`).

## Fase E. Pasar el tráfico a la revisión con el endpoint (ESCRIBE EN PRODUCCIÓN)

Sustituir `<REV_NUEVA>` por el nombre real (el 11-dic fue `edupay-notify-e3522e`):

```bash
gcloud run services update-traffic $SERVICE --region $REGION --to-revisions=<REV_NUEVA>=100
```

**REVERSA: NO pegar junto con el avance.** Solo si algo falla. Vuelve a la revisión anterior, sin el endpoint (el 11-dic
fue `edupay-aviso-e3522e`; anotarla del `describe` antes de avanzar). Es casi idéntico al avance, y pegar los dos juntos
deja el tráfico donde estaba:

```bash
gcloud run services update-traffic $SERVICE --region $REGION --to-revisions=<REV_ANTERIOR>=100
```

Pruebas (SOLO LECTURA de EduPay; no escriben nada):

```bash
# Sin token: debe rechazarse (403 de Cloud Run si el servicio es privado; 401 de la aplicación si es público).
curl -s -o /dev/null -w "sin token: %{http_code}\n" -X POST "$SERVICE_URL/api/internal/bridge/notify"
# La aplicación sigue respondiendo como antes.
curl -s -o /dev/null -w "raiz: %{http_code}\n" "$SERVICE_URL/"
curl -s -o /dev/null -w "sso config: %{http_code}\n" "$SERVICE_URL/api/auth/sso/config"
```

Esperado: `sin token: 401` o `403` (nunca 200 ni 204), `raiz: 200`, `sso config: 200`.

## Fase F. Suscripción push con OIDC y mensajes muertos (ESCRIBE EN PRODUCCIÓN)

Se crea después del endpoint para que no haya mensajes que lleguen a un servicio apagado. Los comandos vigentes, ajustados
al estado real de producción (temas, permisos, suscripción, pruebas sin el Dashboard y reversa), están en
[SINCRONIZACION-PUBSUB-COMANDOS.md](SINCRONIZACION-PUBSUB-COMANDOS.md); este bloque queda como referencia del diseño.

```bash
gcloud pubsub subscriptions create $SUB --project=$PROJECT_ID --topic=$TOPIC \
  --push-endpoint="${SERVICE_URL}/api/internal/bridge/notify" \
  --push-auth-service-account="${NOTIFY_SA}" \
  --push-auth-token-audience="${SERVICE_URL}" \
  --ack-deadline=60 \
  --min-retry-delay=10s --max-retry-delay=600s \
  --dead-letter-topic="projects/${PROJECT_ID}/topics/${DLQ_TOPIC}" --max-delivery-attempts=10

gcloud pubsub subscriptions add-iam-policy-binding $SUB --project=$PROJECT_ID \
  --member="serviceAccount:${PUBSUB_AGENT}" --role="roles/pubsub.subscriber"

# Suscripción de lectura para poder inspeccionar los mensajes muertos.
gcloud pubsub subscriptions create ${DLQ_TOPIC}-lectura --project=$PROJECT_ID --topic=$DLQ_TOPIC
```

[NO VERIFICADO] Nombres exactos de las banderas de reintento y dead-letter en la versión de `gcloud` de Cloud Shell;
si alguna falla, ver `gcloud pubsub subscriptions create --help`. El plazo de confirmación (60 s) debe ser mayor que la
espera del candado (20 s) más la corrida.

Verificación (SOLO LECTURA):

```bash
gcloud pubsub subscriptions describe $SUB --project=$PROJECT_ID \
  --format="yaml(pushConfig,deadLetterPolicy,retryPolicy,ackDeadlineSeconds)"
```

Reversa: `gcloud pubsub subscriptions delete $SUB` (los avisos que llegaran después se perderían; el respaldo del
Scheduler cubre ese hueco).

## Fase G. Respaldo con Cloud Scheduler (ESCRIBE EN PRODUCCIÓN)

Un Job por escuela (hoy una). Se crea pausado para revisar su configuración antes de que llame a EduPay.
**Un trabajo pausado no se puede ejecutar a mano**: `gcloud scheduler jobs run` responde
`FAILED_PRECONDITION: Job.state must be ENABLED for RunJob`. La prueba es, por tanto, reanudar y ejecutar una vez
(pasos siguientes); desde que se reanuda, el trabajo queda activo cada 15 minutos. `jobs update` conserva el estado
`PAUSED`.

La clave de la escuela (`ID_ESCUELA`) **no se transcribe de una captura de pantalla**: la `l` minúscula y la `I`
mayúscula, entre otras, se confunden. Se copia como texto, y antes de crear el trabajo se confirma que existe con una
consulta de igualdad en la base (debe devolver la fila):

```sql
SELECT id FROM tenants WHERE firebase_id_escuela = '<la clave>';
```

Una comprobación contra una transcripción propia (por ejemplo, comparar el hex con el que uno mismo leyó) no prueba nada.

```bash
gcloud scheduler jobs create http $JOB --project=$PROJECT_ID --location=$REGION \
  --schedule="*/15 * * * *" --time-zone="America/Mexico_City" \
  --uri="${SERVICE_URL}/api/internal/bridge/notify" --http-method=POST \
  --headers="Content-Type=application/json" \
  --message-body="{\"idEscuela\":\"${ID_ESCUELA}\"}" \
  --oidc-service-account-email="${NOTIFY_SA}" \
  --oidc-token-audience="${SERVICE_URL}" \
  --attempt-deadline=120s
gcloud scheduler jobs pause $JOB --project=$PROJECT_ID --location=$REGION
```

Antes de reanudar, correr el simulacro del Job del puente (SOLO LECTURA, comandos en
[SINCRONIZACION-IMAGEN-COMANDOS.md](SINCRONIZACION-IMAGEN-COMANDOS.md), bloque 7) para ver los pendientes. Con todo en 0,
la primera corrida solo deja su fila de auditoría; con cambios explicables, hacer antes un respaldo.

Prueba manual (reanuda el trabajo y hace una corrida real de sincronización, `apply`, con los límites de seguridad
activos). Desde aquí el trabajo queda activo:

```bash
gcloud scheduler jobs resume $JOB --project=$PROJECT_ID --location=$REGION
gcloud scheduler jobs run $JOB --project=$PROJECT_ID --location=$REGION
```

Verificación (SOLO LECTURA), esperar unos 30 segundos:

```bash
gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"${SERVICE}\" AND httpRequest.requestUrl:\"/api/internal/bridge/notify\"" \
  --project=$PROJECT_ID --freshness=15m --limit=5 --format="value(timestamp,httpRequest.status)"
```

Esperado: estado 200. Un 204 significa clave de escuela desconocida o aviso mal formado; un 401, token rechazado por la
aplicación (revisar audiencia y correo permitido); un 503, puente caído o candado ocupado.

Confirmar la fila de auditoría y la frescura por el proxy de Cloud SQL (SOLO LECTURA):

```sql
SELECT action, created_at FROM audit_log
WHERE action IN ('firebase_bridge.sync', 'firebase_bridge.sync_aborted')
ORDER BY created_at DESC LIMIT 5;
```

Un `GET` desde un navegador a esa ruta aparece en los registros con 404: la ruta solo existe para `POST`, no es un fallo.

**Reversa del Scheduler: NO pegar junto con lo anterior.** Solo si algo falla (detiene las llamadas automáticas):

```bash
gcloud scheduler jobs pause $JOB --project=$PROJECT_ID --location=$REGION
```

## Fase H. Alertas (ESCRIBE EN PRODUCCIÓN; correo de destino por definir)

El correo de destino no está definido: no crear el canal de notificación todavía. Mientras tanto, los filtros listos
para pegar en Logs Explorer o en una métrica basada en registros son:

```text
Sincronización abortada por límites de seguridad:
resource.type="cloud_run_revision" AND resource.labels.service_name="edupay" AND textPayload:"[sync:abortado]"

Entrega fallida del endpoint (4xx o 5xx):
resource.type="cloud_run_revision" AND resource.labels.service_name="edupay" AND httpRequest.requestUrl:"/api/internal/bridge/notify" AND httpRequest.status>=400
```

Para los mensajes muertos, alertar con la métrica de Pub/Sub
`pubsub.googleapis.com/subscription/num_undelivered_messages` sobre la suscripción `edupay-dashboard-cambios-muertos-lectura`
mayor que 0. Para "ninguna corrida exitosa en 30 minutos", el indicador de EduPay ya lo cubre en pantalla
(`SYNC_STALE_MINUTES`); una alerta externa necesitaría una métrica sobre la auditoría, que hoy no existe.
[NO VERIFICADO] Los textos de los filtros contra los registros reales; probarlos primero en Logs Explorer.

## Fase I. Dashboard

Los cambios en el repo del Dashboard (función de Firestore que publica en el tema) se preparan aparte. Para publicar en
el tema de `edupay-514413` desde otro proyecto, la cuenta de servicio de esa función necesita
`roles/pubsub.publisher` sobre el tema:

```bash
export DASHBOARD_FUNCTION_SA='<cuenta-de-servicio-de-la-funcion-del-Dashboard>'
gcloud pubsub topics add-iam-policy-binding $TOPIC --project=$PROJECT_ID \
  --member="serviceAccount:${DASHBOARD_FUNCTION_SA}" --role="roles/pubsub.publisher"
```

(ESCRIBE EN PRODUCCIÓN; requiere conocer esa cuenta de servicio y la autorización de Karla.)

## Apagado de emergencia

En orden de menor a mayor impacto:

1. Pausar el respaldo: `gcloud scheduler jobs pause $JOB --project=$PROJECT_ID --location=$REGION`
2. Dejar de recibir avisos del tema: `gcloud pubsub subscriptions delete $SUB --project=$PROJECT_ID`
3. Apagar el endpoint sin desplegar código: `gcloud run services update $SERVICE --region $REGION --update-env-vars=EDUPAY_NOTIFY_ENABLED=false`
   (crea una revisión; el endpoint responde 404).
4. Volver a la revisión anterior, sin el endpoint: `gcloud run services update-traffic $SERVICE --region $REGION --to-revisions=edupay-aviso-e3522e=100`
   (esa revisión trae el código de aviso pero con el endpoint apagado; `edupay-fase6-b0546b` no trae ni el aviso de
   Cargos ni `GET /api/admin/sync-status`). Pausar antes el respaldo (paso 1) para que el Scheduler no reciba 404.
