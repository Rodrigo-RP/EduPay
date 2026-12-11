# Sincronización Dashboard a EduPay por evento

Estado: lado EduPay construido y probado en local; apagado por defecto. Nada de Google Cloud ni del Dashboard está
hecho. Los comandos de este documento son una guía y no se han ejecutado: los que dependen de la versión de `gcloud`
están marcados [NO VERIFICADO] y deben validarse con `gcloud ... --help` antes de usarse.

## Qué problema resuelve

Hoy la sincronización se corre a mano (`server/scripts/sync-firebase-bridge.ts --apply`). Mientras nadie la corre, EduPay
tiene alumnos, familias y personal desactualizados y se pueden generar cargos con datos erróneos. Este diseño hace que
el cambio en el Dashboard llegue a EduPay en segundos, sin intervención humana, y que si algo falla se vea y se pueda
bloquear la generación de cargos.

## Arquitectura

```
Dashboard (Firestore)
  trigger onWrite  --->  Pub/Sub topic "edupay-dashboard-cambios"  --->  suscripción push (OIDC)
                                                                              |
Cloud Scheduler (respaldo cada 15 min, OIDC) -------------------------------->|
                                                                              v
                                          POST /api/internal/bridge/notify  (EduPay, Cloud Run)
                                              1. verifica token OIDC de Google (audiencia + cuenta de servicio)
                                              2. extrae idEscuela del aviso (no trae datos)
                                              3. espera hasta 20 s el candado por escuela
                                              4. lee la foto autenticada del puente (puenteEduPayLectura)
                                              5. runFirebaseSync(apply, allowMassChanges=false)
                                              6. publica aviso realtime a los navegadores de esa escuela
```

Principios:

- El aviso no lleva datos, solo `{ "idEscuela": "..." }`. Los datos salen siempre de la función autenticada del puente,
  así que un aviso falso (aunque pasara la autenticación) no puede inyectar información.
- Avisos que llegan mientras hay una corrida en curso se juntan en una sola corrida extra (coalescer), no se encolan N.
- Pub/Sub reintenta todo lo que no sea 2xx. Por eso el endpoint confirma (204/200) lo que reintentar no arreglaría
  (aviso mal formado, escuela desconocida, límites de seguridad superados) y responde 503 solo cuando reintentar sí sirve.
- El puente guarda su respuesta 60 s en memoria. Para no perder un cambio por esa caché, si el aviso viene de Pub/Sub
  (`message.publishTime`) y el `generadoEn` de la foto es anterior, EduPay responde 503 con `Retry-After` y Pub/Sub
  reintenta cuando la caché ya venció. El respaldo del Scheduler no trae hora y no hace esta comprobación.
- Nunca se usa `--allow-mass-changes` por esta vía. Si una corrida excede los límites (más de max(5, 10 %) bajas de
  alumnos o más de max(2, 20 %) desactivaciones de usuarios), no escribe nada, registra `[sync:abortado]` y guarda una
  fila de auditoría `firebase_bridge.sync_aborted`; una persona decide.

## Códigos de respuesta del endpoint

| Código | Significado | Pub/Sub |
|---|---|---|
| 200 `{ok, aplicado}` | Sincronizó | confirma |
| 200 `{abortado:true}` | Límites de seguridad; no se escribió nada | confirma |
| 204 | Aviso mal formado o escuela desconocida | confirma |
| 401 | Token ausente o no válido (firma, audiencia, emisor, correo, expiración) | reintenta y cae a dead-letter |
| 404 | Función apagada (`EDUPAY_NOTIFY_ENABLED` distinto de `true`) | reintenta |
| 503 + `Retry-After` | Candado ocupado más de 20 s, puente caído, base caída, configuración incompleta o foto del puente anterior al aviso | reintenta |
| 500 | Error inesperado | reintenta |

## Variables de entorno de EduPay (Cloud Run)

| Variable | Obligatoria | Valor |
|---|---|---|
| `EDUPAY_NOTIFY_ENABLED` | sí, para encender | `true` |
| `EDUPAY_NOTIFY_AUDIENCE` | sí | URL base https del servicio, sin ruta ni parámetros ni diagonal final: `https://<URL-del-servicio>` |
| `EDUPAY_NOTIFY_ALLOWED_EMAILS` | sí | Cuentas de servicio autorizadas, separadas por coma (la de la suscripción push y la del Scheduler) |
| `SYNC_STALE_MINUTES` | no | Minutos sin sincronizar para mostrar el aviso de datos desactualizados. 60 por defecto |
| `SYNC_BLOCK_STALE_MINUTES` | no | Si se define, bloquea la generación masiva de cargos cuando la última sincronización exitosa es más vieja que esto o la última corrida fue abortada. Sin definir no bloquea |

