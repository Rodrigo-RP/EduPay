# Comandos de Cloud Shell: Pub/Sub para el aviso por evento del Dashboard

Estado: **ejecutados el 14-dic-2026**, salvo lo que depende de un administrador de IAM (bloques 3 y 7). Son las Fases B
(temas), C (mensajes muertos) y F (suscripción push) de [SINCRONIZACION-DASHBOARD-COMANDOS.md](SINCRONIZACION-DASHBOARD-COMANDOS.md), ajustadas al estado real de producción:

- La API de Pub/Sub **ya está habilitada**; la de Cloud Scheduler también.
- La cuenta de servicio `edupay-notify-push` **ya existe** (se creó el 11-dic). No se vuelve a crear.
- El endpoint `POST /api/internal/bridge/notify` **ya está encendido** en `edupay-notify-e3522e` (100 % del tráfico), y el
  Scheduler `edupay-sync-respaldo` ya llama cada 15 minutos. El servicio es público; la aplicación valida el token OIDC.
- Falta, del lado del Dashboard, la función de aviso (apagada) y la cuenta de servicio de sus triggers (Fase I).
- Hecho el 14-dic-2026: temas (bloque 2), suscripción push y de lectura de mensajes muertos (bloque 4) y pruebas 5a y 5b.
  La entrega por evento quedó verificada de punta a punta (token OIDC incluido) sin conceder permisos adicionales.
- Pendiente de un administrador de IAM: los permisos del bloque 3 (desvío de mensajes muertos) y, cuando el Dashboard mande
  su cuenta, el del bloque 7. La cuenta de Karla tiene `roles/editor` y `roles/run.developer`: puede crear recursos, pero no
  modificar políticas de IAM.
- El Scheduler `edupay-sync-respaldo` estaba en `PAUSED` del 11 al 14-dic (sin filas de auditoría en ese lapso; no se sabe
  quién lo pausó). Se reanudó el 14-dic y se comprobó con llamadas `200` de `Google-Cloud-Scheduler` a las 21:15 y 21:30 UTC
  y la fila `firebase_bridge.sync` de las 21:15:07 UTC.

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

## 3. Permisos de IAM para los mensajes muertos (LOS CORRE UN ADMINISTRADOR DE IAM; ESCRIBE EN PRODUCCIÓN)

Estado: **pendiente**. El 14-dic-2026 el intento de Karla falló con `PERMISSION_DENIED` en `pubsub.topics.getIamPolicy`: su
cuenta tiene `roles/editor` y `roles/run.developer`, que no permiten modificar políticas de IAM. No se cambió nada.

Sin estos permisos la entrega push y los reintentos funcionan (lo comprobaron 5a y 5b). [NO VERIFICADO] Un mensaje que agote
sus 10 intentos no se desvía al tema de mensajes muertos.

Rol necesario: Propietario del proyecto o, como mínimo [NO VERIFICADO], Administrador de Pub/Sub y Administrador de cuentas
de servicio. Requiere que la suscripción `edupay-dashboard-push` ya exista (bloque 4).

Parámetros: proyecto `edupay-514413`; número de proyecto `228900619723`; agente de Pub/Sub (el que recibe los permisos)
`service-228900619723@gcp-sa-pubsub.iam.gserviceaccount.com`; tema de mensajes muertos `edupay-dashboard-cambios-muertos`;
suscripción `edupay-dashboard-push`.

Paso 0, solo si el paso 1 dice que la cuenta del agente no existe:

```bash
gcloud beta services identity create --service=pubsub.googleapis.com --project=edupay-514413
```

Paso 1, el agente publica los mensajes fallidos en el tema de mensajes muertos:

```bash
gcloud pubsub topics add-iam-policy-binding edupay-dashboard-cambios-muertos \
  --project=edupay-514413 \
  --member="serviceAccount:service-228900619723@gcp-sa-pubsub.iam.gserviceaccount.com" \
  --role="roles/pubsub.publisher"
```

Paso 2, el agente lee de la suscripción para poder desviar los fallidos:

```bash
gcloud pubsub subscriptions add-iam-policy-binding edupay-dashboard-push \
  --project=edupay-514413 \
  --member="serviceAccount:service-228900619723@gcp-sa-pubsub.iam.gserviceaccount.com" \
  --role="roles/pubsub.subscriber"
```

Verificación (solo lectura; la corre el administrador, porque Karla no puede leer estas políticas):

