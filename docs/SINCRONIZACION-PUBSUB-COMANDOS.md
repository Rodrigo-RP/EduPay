# Comandos de Cloud Shell: Pub/Sub para el aviso por evento del Dashboard

Estado: **preparados, no ejecutados** (14-dic-2026). Son las Fases B (temas), C (mensajes muertos) y F (suscripción push)
de [SINCRONIZACION-DASHBOARD-COMANDOS.md](SINCRONIZACION-DASHBOARD-COMANDOS.md), ajustadas al estado real de producción:

- La API de Pub/Sub **ya está habilitada**; la de Cloud Scheduler también.
- La cuenta de servicio `edupay-notify-push` **ya existe** (se creó el 11-dic). No se vuelve a crear.
- El endpoint `POST /api/internal/bridge/notify` **ya está encendido** en `edupay-notify-e3522e` (100 % del tráfico), y el
  Scheduler `edupay-sync-respaldo` ya llama cada 15 minutos. El servicio es público; la aplicación valida el token OIDC.
- Falta, del lado del Dashboard, la función de aviso (apagada) y la cuenta de servicio de sus triggers (Fase I).

## Reglas de uso

- Los bloques **SOLO LECTURA** se corren sin riesgo.
- Cada bloque **ESCRIBE EN PRODUCCIÓN** requiere su propio "Autorizo..." de Karla.
- Las reversas van en recuadros aparte: **no pegarlas junto con el avance**.
- Los comandos se escribieron sin ejecutarlos. Lo marcado [NO VERIFICADO] depende de la versión de `gcloud` o del
  comportamiento real de Google; si una bandera se rechaza, correr el mismo comando con `--help` y ajustar. No improvisar
  permisos más amplios.
- No hay secretos en este flujo.
- Pegar la salida de cada bloque antes de pasar al siguiente.

## 1. Variables y estado (SOLO LECTURA)

```bash
export PROJECT_ID=edupay-514413 REGION=us-central1 SERVICE=edupay
gcloud config set project $PROJECT_ID
export PROJECT_NUMBER=$(gcloud projects describe $PROJECT_ID --format='value(projectNumber)')
export SERVICE_URL=$(gcloud run services describe $SERVICE --region $REGION --format='value(status.url)')
export NOTIFY_SA=edupay-notify-push@${PROJECT_ID}.iam.gserviceaccount.com
export TOPIC=edupay-dashboard-cambios
export DLQ_TOPIC=edupay-dashboard-cambios-muertos
export SUB=edupay-dashboard-push
export PUBSUB_AGENT="service-${PROJECT_NUMBER}@gcp-sa-pubsub.iam.gserviceaccount.com"
echo "SERVICE_URL=$SERVICE_URL"
gcloud pubsub topics list --project=$PROJECT_ID --format="value(name)"
gcloud pubsub subscriptions list --project=$PROJECT_ID --format="value(name)"
gcloud iam service-accounts describe $NOTIFY_SA --format="value(email)"
gcloud run services describe $SERVICE --region $REGION --format='value(status.traffic[].revisionName,status.traffic[].percent,status.traffic[].tag)'
```

Esperado: `SERVICE_URL=https://edupay-4ibsdri7ta-uc.a.run.app` (sin diagonal final), ningún tema ni suscripción de este flujo
todavía, la cuenta de servicio existente y `edupay-notify-e3522e` al 100 %. Las variables viven solo en esa sesión de Cloud
Shell: si se reabre, repetir este bloque.

## 2. Temas (ESCRIBE EN PRODUCCIÓN: crea dos temas; no llama a EduPay)

```bash
gcloud pubsub topics create $TOPIC --project=$PROJECT_ID
gcloud pubsub topics create $DLQ_TOPIC --project=$PROJECT_ID
gcloud pubsub topics list --project=$PROJECT_ID --format="value(name)"
```

Esperado: los dos temas en la lista. El tema `edupay-dashboard-cambios` es al que publicarán los triggers del Dashboard;
hasta que su cuenta tenga `roles/pubsub.publisher` (bloque 7), nadie puede publicar en él.

## 3. Permiso del agente de Pub/Sub para los mensajes muertos (ESCRIBE EN PRODUCCIÓN)

```bash
gcloud pubsub topics add-iam-policy-binding $DLQ_TOPIC --project=$PROJECT_ID \
  --member="serviceAccount:${PUBSUB_AGENT}" --role="roles/pubsub.publisher"
gcloud pubsub topics get-iam-policy $DLQ_TOPIC --project=$PROJECT_ID
```