Ninguna es secreto: no hay credenciales nuevas. Las variables del puente (URL de la función, cuenta para el ID token)
ya existen para el Job `edupay-sync-puente`.

La audiencia es la URL base del servicio y debe coincidir carácter por carácter con la configurada en la suscripción y
en el Scheduler. Se usa la URL base y no la del endpoint porque, si el servicio es privado, Cloud Run valida primero el
mismo token con la URL del servicio como audiencia; la aplicación vuelve a validarlo (audiencia, correo, firma).
[NO VERIFICADO contra Cloud Run real: confirmar en la prueba del paso 5 del orden de puesta en marcha.]

## Indicador de frescura y bloqueo

- `GET /api/admin/sync-status` (requiere permiso de lectura de cargos y escuela del token) devuelve
  `estado: al_dia | desactualizado | abortado | sin_datos` y las marcas de tiempo, calculado desde `audit_log`.
- La pantalla de Cargos muestra un aviso ámbar cuando el estado es `abortado` o `desactualizado`.
- Bloqueo opcional: con `SYNC_BLOCK_STALE_MINUTES` definido, `POST /api/charges/generate` (no simulación) responde 409
  con `code: "SYNC_STALE"`. Sin la variable no cambia nada.
- Limitación conocida: el bloqueo no cubre `POST /api/charges/desde-catalogo` ni el extraordinario. Pendiente decidir si
  deben cubrirse.

## Pasos de Google Cloud (pendientes; cada uno es una acción en producción)

Los comandos listos para pegar en Cloud Shell, con su verificación de solo lectura y su reversa, están en
[SINCRONIZACION-DASHBOARD-COMANDOS.md](SINCRONIZACION-DASHBOARD-COMANDOS.md). Están preparados, no ejecutados. Cada
bloque que escribe en producción requiere el "Autorizo..." de Karla y, donde aplica, un respaldo previo.

Resumen: habilitar Pub/Sub y Scheduler, crear tema y tema de mensajes muertos, cuenta de servicio y permisos, variables
en una revisión sin tráfico, suscripción push con OIDC, respaldo con Scheduler (creado en pausa) y alertas.

## Instrucciones para el Dashboard

El Dashboard se implementa en su propio repo (`Dashboard-Refereence`), por separado. La guía completa, con el contrato
del aviso, las funciones a escribir, las pruebas y los permisos, está en
[INSTRUCCIONES-DASHBOARD-AVISO-EVENTO.md](INSTRUCCIONES-DASHBOARD-AVISO-EVENTO.md). Resumen: un trigger de Firestore
sobre `usuarios`, `bajas` y `escuelas` que publica `{"idEscuela": "..."}` en el tema solo cuando cambia un campo que el
puente lee, sin datos y sin debounce (EduPay junta las ráfagas).

## Orden de puesta en marcha

1. Revisión manual del `--apply` pendiente. Los registros del Job muestran aplicaciones manuales el 17-nov (carga
   inicial), el 23-nov y el 3-dic-2026; el simulacro del 10-dic solo trae 2 actualizaciones de alumnos, así que no hay
   un rezago grande. Aun así, el último aplicado manual antes de encender el aviso se hace con simulacro revisado y
   respaldo, para que la primera corrida automática parta de cero pendientes.
   `server/scripts/sync-firebase-bridge.ts --tenant=<id> --apply --confirm-tenant=<id>`
2. Actualizar la imagen del Job `edupay-sync-puente` a la de la fase 6 y correr su simulacro.
3. Desplegar EduPay con el endpoint apagado (comportamiento actual) y confirmar que `/api/internal/bridge/notify`
   responde 404.
4. Crear los recursos de Google Cloud (pasos 1 a 6) y encender con las variables.
5. Probar con un aviso del Scheduler (ejecución manual) y verificar la fila `firebase_bridge.sync` en auditoría y la
   respuesta de `/api/admin/sync-status`.
6. Publicar la función del Dashboard.
7. Decidir si se activa `SYNC_BLOCK_STALE_MINUTES` (recomendado después de una semana estable).

## Verificado y no verificado

Verificado en local: verificación de token OIDC (firma, emisor, audiencia, expiración, correo, rotación de llaves),
validación del aviso, códigos de respuesta, coalescer, espera de candado, frescura y bloqueo, filtro por escuela y rol
del estado, exclusión del aviso interno del difusor realtime. Pruebas: `server/safety-tests/bridge-notify.test.ts`.

No verificado: nada contra Google real (Pub/Sub no confirmado como habilitado, permisos entre proyectos, firma real de
tokens), costo de lecturas de Firestore por corrida, pruebas con base de datos real (solo corren en CI) y todo el lado
del Dashboard.
