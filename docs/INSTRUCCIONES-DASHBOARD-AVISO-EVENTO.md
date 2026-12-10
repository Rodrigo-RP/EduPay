# Instrucciones para el repo del Dashboard: avisar a EduPay por evento

Para quien implemente esto en `Dashboard-Refereence` (repo aparte; EduPay no lo modifica). Contexto y lado EduPay en
[SINCRONIZACION-DASHBOARD.md](SINCRONIZACION-DASHBOARD.md). Lo que el Dashboard aporta es una sola cosa: **publicar un
aviso sin datos cuando cambia algo que el puente lee**. EduPay hace el resto (valida, lee la foto autenticada y sincroniza).

Los puntos marcados [NO VERIFICADO] no se comprobaron contra documentación oficial ni contra Google real.

## Lo que se leyó del repo (referencia, sin cambios)

- `functions/puenteEduPay.js` lee las colecciones `usuarios` y `bajas` (con `select()` sobre `CAMPOS_USUARIO`) y
  `escuelas/{id}.registroSep`. Cache en memoria de 60 s. Exporta `CAMPOS_USUARIO`.
- La lista de escuelas habilitadas sale del parámetro `EDUPAY_ESCUELAS` (hoy solo JFR). Está definido dentro de
  `puenteEduPay.js` y no se exporta.
- No hay triggers de Firestore ni `@google-cloud/pubsub` en el repo. Sí está `google-auth-library`.
- Reglas del repo: trabajo en la rama `edupay`; funciones solo con `firebase deploy --only functions:<nombre>`, nunca
  `npm run deploy`; pruebas como `node functions/<archivo>.test.js` revisando el código de salida.

## Contrato con EduPay (no cambiar)

- Tema de Pub/Sub: `edupay-dashboard-cambios` en el proyecto `edupay-514413`.
- Cuerpo del mensaje: exactamente `{"idEscuela":"<id>"}`. Nada más. Nunca nombres, teléfonos, CURP ni datos de personas.
- `idEscuela` debe cumplir `^[A-Za-z0-9_-]{1,64}$` y ser el mismo que EduPay guarda en `tenants.firebase_id_escuela`.
- EduPay confirma (no reintenta) los avisos mal formados o de escuelas desconocidas, así que un `idEscuela` equivocado
  se pierde en silencio: cuidar el valor.

## Cambios a implementar

### 1. `functions/puenteEduPay.js`: exportar la lista de escuelas

Agregar `ESCUELAS_PERMITIDAS` a `module.exports`. No volver a declarar `defineString("EDUPAY_ESCUELAS")` en otro archivo
[NO VERIFICADO: el CLI podría rechazar un parámetro declarado dos veces].

### 2. `functions/avisoEduPay.js` (archivo nuevo)

Piezas, cada una pura y probable por separado:

- `valorComparable(v)`: normaliza para comparar (Timestamp de Firestore con `toMillis()`, `Date` con `getTime()`,
  objetos y arreglos con JSON de claves ordenadas).
- `cambioRelevante(antes, despues)`: `true` si algún campo de `CAMPOS_USUARIO` difiere entre `antes` y `despues`
  (un documento creado o borrado cuenta como cambio). Los demás campos del documento no cuentan: el Dashboard escribe
  muchas cosas en `usuarios` que el puente no lee.
- `escuelasAfectadas(antes, despues, habilitadas)`: conjunto de `idEscuela` de `antes` y de `despues` que estén en las
  escuelas habilitadas. Si una persona cambia de escuela, se avisa a las dos.
- `publicarAviso(idEscuela)`: publica por REST con `google-auth-library`, sin dependencia nueva:

  ```js
  const { GoogleAuth } = require("google-auth-library");
  const auth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/pubsub"] });
  async function publicarAviso(idEscuela) {
    const client = await auth.getClient();
    await client.request({
      url: "https://pubsub.googleapis.com/v1/projects/edupay-514413/topics/edupay-dashboard-cambios:publish",
      method: "POST",
      data: { messages: [{ data: Buffer.from(JSON.stringify({ idEscuela })).toString("base64") }] },
    });
  }
  ```

  Si se prefiere `@google-cloud/pubsub`, es una dependencia nueva: decidirlo explícitamente.
- Triggers, de `firebase-functions/v2/firestore` (`onDocumentWritten`):
  - `usuarios/{id}` y `bajas/{id}`: `cambioRelevante` y, si procede, `publicarAviso` por cada escuela afectada.
  - `escuelas/{id}`: avisar solo si cambió `registroSep` y el id de la escuela está habilitado.
  - Región: la misma de la base de Firestore [NO VERIFICADO: confirmar cuál es].

Reglas de comportamiento:

- **Sin debounce dentro de la función.** Omitir un aviso podría omitir justo el último de una ráfaga. EduPay junta las
  ráfagas (una corrida extra cubre todos los avisos que llegaron durante otra).
- **Un fallo al publicar no debe romper nada del Dashboard.** Capturar el error, registrarlo con `console.error` y
  terminar. El respaldo de EduPay (cada 15 min) cubre el hueco. No relanzar el error para no activar reintentos de la
  función que multipliquen escrituras.
- No registrar datos personales en los logs; solo `idEscuela` y la colección.
- Variables opcionales con `defineString` y valor por defecto: `EDUPAY_PUBSUB_PROYECTO` (`edupay-514413`) y
  `EDUPAY_PUBSUB_TEMA` (`edupay-dashboard-cambios`). Un interruptor `EDUPAY_AVISO_ACTIVO` (por defecto `false`) permite
  desplegar la función apagada.

### 3. `functions/index.js`

Exportar el trigger o los triggers nuevos. Tras cualquier fusión, comprobar que siguen todas las exportaciones
(`puenteEduPayLectura`, `edupayElegibilidad`, `edupayAcceso`, `generarComentarioFicha` y las de `master`), porque este
archivo es el que suele chocar.

### 4. Baja por Auth (opcional)

`inhabilitarUsuario` solo toca Firebase Auth y no escribe en Firestore: ningún trigger de Firestore la ve. Para que esa
baja llegue en segundos y no al respaldo de 15 min, llamar a `publicarAviso(idEscuela)` desde esa función después de
deshabilitar la cuenta. Es un cambio pequeño; decidir si vale la pena.

### 5. Pruebas: `functions/avisoEduPay.test.js`

Estilo del repo: `node functions/avisoEduPay.test.js`, con código de salida distinto de cero si algo falla. Cubrir al menos:

- No avisa cuando solo cambian campos que no están en `CAMPOS_USUARIO` (por ejemplo un contador o una marca de acceso).
- Avisa cuando cambia cada campo relevante (`rol`, `idEscuela`, `grado`, `grupo`, `phone`, `idEstudiantes`, etc.).
- Timestamps iguales no cuentan como cambio; distintos sí.
- Documento creado y documento borrado cuentan como cambio.
- Cambio de escuela avisa a las dos escuelas; una escuela no habilitada no avisa.
- `registroSep` en `escuelas` avisa; otros campos de `escuelas` no.
- El cuerpo publicado es exactamente `{"idEscuela":"..."}` y no contiene otros campos.
- Un fallo al publicar no lanza.
- Con `EDUPAY_AVISO_ACTIVO` en `false` no se publica.

### 6. `CLAUDE.md`

Agregar una nota en la sección del puente: qué dispara el aviso, que el cuerpo es solo `{idEscuela}`, el tema, las
variables nuevas y que el despliegue es `--only functions:<nombre>`.

## Despliegue y permisos (no se hace desde este documento)

- Desplegar con `firebase deploy --only functions:<nombre del trigger>`; primero apagado (`EDUPAY_AVISO_ACTIVO=false`),
  encender solo cuando EduPay ya tenga el tema, la suscripción y el endpoint encendido (ver
  [SINCRONIZACION-DASHBOARD-COMANDOS.md](SINCRONIZACION-DASHBOARD-COMANDOS.md), Fase I).
- La cuenta de servicio con la que corre el trigger necesita `roles/pubsub.publisher` sobre el tema de `edupay-514413`.
  Con funciones v2 suele ser la cuenta de cómputo por defecto del proyecto del Dashboard [NO VERIFICADO]; su correo se
  obtiene de la consola de Cloud Run o de Firebase.
- Antes de encender, confirmar que `puenteEduPayLectura` desplegado incluye lo que `CLAUDE.md` marca como "SIN
  desplegar" (CURP, ficha del alumno, bajas del personal): EduPay lee lo que el puente despliegue entregue.

## Qué no cubre

- Borrados definitivos de documentos: el trigger los ve como cambio, pero EduPay nunca actúa por ausencia, solo ante
  `estado: "baja"` explícito.
- Cambios en Auth distintos de deshabilitar (correo, eliminación de cuenta): no escriben en estas colecciones.
- Las cuentas deshabilitadas en Auth sin pasar por `inhabilitarUsuario` entran por el respaldo de 15 minutos.

## Prueba de punta a punta (cuando EduPay esté listo)

1. Con datos ficticios en una escuela de prueba habilitada, cambiar el grupo de un alumno ficticio.
2. Verificar en los logs del trigger que se publicó un aviso (solo `idEscuela`).
3. En EduPay, ver la fila de auditoría `firebase_bridge.sync` reciente y el estado `al_dia` en `/api/admin/sync-status`.
4. Cambiar un campo irrelevante (uno fuera de `CAMPOS_USUARIO`) y comprobar que no se publica nada.