```bash
gcloud pubsub topics get-iam-policy edupay-dashboard-cambios-muertos --project=edupay-514413
gcloud pubsub subscriptions get-iam-policy edupay-dashboard-push --project=edupay-514413
```

No conceder `roles/iam.serviceAccountTokenCreator` sobre `edupay-notify-push`: la prueba 5a (14-dic-2026) demostró que el
agente de Pub/Sub firma el token sin él.

## 4. Suscripción push con OIDC y mensajes muertos (ESCRIBE EN PRODUCCIÓN; EJECUTADO el 14-dic-2026)

Requiere las variables del bloque 1 en la misma sesión: con las variables vacías los comandos fallan sin crear nada
(`SUBSCRIPTION: Must be specified`). Los permisos de IAM de este paso los da un administrador (bloque 3).

```bash
gcloud pubsub subscriptions create $SUB --project=$PROJECT_ID --topic=$TOPIC \
  --push-endpoint="${SERVICE_URL}/api/internal/bridge/notify" \
  --push-auth-service-account="${NOTIFY_SA}" \
  --push-auth-token-audience="${SERVICE_URL}" \
  --ack-deadline=60 \
  --min-retry-delay=10s --max-retry-delay=600s \
  --dead-letter-topic="projects/${PROJECT_ID}/topics/${DLQ_TOPIC}" --max-delivery-attempts=10 \
  --expiration-period=never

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

Las banderas fueron aceptadas por `gcloud` en Cloud Shell el 14-dic-2026 (la creación terminó sin error con el rol Editor;
el `actAs` sobre `edupay-notify-push` no fue obstáculo).

Verificación (SOLO LECTURA):

```bash
gcloud pubsub subscriptions describe $SUB --project=$PROJECT_ID \
  --format="yaml(pushConfig,deadLetterPolicy,retryPolicy,ackDeadlineSeconds,expirationPolicy)"
```

Resultado del 14-dic-2026: `pushEndpoint` con la ruta `/api/internal/bridge/notify`, `oidcToken` con `edupay-notify-push` y
la audiencia base, `ackDeadlineSeconds: 60`, `maxDeliveryAttempts: 10` con el tema de mensajes muertos, `minimumBackoff: 10s`,
`maximumBackoff: 600s` y `expirationPolicy: {}`.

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
es token rechazado (revisar la audiencia, el correo permitido y, si fuera un error de firma, el permiso del bloque 3); un `403` o `404`, endpoint apagado o ruta mal escrita.

Resultado del 14-dic-2026 (20:43 UTC): `204` de `APIs-Google`. Confirma la entrega push y el token OIDC aceptado. Un `204` no
distingue una escuela desconocida de un mensaje mal formado; eso lo confirma 5b.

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

Resultado del 14-dic-2026 (20:50 UTC): `200` a la primera de `APIs-Google` y fila `firebase_bridge.sync` a las 20:50:19 UTC,
con todos los conteos de cambios en 0 y `generadoEn` posterior al aviso. El caso del `503` con reintento no se ejercitó.
La clave de la escuela se obtuvo del cuerpo del Scheduler, sin transcribirla:

```bash
export ID_ESCUELA=$(gcloud scheduler jobs describe edupay-sync-respaldo --location=us-central1 --format='value(httpTarget.body)' | base64 -d | sed -E 's/.*"idEscuela":"([^"]+)".*/\1/')
echo "longitud=${#ID_ESCUELA}"   # esperado: 20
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

Esta operación también la corre un administrador de IAM (rol y datos en el bloque 3): la cuenta de Karla no puede modificar
la política del tema. [NO VERIFICADO] Si la cuenta del Dashboard pertenece a otro proyecto u otra organización, una política
de la organización podría impedir añadirla.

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

Los permisos del bloque 3, si se concedieron, los quita un administrador con los mismos parámetros:

```bash
gcloud pubsub topics remove-iam-policy-binding edupay-dashboard-cambios-muertos \
  --project=edupay-514413 \
  --member="serviceAccount:service-228900619723@gcp-sa-pubsub.iam.gserviceaccount.com" \
  --role="roles/pubsub.publisher"
gcloud pubsub subscriptions remove-iam-policy-binding edupay-dashboard-push \
  --project=edupay-514413 \
  --member="serviceAccount:service-228900619723@gcp-sa-pubsub.iam.gserviceaccount.com" \
  --role="roles/pubsub.subscriber"
```