[NO VERIFICADO] Si el comando dice que la cuenta `${PUBSUB_AGENT}` no existe, el agente de servicio de Pub/Sub aún no se
ha creado en el proyecto; se crea con `gcloud beta services identity create --service=pubsub.googleapis.com
--project=$PROJECT_ID` y se repite el bloque.

[NO VERIFICADO] Para firmar el token con `edupay-notify-push`, el agente puede necesitar
`roles/iam.serviceAccountTokenCreator` sobre esa cuenta. En proyectos creados después de abril de 2021 suele no hacer
falta. Solo si la entrega falla con un error de permiso al firmar (ver el bloque 6):

```bash
gcloud iam service-accounts add-iam-policy-binding $NOTIFY_SA \
  --member="serviceAccount:${PUBSUB_AGENT}" --role="roles/iam.serviceAccountTokenCreator"
```

## 4. Suscripción push con OIDC y mensajes muertos (ESCRIBE EN PRODUCCIÓN)

```bash
gcloud pubsub subscriptions create $SUB --project=$PROJECT_ID --topic=$TOPIC \
  --push-endpoint="${SERVICE_URL}/api/internal/bridge/notify" \
  --push-auth-service-account="${NOTIFY_SA}" \
  --push-auth-token-audience="${SERVICE_URL}" \
  --ack-deadline=60 \
  --min-retry-delay=10s --max-retry-delay=600s \
  --dead-letter-topic="projects/${PROJECT_ID}/topics/${DLQ_TOPIC}" --max-delivery-attempts=10 \
  --expiration-period=never

gcloud pubsub subscriptions add-iam-policy-binding $SUB --project=$PROJECT_ID \
  --member="serviceAccount:${PUBSUB_AGENT}" --role="roles/pubsub.subscriber"

# Suscripción de lectura para poder inspeccionar los mensajes muertos (pull, sin push).
gcloud pubsub subscriptions create ${DLQ_TOPIC}-lectura --project=$PROJECT_ID --topic=$DLQ_TOPIC \
  --expiration-period=never
```

Por qué cada valor:

- Audiencia = URL base del servicio, la misma de `EDUPAY_NOTIFY_AUDIENCE`; correo = el de `EDUPAY_NOTIFY_ALLOWED_EMAILS`.
- `--ack-deadline=60` debe ser mayor que la espera del candado (20 s) más la corrida.
- Reintentos de 10 s a 600 s y hasta 10 intentos: cubren la caché de 60 s del puente (EduPay responde 503 si la foto es
  anterior al aviso).
- `--expiration-period=never`: [NO VERIFICADO] por defecto una suscripción sin actividad por 31 días se elimina sola;
  si los cambios del Dashboard fueran poco frecuentes, el respaldo del Scheduler seguiría funcionando pero el aviso por
  evento se perdería sin que nadie lo note.

[NO VERIFICADO] Los nombres exactos de las banderas de reintento, mensajes muertos y expiración en la versión de `gcloud`
de Cloud Shell. Si alguna falla, ver `gcloud pubsub subscriptions create --help`.

Verificación (SOLO LECTURA):

```bash
gcloud pubsub subscriptions describe $SUB --project=$PROJECT_ID \
  --format="yaml(pushConfig,deadLetterPolicy,retryPolicy,ackDeadlineSeconds,expirationPolicy)"
```

Esperado: `pushEndpoint` con la ruta `/api/internal/bridge/notify`, `oidcToken` con `edupay-notify-push` y la audiencia
base, `maxDeliveryAttempts: 10` y la política de expiración sin plazo.

## 5. Pruebas sin el Dashboard (publican en el tema; cada una con su "Autorizo...")

### 5a. Escuela desconocida: prueba la cadena completa sin sincronizar nada

EduPay responde 204 a una clave que no conoce, y Pub/Sub lo toma como entregado. No corre ningún apply.

```bash
gcloud pubsub topics publish $TOPIC --project=$PROJECT_ID --message='{"idEscuela":"escuela-inexistente-prueba"}'
sleep 20
gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"${SERVICE}\" AND httpRequest.requestUrl:\"/api/internal/bridge/notify\" AND httpRequest.requestMethod=\"POST\"" \
  --project=$PROJECT_ID --freshness=10m --limit=5 --format="table(timestamp,httpRequest.status,httpRequest.userAgent)"
```

