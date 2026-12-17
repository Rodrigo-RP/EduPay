# Fase 2 de la ruta a producción: validación de entradas

Fecha: 17-dic-2026. Código medido: commit `8ba1a44` más los cambios sin commit de `qa/` de la fase 1. Todo corrió contra la base desechable `edupay_ci` con datos ficticios; no se tocó producción, Stripe ni ningún servicio externo.

Este documento no corrige nada. Mide, ordena los huecos por gravedad y deja las decisiones para Karla.

## 1. Resultado en una página

- **No hay inyección de SQL.** Las 7 rutas que interpolan texto en una consulta se revisaron una por una: lo interpolado son constantes internas (`SCHOOL_TODAY_SQL`, nombres de savepoint generados con un contador, cláusulas armadas con marcadores `$n`). Las entradas del usuario siempre van como parámetros.
- **Los montos están bien validados.** En las sondas manuales de transferencia manual y conceptos, y en las pruebas de pago manual y efectivo de la fase 1, un monto negativo, cero, con tres decimales, en notación científica, texto o mayor al tope se rechaza con 400 y un mensaje claro. Ninguna ruta de cobro, cargo o pago dio un 500 con montos o fechas inválidos.
- **Lo que sí falla** es el resto de los campos y los identificadores: 381 respuestas 500 en 29 rutas y 1 ruta que deja la petición sin respuesta. Ninguno de esos huecos mueve dinero por sí solo, pero incumplen el criterio de salida de la fase ("ninguna entrada mala produce un 500") y tres de ellos tocan la caja y el catálogo de cobro.
- **Devoluciones y cobranza** son los módulos mejor cerrados que revisé en el código: lista cerrada de campos, alcance por escuela y campus, y TOTP en devoluciones.

Cifras: 168 rutas que escriben (`POST`, `PUT`, `PATCH`, `DELETE`). 126 se exploraron con 16 467 peticiones hostiles; 31 se omitieron a propósito (6 llaman a Stripe, Facturapi, correo o el asistente; 25 cambian la identidad de quien prueba o destruyen el entorno); 11 respondieron 403 a los tres roles probados y quedan sin explorar.

## 2. Hallazgos ordenados por gravedad

Se numeran `F2-xx` para no chocar con los Q-01 a Q-62 de noviembre.

### Alta (caja y catálogo de cobro)

**F2-01. Transferencia manual de caja (`POST /api/caja/transferencia-manual`).**
- Registrar dos veces la misma transferencia (misma fecha, monto y referencia) responde **500 "Error interno del servidor"**. Existe un índice único `bank_transactions_dedup (campus, fecha, monto, referencia)` que sí evita el duplicado, pero la ruta no lo captura: quien captura ve un error genérico en vez de "esta transferencia ya está registrada" (409). La pantalla de Caja muestra ese mensaje tal cual.
- Acepta una **fecha futura** (se probó 2031-01-01), un `tipo` arbitrario (cualquier texto en lugar de crédito o débito), una descripción vacía o nula y una `clabe` que no tiene formato de CLABE.
- Un byte nulo o un texto de 20 000 caracteres en referencia, descripción, nombre o CLABE da 500.
- Sí valida el monto y que la fecha sea real (400 con mensaje).

**F2-02. Catálogo de conceptos (`POST /api/admin/concepts`).**
- Crear un concepto sin `tipo` o sin `periodicidad` responde **500** (la única validación que encontré es la del monto).
- Acepta una `periodicidad` inventada (se creó con "quincenal-inventada"), un `tipo` arbitrario ("x") y un **nombre vacío**. La periodicidad es la que decide qué conceptos entran a la emisión mensual, así que un valor inventado deja un concepto que nunca se emite sin avisar.
- El campo `iva` acepta cualquier texto y lo convierte en verdadero o falso sin avisar (se probó "no": quedó en falso).
- Sí valida el monto (positivo, con tope de $500,000.00).

### Media

**F2-03. Petición sin respuesta (`DELETE /api/payment-config/due-date-periods/:id`).**
Con un `:id` no numérico (`abc`) o fuera de rango, el manejador lanza una excepción asíncrona que no atrapa (le falta el `try/catch` que sí tienen las demás rutas del archivo). Express 4 no la captura: la petición queda abierta para siempre, sin respuesta, y el servidor solo registra "Unhandled rejection". Lo puede provocar cualquier usuario con permiso de configuración. Reproducido 8 de 8 veces; con `-1` o `1` responde 404 normal.

