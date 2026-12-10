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
| 503 + `Retry-After` | Candado ocupado más de 20 s, puente caído, base caída o configuración incompleta | reintenta |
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
en el Scheduler. Se usa la URL base y no la del endpoint porque, con el servicio privado, Cloud Run valida primero el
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

## Instrucciones para el Dashboard (repo `Dashboard-Refereence`, no revisado)

Agregar una Cloud Function de Firestore que publique el aviso. Esbozo [NO VERIFICADO: depende de la versión de
`firebase-functions` y de las colecciones reales del Dashboard]:

```js
const { PubSub } = require("@google-cloud/pubsub");
const { onDocumentWritten } = require("firebase-functions/v2/firestore");

const pubsub = new PubSub({ projectId: "edupay-514413" });
const TOPIC = "edupay-dashboard-cambios";

// Solo avisar si cambió un campo que el puente realmente lee (lista a definir con el código de puenteEduPayLectura).
exports.avisarEduPay = onDocumentWritten("<ruta-del-documento>", async (event) => {
  const antes = event.data?.before?.data() ?? null;
  const despues = event.data?.after?.data() ?? null;
  if (!cambioRelevante(antes, despues)) return;
  const idEscuela = "<clave de la escuela del documento>";
  await pubsub.topic(TOPIC).publishMessage({ json: { idEscuela } });
});
```

Requisitos:

- Publicar solo `{ "idEscuela": "..." }`. Nunca nombres, teléfonos, CURP ni datos de alumnos o familias.
- Filtrar por campos relevantes para no avisar por cada escritura irrelevante. El coalescer de EduPay absorbe ráfagas,
  pero cada aviso cuesta una lectura de la foto del puente.
- Si se hacen escrituras masivas en el Dashboard, conviene agrupar (un aviso por escuela por ventana de segundos).
- La cuenta de servicio de la función necesita `roles/pubsub.publisher` sobre el tema de `edupay-514413`.

## Orden de puesta en marcha

1. Revisión manual del primer `--apply`. Nunca se ha corrido tras la carga del 17-nov-2026: hay rezago acumulado
   (candidatos de personal, actualizaciones de alumnos, conflictos de teléfono). Correr primero el dry-run, revisar el
   informe y aplicarlo a mano una vez, con respaldo, para que el primer aplicado automático no sea el grande.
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