Esperado: una línea `204` reciente cuyo agente de usuario es de Google (no `curl` ni `Google-Cloud-Scheduler`). Un `401`
es token rechazado (revisar el bloque 3, audiencia y correo permitido); un `403` o `404`, endpoint apagado o ruta mal escrita.

### 5b. Escuela real: una sincronización real (apply) por la vía del evento

Es el mismo apply que hace el Scheduler, con los mismos topes de seguridad. Antes, correr el simulacro del Job
(bloque 7 de [SINCRONIZACION-IMAGEN-COMANDOS.md](SINCRONIZACION-IMAGEN-COMANDOS.md)): con todo en 0, la corrida solo
deja su fila de auditoría.

```bash
export ID_ESCUELA='<pegar la clave copiada como texto, no transcrita de una captura>'
gcloud pubsub topics publish $TOPIC --project=$PROJECT_ID --message="{\"idEscuela\":\"${ID_ESCUELA}\"}"
sleep 30
gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"${SERVICE}\" AND httpRequest.requestUrl:\"/api/internal/bridge/notify\" AND httpRequest.requestMethod=\"POST\"" \
  --project=$PROJECT_ID --freshness=10m --limit=6 --format="table(timestamp,httpRequest.status,httpRequest.userAgent)"
```

Esperado: un `200` del agente de Google. **Un `503` seguido de un `200` unos segundos después es normal**: EduPay responde 503
si la foto del puente (caché de 60 s) es anterior al aviso, y Pub/Sub reintenta. Un `204` aquí significa que la clave no
coincide con `firebase_id_escuela` (confirmarla con una consulta SQL de igualdad, no a ojo). Después, en la consola SQL:

```sql
SELECT action, created_at FROM audit_log
WHERE action IN ('firebase_bridge.sync', 'firebase_bridge.sync_aborted')
ORDER BY created_at DESC LIMIT 5;
```

## 6. Si la entrega falla (SOLO LECTURA)

```bash
# Mensajes muertos (tras 10 intentos fallidos). No los consume si se usa --auto-ack=false.
gcloud pubsub subscriptions pull ${DLQ_TOPIC}-lectura --project=$PROJECT_ID --limit=5 --auto-ack=false
# Errores de entrega de la suscripción.
gcloud logging read "resource.type=\"pubsub_subscription\" AND resource.labels.subscription_id=\"${SUB}\" AND severity>=WARNING" \
  --project=$PROJECT_ID --freshness=30m --limit=10 --format="value(timestamp,textPayload,jsonPayload)"
```

## 7. Permiso para el Dashboard (Fase I; ESCRIBE EN PRODUCCIÓN; espera la cuenta del Dashboard)

Solo cuando el Dashboard confirme la cuenta de servicio de sus triggers de Firestore (hoy: "se la enviamos cuando la
confirmemos en la consola"). Región de Firestore: `nam5`; los triggers se desplegarán en `us-central1`.

```bash
export DASHBOARD_FUNCTION_SA='<cuenta de servicio de los triggers, tal como la manden>'
gcloud pubsub topics add-iam-policy-binding $TOPIC --project=$PROJECT_ID \
  --member="serviceAccount:${DASHBOARD_FUNCTION_SA}" --role="roles/pubsub.publisher"
gcloud pubsub topics get-iam-policy $TOPIC --project=$PROJECT_ID
```

Después, avisar al Dashboard que ya tienen el tema, la suscripción y el endpoint; ellos encienden `EDUPAY_AVISO_ACTIVO`.
El respaldo del Scheduler sigue corriendo cada 15 minutos.

## 8. Reversa (NO pegar junto con el avance)

Solo si algo falla. Los avisos que llegaran sin suscripción se perderían; el Scheduler cubre ese hueco. Orden: primero la
suscripción, luego los temas (borrar recursos recién creados y vacíos; pedir autorización otra vez):

```bash
gcloud pubsub subscriptions delete $SUB --project=$PROJECT_ID
gcloud pubsub subscriptions delete ${DLQ_TOPIC}-lectura --project=$PROJECT_ID
gcloud pubsub topics delete $TOPIC --project=$PROJECT_ID
gcloud pubsub topics delete $DLQ_TOPIC --project=$PROJECT_ID
```

Para dejar de recibir avisos sin borrar nada: `gcloud pubsub subscriptions delete $SUB` es suficiente, y los temas quedan.