**F2-06. Tipos incorrectos en campos obligatorios dan 500 en lugar de 400.** Un número, arreglo u objeto donde se espera texto:
- `POST /api/admin/magic-link` (`guardian_id` no numérico).
- `PUT /api/profile/password` (`currentPassword` que no es texto).
- `POST /api/payment-rules/test` (`rule` y `sampleAmounts`).
- `PUT /api/fiscal/config-automatica` (`ambiente` nulo, vacío o cero).
- `PUT /api/products/:id` y `POST /api/acciones/:id/asignar`.

### Baja

**F2-04. Identificadores de ruta no numéricos dan 500** (debería ser 400 o 404) en 13 rutas:
`POST /api/acciones/:id/asignar`, `PUT` y `DELETE /api/profile/institutional-credentials/:id`, `PUT` y `DELETE /api/profile/institutional-info/:id`, `DELETE /api/becas-auto/reglas/:id`, `DELETE /api/concepts/:id`, `DELETE /api/products/:id`, `PATCH /api/admin/families/:familyId/status`, `POST /api/conciliacion/auto-match/:campusId`, `DELETE /api/payment-config/due-dates-complete/:id`, `DELETE /api/payment-config/surcharge-rules-complete/:id` y `DELETE /api/admin/external-identities/:id`.

**F2-05. Byte nulo o texto más largo que la columna da 500** en 9 rutas: `POST /api/crm/prospects`, `/api/admin/configuracion/escuela`, `/api/profile/institutional-info`, `/api/profile/institutional-credentials`, `/api/calendario/eventos`, `/api/payment-events`, `/api/payment-rules`, `/api/admin/cargos/desde-catalogo` (campo `ciclo_escolar`) y `/api/caja/cerrar-dia` (campo `observaciones`). Sin límite de longitud, un texto de 20 000 caracteres se acepta en varios campos libres.

### Ya conocido

**Q-05, mantenimiento de la base de datos:** `optimize-database`, `cleanup-database` y `database-maintenance` dan 500 siempre (se confirmó en la fase 1). No se cuentan arriba.

### Respuestas 501 y 503: no son defectos

1 165 de las respuestas 5xx fueron 501 o 503 deliberados ("No disponible por ahora", "Correo no configurado", "este campus no tiene proveedor de timbrado"). Son el diseño cuando falta configuración; se excluyeron de los conteos.

## 3. Cómo se midió y qué falta

**Método.**
1. Inventario estático de las 168 rutas que escriben: permiso, si usan cuerpo, si validan con esquema o a mano, si filtran por escuela o campus, si interpolan SQL y si tienen `try/catch`. Es una heurística sobre el texto del código y **sobrestima huecos**: marcó como "sin filtro de escuela" rutas que sí lo tienen por otro mecanismo (devoluciones, cobranza). Por eso la columna del anexo dice "no visible", no "no existe".
2. Exploración dinámica con usuarios ficticios (administrador de campus, administrador general o superadmin, el primero que no recibe 401 ni 403): cuerpo roto, todos los campos con un valor hostil, un campo hostil a la vez sobre un cuerpo plausible y parámetros de ruta anómalos. Valores: nulo, vacío, espacios, texto, negativo, cero, tres decimales, 1e21, fecha imposible, 20 000 caracteres, byte nulo, arreglo, objeto, cadena SQL y booleano.
3. Sondas manuales en las rutas de dinero para entender cada 500.

**No cubre.**
- **Formularios en pantalla.** Solo hice un barrido del código: el cliente no usa librería de formularios (ningún `useForm`; 1 archivo con `zodResolver`; 31 campos `type="number"`), valida a mano y confía en el servidor, y muestra al usuario el mensaje que devuelve el servidor. Por eso los huecos del servidor se ven en pantalla como errores genéricos. No recorrí los formularios en el navegador con entradas hostiles.
- **Las 11 rutas que dieron 403 a los tres roles** (alta, edición y baja de usuarios, restablecer contraseña, crear superadmin, candidatos de personal y vínculo con Firebase). Son de datos personales y acceso; las cubren las pruebas de los paquetes P7 y P9, pero no las exploré aquí [NO VERIFICADO en esta fase].
- **Las 25 rutas omitidas** por cambiar la identidad (login, 2FA, contraseña, perfil) o destruir el entorno (siembra, reinicio de migración, superadmin). Y las de `family-credits/:action`, cuyo nombre se arma en el código.
- **Aislamiento entre escuelas en esta fase.** No volví a probar cruces de escuela y campus; los cubren las suites de noviembre y la matriz `module-guards`. Del inventario estático, revisé a mano devoluciones, cobranza, pago de cuotas (retirado con 410) y transferencia manual. Las demás rutas que el inventario marca "no visible" no las revisé una por una.
- **Los candidatos de "aceptó un valor inválido"** que el explorador marcó (422) son casi todos ruido: rutas que ignoran el cuerpo genérico que les envié. No los reporto como huecos. Los huecos de esta clase salen de las sondas manuales.
- **Rutas con servicios externos** (Stripe, Facturapi, correo, asistente): su validación de entrada queda para la fase 4 con claves de prueba.

## 4. Cómo repetirlo

1. Levantar el entorno: `bash qa/levantar-entorno.sh`.
2. En otra terminal: `source qa/.env.qa.sh`, `unset CI`, `npx tsx qa/fuzz-entradas.mts <inventario.json> <salida.json>`. El inventario se generó con un script de lectura del código que no quedó en el repositorio; el resultado completo de esta corrida está en el anexo.
3. Recrear el entorno antes de volver a correr cualquier suite (la exploración borra y crea filas).

## 5. Anexo: matriz endpoint por control

Columnas: **Permiso** es lo que el código muestra en el registro de la ruta (`sesión` = solo exige estar autenticado, el permiso fino se verifica dentro). **Valida** es heurístico: `esquema` (zod), `manual` (comprobaciones en el código), `no se detecta`. **Escuela** indica si se ve un filtro por tenant o campus en la ruta. **Dinámica** dice si se exploró. Las respuestas 4xx cuentan las entradas rechazadas; `500` cuenta los errores de servidor reales (sin Q-05 ni 501/503).

| Método | Ruta | Permiso | Valida | Escuela | Dinámica | Respuestas | Hallazgo |
|---|---|---|---|---|---|---|---|
| POST | `/api/acciones/:id/asignar` | sesión | manual | sí | sí | 2xx 0 · 4xx 15 · 500 27 | F2-04, F2-06 |
| POST | `/api/admin/students` | sesión | sin cuerpo | no visible | sí | 2xx 0 · 4xx 167 · 500 0 |  |
| PATCH | `/api/admin/students/:studentId` | sesión | sin cuerpo | no visible | sí | 2xx 0 · 4xx 177 · 500 0 |  |
| PUT | `/api/admin/students/:studentId/tutores/:guardianId` | sesión | sin cuerpo | no visible | sí | 2xx 0 · 4xx 187 · 500 0 |  |
| PATCH | `/api/admin/students/:studentId/guardians/:guardianId` | sesión | sin cuerpo | no visible | sí | 2xx 0 · 4xx 187 · 500 0 |  |
| POST | `/api/admin/students/import` | sesión | sin cuerpo | sí | sí | 2xx 0 · 4xx 167 · 500 0 |  |
| POST | `/api/admin/family-credits/:creditId/aplicar` | sesión | manual | sí | sí | 2xx 0 · 4xx 177 · 500 0 |  |
| POST | `/api/admin/alertas/condonaciones/:planId/override-token` | sesión | manual | sí | sí | 2xx 0 · 4xx 58 · 500 0 |  |
| POST | `/api/admin/students/:studentId/beca` | sesión | manual | sí | sí | 2xx 0 · 4xx 117 · 500 0 |  |
| PATCH | `/api/admin/scholarships/:id` | sesión | esquema | sí | sí | 2xx 0 · 4xx 177 · 500 0 |  |
| PATCH | `/api/admin/scholarships/:id/estado` | sesión | esquema | sí | sí | 2xx 0 · 4xx 177 · 500 0 |  |
| POST | `/api/admin/scholarship-types` | sesión | esquema | sí | sí | 2xx 0 · 4xx 167 · 500 0 |  |
| PATCH | `/api/admin/scholarship-types/:id` | sesión | esquema | sí | sí | 2xx 0 · 4xx 177 · 500 0 |  |
| POST | `/api/admin/families` | sesión | manual | sí | sí | 2xx 0 · 4xx 62 · 500 0 |  |
| PATCH | `/api/admin/families/:familyId` | sesión | manual | sí | sí | 2xx 0 · 4xx 177 · 500 0 |  |
| POST | `/api/admin/families/guardians/:guardianId/celular-dashboard` | sesión | manual | sí | sí | 2xx 0 · 4xx 177 · 500 0 |  |
| PATCH | `/api/admin/families/:familyId/status` | sesión | manual | sí | sí | 2xx 135 · 4xx 41 · 500 1 | F2-04 |
| POST | `/api/assistant/chat` | sesión | manual | sí | no (servicio externo) | — |  |
| POST | `/api/assistant/diagnose` | sesión | manual | sí | sí | 2xx 0 · 4xx 47 · 500 0 |  |
| POST | `/api/assistant/health-check` | sesión | sin cuerpo | sí | sí | 2xx 166 · 4xx 1 · 500 0 |  |
| POST | `/api/auth/login` | SIN-AUTH-VISIBLE | manual | sí | no (identidad o entorno) | — |  |
| POST | `/api/auth/refresh` | SIN-AUTH-VISIBLE | sin cuerpo | sí | no (identidad o entorno) | — |  |
| POST | `/api/auth/guardian-login` | SIN-AUTH-VISIBLE | manual | sí | no (identidad o entorno) | — |  |
| POST | `/api/admin/magic-link` | sesión | manual | sí | sí | 2xx 0 · 4xx 10 · 500 22 | F2-06 |
| POST | `/api/bootstrap` | SIN-AUTH-VISIBLE | no se detecta | no visible | no (identidad o entorno) | — |  |
| POST | `/api/webhooks/stripe` | SIN-AUTH-VISIBLE | no se detecta | no visible | no (servicio externo) | — |  |
| POST | `/api/admin/campus-payment/conectar-stripe` | sesión | sin cuerpo | sí | no (servicio externo) | — |  |
| POST | `/api/admin/campus-payment/refresh-link` | sesión | sin cuerpo | sí | sí | 2xx 0 · 4xx 167 · 500 0 |  |
| POST | `/api/admin/concepts` | sesión | no se detecta | sí | sí | 2xx 0 · 4xx 92 · 500 75 | F2-02 |
| POST | `/api/admin/cargos/generar-mensual` | sesión | manual | sí | sí | 2xx 0 · 4xx 47 · 500 0 |  |
| POST | `/api/admin/cargos/extraordinario` | sesión | manual | sí | sí | 2xx 0 · 4xx 107 · 500 0 |  |
| POST | `/api/admin/cargos/aplicar-recargos` | sesión | sin cuerpo | sí | sí | 2xx 166 · 4xx 1 · 500 0 |  |
| POST | `/api/admin/cargos/desde-catalogo` | sesión | manual | sí | sí | 2xx 13 · 4xx 62 · 500 2 | F2-05 |
| POST | `/api/admin/charges/:chargeId/pagar-manual` | sesión | manual | sí | sí | 2xx 0 · 4xx 42 · 500 0 |  |
| POST | `/api/caja/pago-efectivo` | sesión | manual | sí | sí | 2xx 0 · 4xx 92 · 500 0 |  |
| POST | `/api/caja/transferencia-manual` | sesión | no se detecta | sí | sí | 2xx 14 · 4xx 46 · 500 61 | F2-01 |
| POST | `/api/caja/ejecutar-conciliacion` | sesión | sin cuerpo | sí | sí | 2xx 166 · 4xx 1 · 500 0 |  |
| POST | `/api/caja/cerrar-dia` | sesión | manual | sí | sí | 2xx 1 · 4xx 60 · 500 1 | F2-05 |
| POST | `/api/conciliacion/importar` | sesión | manual | sí | sí | 2xx 0 · 4xx 32 · 500 0 |  |
| POST | `/api/conciliacion/importar-pdf` | sesión | esquema | sí | sí | 2xx 0 · 4xx 167 · 500 0 |  |
| POST | `/api/conciliacion/auto-match/:campusId` | sesión | sin cuerpo | sí | sí | 2xx 174 · 4xx 2 · 500 1 | F2-04 |
| POST | `/api/conciliacion/excepciones/:id/resolver` | sesión | manual | sí | sí | 2xx 0 · 4xx 87 · 500 0 |  |
| POST | `/api/admin/credit-refunds/${action}` | sesión | no se detecta | no visible | no (identidad o entorno) | — |  |
| POST | `/api/demo/seed` | superadmin | sin cuerpo | no visible | no (identidad o entorno) | — |  |
| POST | `/api/notifications/email/preview` | sesión | no se detecta | no visible | sí | 2xx 0 · 4xx 1 · 500 0 · 501/503 166 |  |
| POST | `/api/notifications/email/confirm` | sesión | esquema | no visible | sí | 2xx 0 · 4xx 167 · 500 0 |  |
| POST | `/api/notifications/send` | sesión | no se detecta | no visible | sí | 2xx 0 · 4xx 1 · 500 0 · 501/503 166 |  |
| POST | `/api/notifications/email/recipients/:id/resolve` | sesión | esquema | no visible | sí | 2xx 0 · 4xx 177 · 500 0 |  |
| POST | `/api/admin/family-credits/${action}` | sesión | manual | sí | no (identidad o entorno) | — |  |
| POST | `/api/fiscal/timbrar-lote` | sesión | manual | sí | sí | 2xx 0 · 4xx 32 · 500 0 |  |
| POST | `/api/fiscal/regenerar-cfdi/:id` | sesión | sin cuerpo | sí | sí | 2xx 0 · 4xx 1 · 500 0 · 501/503 176 |  |
| POST | `/api/fiscal/cancelar-cfdi` | sesión | sin cuerpo | sí | sí | 2xx 0 · 4xx 1 · 500 0 · 501/503 166 |  |
| POST | `/api/fiscal/registrar-organizacion` | sesión | manual | sí | no (servicio externo) | — |  |
| POST | `/api/fiscal/configurar-pac` | sesión | sin cuerpo | no visible | sí | 2xx 0 · 4xx 167 · 500 0 |  |
| PUT | `/api/fiscal/config-automatica` | sesión | no se detecta | sí | sí | 2xx 3 · 4xx 70 · 500 4 | F2-06 |
| POST | `/api/fiscal/generar-reporte-contable` | sesión | sin cuerpo | no visible | sí | 2xx 0 · 4xx 1 · 500 0 · 501/503 166 |  |
| POST | `/api/fiscal/generar-reporte-sat` | sesión | sin cuerpo | no visible | sí | 2xx 0 · 4xx 1 · 500 0 · 501/503 166 |  |
| POST | `/api/becas-auto/reglas` | sesión | manual | sí | sí | 2xx 0 · 4xx 137 · 500 0 |  |
| DELETE | `/api/becas-auto/reglas/:id` | sesión | sin cuerpo | sí | sí | 2xx 1 · 4xx 170 · 500 6 | F2-04 |
| POST | `/api/becas-auto/ejecutar` | sesión | sin cuerpo | sí | sí | 2xx 166 · 4xx 1 · 500 0 |  |
| POST | `/api/becas-auto/ejecutar/:campusId` | sesión | sin cuerpo | sí | sí | 2xx 176 · 4xx 1 · 500 0 |  |
| POST | `/api/guardian/spei-intent` | tutor | manual | sí | no (servicio externo) | — |  |
| POST | `/api/guardian/pagar` | tutor | manual | sí | no (servicio externo) | — |  |
| POST | `/api/seed-admissions-data` | sesión | sin cuerpo | no visible | no (identidad o entorno) | — |  |
| POST | `/api/charges/generate` | sesión | manual | sí | sí | 2xx 3 · 4xx 149 · 500 0 |  |
| POST | `/api/profile/institutional-credentials` | sesión | no se detecta | sí | sí | 2xx 52 · 4xx 1 · 500 38 | F2-05 |
| PUT | `/api/profile/institutional-credentials/:id` | sesión | manual | no visible | sí | 2xx 0 · 4xx 96 · 500 6 | F2-04 |
| DELETE | `/api/profile/institutional-credentials/:id` | sesión | sin cuerpo | no visible | sí | 2xx 0 · 4xx 171 · 500 6 | F2-04 |
| POST | `/api/profile/institutional-info` | sesión | no se detecta | sí | sí | 2xx 47 · 4xx 1 · 500 13 | F2-05 |
| PUT | `/api/profile/institutional-info/:id` | sesión | manual | sí | sí | 2xx 0 · 4xx 66 · 500 6 | F2-04 |
| DELETE | `/api/profile/institutional-info/:id` | sesión | sin cuerpo | sí | sí | 2xx 0 · 4xx 171 · 500 6 | F2-04 |
| POST | `/api/profile/credential-notifications/:id/seen` | sesión | sin cuerpo | no visible | sí | 2xx 176 · 4xx 1 · 500 0 |  |
| POST | `/api/concepts` | sesión | manual | sí | sí | 2xx 1 · 4xx 91 · 500 0 |  |
| PUT | `/api/concepts/:id` | sesión | manual | sí | sí | 2xx 1 · 4xx 101 · 500 0 |  |
| DELETE | `/api/concepts/:id` | sesión | sin cuerpo | sí | sí | 2xx 0 · 4xx 171 · 500 6 | F2-04 |
| POST | `/api/payment-config/due-dates-complete` | sesión | esquema | sí | sí | 2xx 0 · 4xx 77 · 500 0 |  |
| PUT | `/api/payment-config/due-dates-complete/:id` | sesión | manual | sí | sí | 2xx 1 · 4xx 86 · 500 0 |  |
| DELETE | `/api/payment-config/due-dates-complete/:id` | sesión | sin cuerpo | sí | sí | 2xx 1 · 4xx 175 · 500 1 | F2-04 |
| POST | `/api/payment-config/due-date-periods` | sesión | manual | sí | sí | 2xx 0 · 4xx 167 · 500 0 |  |
| PUT | `/api/payment-config/due-date-periods/:id` | sesión | manual | sí | sí | 2xx 0 · 4xx 42 · 500 0 |  |
| DELETE | `/api/payment-config/due-date-periods/:id` | sesión | sin cuerpo | sí | sí | 2xx 0 · 4xx 169 · 500 0 · SIN RESPUESTA 8 | F2-03 |
| POST | `/api/payment-config/surcharge-rules-complete` | sesión | manual | sí | sí | 2xx 0 · 4xx 167 · 500 0 |  |
| PUT | `/api/payment-config/surcharge-rules-complete/:id` | sesión | manual | sí | sí | 2xx 0 · 4xx 177 · 500 0 |  |
| DELETE | `/api/payment-config/surcharge-rules-complete/:id` | sesión | sin cuerpo | sí | sí | 2xx 1 · 4xx 175 · 500 1 | F2-04 |
| POST | `/api/payment-config/due-dates` | sesión | manual | sí | sí | 2xx 0 · 4xx 77 · 500 0 |  |
| PUT | `/api/payment-config/due-dates/:id` | sesión | manual | sí | sí | 2xx 0 · 4xx 87 · 500 0 |  |
| DELETE | `/api/payment-config/due-dates/:id` | sesión | sin cuerpo | sí | sí | 2xx 0 · 4xx 177 · 500 0 |  |
| POST | `/api/payment-config/surcharge-rules` | sesión | no se detecta | sí | sí | 2xx 0 · 4xx 167 · 500 0 |  |
| PUT | `/api/payment-config/surcharge-rules/:id` | sesión | manual | sí | sí | 2xx 0 · 4xx 177 · 500 0 |  |
| DELETE | `/api/payment-config/surcharge-rules/:id` | sesión | sin cuerpo | sí | sí | 2xx 0 · 4xx 177 · 500 0 |  |
| POST | `/api/planes-pago` | sesión | manual | sí | sí | 2xx 0 · 4xx 167 · 500 0 |  |
| POST | `/api/planes-pago/cuotas/:cuotaId/pagar` | sesión | sin cuerpo | no visible | sí | 2xx 0 · 4xx 177 · 500 0 |  |
| PATCH | `/api/planes-pago/:id/cancelar` | sesión | manual | sí | sí | 2xx 0 · 4xx 87 · 500 0 |  |
| POST | `/api/calendario/eventos` | sesión | manual | sí | sí | 2xx 42 · 4xx 43 · 500 7 | F2-05 |
| POST | `/api/calendario/eventos/:id/completar` | sesión | sin cuerpo | sí | sí | 2xx 166 · 4xx 11 · 500 0 |  |
| POST | `/api/crm/prospects` | sesión | no se detecta | sí | sí | 2xx 87 · 4xx 2 · 500 18 | F2-05 |
| POST | `/api/admin/configuracion/escuela` | sesión | manual | sí | sí | 2xx 104 · 4xx 1 · 500 17 | F2-05 |
| POST | `/api/admin/configuracion/completar-onboarding` | sesión | sin cuerpo | sí | sí | 2xx 166 · 4xx 1 · 500 0 |  |
| PATCH | `/api/admin/configuracion/onboarding-step/:stepId` | sesión | sin cuerpo | sí | sí | 2xx 0 · 4xx 177 · 500 0 |  |
| POST | `/api/payment-events` | sesión | no se detecta | sí | sí | 2xx 45 · 4xx 11 · 500 6 | F2-05 |
| POST | `/api/products` | sesión | no se detecta | sí | sí | 2xx 0 · 4xx 167 · 500 0 |  |
| PUT | `/api/products/:id` | sesión | manual | sí | sí | 2xx 2 · 4xx 172 · 500 3 | F2-06 |
| PATCH | `/api/products/:id` | sesión | manual | sí | sí | 2xx 2 · 4xx 40 · 500 0 |  |
| DELETE | `/api/products/:id` | sesión | sin cuerpo | sí | sí | 2xx 1 · 4xx 174 · 500 2 | F2-04 |
| POST | `/api/payment-config/late-fee-rules` | sesión | manual | sí | sí | 2xx 0 · 4xx 152 · 500 0 |  |
| PUT | `/api/payment-config/late-fee-rules/:id` | sesión | manual | sí | sí | 2xx 0 · 4xx 177 · 500 0 |  |
| DELETE | `/api/payment-config/late-fee-rules/:id` | sesión | sin cuerpo | sí | sí | 2xx 0 · 4xx 177 · 500 0 |  |
| POST | `/api/payment-config/test-late-fee` | sesión | manual | no visible | sí | 2xx 1 · 4xx 61 · 500 0 |  |
| POST | `/api/approvals/request` | sesión | esquema | sí | sí | 2xx 0 · 4xx 107 · 500 0 |  |
| POST | `/api/approvals/decision` | sesión | manual | sí | sí | 2xx 0 · 4xx 62 · 500 0 |  |
| POST | `/api/approvals/notifications/:id/read` | sesión | sin cuerpo | no visible | sí | 2xx 0 · 4xx 177 · 500 0 |  |
| POST | `/api/approvals/check-required` | sesión | esquema | sí | sí | 2xx 24 · 4xx 8 · 500 0 |  |
| POST | `/api/payments/manual` | sesión | esquema | sí | sí | 2xx 0 · 4xx 167 · 500 0 |  |
| POST | `/api/import/data/:category/:templateId` | sesión | sin cuerpo | sí | sí | 2xx 0 · 4xx 187 · 500 0 |  |
| POST | `/api/migration/status` | sesión | sin cuerpo | no visible | sí | 2xx 0 · 4xx 2 · 500 0 · 501/503 166 |  |
| POST | `/api/migration/reset` | sesión | sin cuerpo | no visible | no (identidad o entorno) | — |  |
| POST | `/api/migration/start` | sesión | no se detecta | sí | sí | 2xx 46 · 4xx 1 · 500 0 |  |
| POST | `/api/receivables/follow-ups` | sesión | no se detecta | no visible | sí | 2xx 0 · 4xx 167 · 500 0 |  |
| POST | `/api/receivables/notes` | sesión | no se detecta | no visible | sí | 2xx 0 · 4xx 167 · 500 0 |  |
| POST | `/api/receivables/promises` | sesión | manual | no visible | sí | 2xx 0 · 4xx 167 · 500 0 |  |
| POST | `/api/receivables/reminders` | sesión | manual | no visible | sí | 2xx 0 · 4xx 32 · 500 0 |  |
| POST | `/api/receivables/escalations` | sesión | no se detecta | no visible | sí | 2xx 0 · 4xx 167 · 500 0 |  |
| POST | `/api/receivables/collections` | sesión | manual | no visible | sí | 2xx 0 · 4xx 32 · 500 0 |  |
| POST | `/api/reportes/admisiones/exportar` | sesión | no se detecta | sí | sí | 2xx 1 · 4xx 106 · 500 0 |  |
| POST | `/api/reportes/antiguedad-saldos/exportar` | sesión | no se detecta | sí | sí | 2xx 1 · 4xx 76 · 500 0 |  |
| POST | `/api/reportes/cobranza/exportar` | sesión | no se detecta | sí | sí | 2xx 1 · 4xx 151 · 500 0 |  |
| POST | `/api/reportes/consejo/exportar` | sesión | no se detecta | sí | sí | 2xx 1 · 4xx 76 · 500 0 |  |
| POST | `/api/reportes/contable/exportar` | sesión | no se detecta | sí | sí | 2xx 1 · 4xx 61 · 500 0 |  |
| POST | `/api/reportes/estudiantes/exportar` | sesión | no se detecta | sí | sí | 2xx 1 · 4xx 106 · 500 0 |  |
| POST | `/api/reportes/financiero/exportar` | sesión | manual | sí | sí | 2xx 1 · 4xx 91 · 500 0 |  |
| POST | `/api/reportes/riesgo/exportar` | sesión | no se detecta | sí | sí | 2xx 1 · 4xx 106 · 500 0 |  |
| POST | `/api/auth/sso/exchange` | SIN-AUTH-VISIBLE | no se detecta | no visible | no (identidad o entorno) | — |  |
| POST | `/api/auth/sso/renew` | SIN-AUTH-VISIBLE | sin cuerpo | no visible | no (identidad o entorno) | — |  |
| POST | `/api/sso/eligibility` | SIN-AUTH-VISIBLE | sin cuerpo | no visible | no (identidad o entorno) | — |  |
| POST | `/api/admin/external-identities` | sesión | manual | sí | sí | 2xx 0 · 4xx 167 · 500 0 |  |
| DELETE | `/api/admin/external-identities/:id` | sesión | sin cuerpo | sí | sí | 2xx 0 · 4xx 176 · 500 1 | F2-04 |
| PUT | `/api/super-admin/tenants/:id/firebase-escuela` | superadmin | manual | sí | sin acceso con 3 roles | 403 en el sondeo |  |
| POST | `/api/super-admin/staff-candidates/:id/assign` | superadmin | manual | sí | sin acceso con 3 roles | 403 en el sondeo |  |
| POST | `/api/super-admin/staff-candidates/:id/revoke` | superadmin | sin cuerpo | sí | sin acceso con 3 roles | 403 en el sondeo |  |
| POST | `/api/conciliacion/excepciones/stripe/:id/resolver` | sesión | manual | sí | sí | 2xx 0 · 4xx 87 · 500 0 |  |
| POST | `/api/payment-rules` | sesión | no se detecta | sí | sí | 2xx 33 · 4xx 11 · 500 3 | F2-05 |
| POST | `/api/payment-rules/test` | sesión | no se detecta | no visible | sí | 2xx 16 · 4xx 1 · 500 29 | F2-06 |
| PUT | `/api/profile/photo` | sesión | sin cuerpo | no visible | no (identidad o entorno) | — |  |
| POST | `/api/admin/optimize-database` | sesión | sin cuerpo | no visible | sí | 2xx 0 · 4xx 2 · 500 Q-05 | Q-05 |
| POST | `/api/admin/cleanup-database` | sesión | sin cuerpo | no visible | sí | 2xx 0 · 4xx 2 · 500 Q-05 | Q-05 |
| POST | `/api/admin/database-maintenance` | sesión | sin cuerpo | no visible | sí | 2xx 0 · 4xx 2 · 500 Q-05 | Q-05 |
| POST | `/api/super-admin/security/scan` | superadmin | sin cuerpo | no visible | no (identidad o entorno) | — |  |
| POST | `/api/super-admin/create-user` | superadmin | manual | sí | sin acceso con 3 roles | 403 en el sondeo |  |
| POST | `/api/super-admin/update-school-status` | superadmin | no se detecta | no visible | no (identidad o entorno) | — |  |
| POST | `/api/super-admin/update-user-status` | superadmin | manual | no visible | no (identidad o entorno) | — |  |
| POST | `/api/super-admin/reset-password` | superadmin | manual | no visible | no (identidad o entorno) | — |  |
| POST | `/api/super-admin/security/block-ip` | superadmin | sin cuerpo | no visible | no (identidad o entorno) | — |  |
| POST | `/api/super-admin/create` | superadmin | no se detecta | no visible | sin acceso con 3 roles | 403 en el sondeo |  |
| POST | `/api/auth/2fa/setup` | sesión | sin cuerpo | no visible | no (identidad o entorno) | — |  |
| POST | `/api/auth/2fa/confirm` | sesión | no se detecta | sí | no (identidad o entorno) | — |  |
| DELETE | `/api/auth/2fa` | sesión | sin cuerpo | no visible | no (identidad o entorno) | — |  |
| POST | `/api/admin/users/:id/2fa/reset-preview` | sesión | esquema | no visible | no (identidad o entorno) | — |  |
| POST | `/api/admin/users/:id/2fa/reset` | sesión | esquema | sí | no (identidad o entorno) | — |  |
| PUT | `/api/profile` | sesión | no se detecta | no visible | no (identidad o entorno) | — |  |
| PUT | `/api/profile/password` | sesión | manual | sí | sí | 2xx 0 · 4xx 35 · 500 12 | F2-06 |
| PUT | `/api/guardian/profile` | tutor | manual | sí | sin acceso con 3 roles | 403 en el sondeo |  |
| PUT | `/api/guardian/profile/password` | tutor | sin cuerpo | no visible | no (identidad o entorno) | — |  |
| POST | `/api/users` | sesión | manual | sí | sin acceso con 3 roles | 403 en el sondeo |  |
| PUT | `/api/users/:id` | sesión | manual | sí | sin acceso con 3 roles | 403 en el sondeo |  |
| DELETE | `/api/users/:id` | sesión | manual | sí | sin acceso con 3 roles | 403 en el sondeo |  |
| DELETE | `/api/admin/users/:id` | sesión | manual | sí | sin acceso con 3 roles | 403 en el sondeo |  |
| POST | `/api/admin/users/:id/reset-password` | sesión | manual | sí | sin acceso con 3 roles | 403 en el sondeo |  |
| POST | `/api/institutional-info` | sesión | manual | sí | sí | 2xx 9 · 4xx 143 · 500 0 |  |
