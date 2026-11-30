# Plan de correcciones priorizado

Fecha: 27-nov-2026. Base: commit `8400ba6` y los resultados de las fases 0 a 6 de `plan-qa-2026-11.md` (62 defectos reproducidos, Q-01 a Q-62, y 1 falso positivo descartado).

Este documento ordena qué corregir primero. **No cambia código.** Cada corrección requiere tu visto bueno y, en varios casos, una decisión de producto que está marcada.

## Cómo leerlo

- **Riesgo:** Alto, si el defecto destruye o falsea datos de dinero, expone credenciales o permite actuar sin permiso. Medio, si produce errores visibles, cifras dudosas o abre una puerta que requiere una cuenta con ciertos permisos. Bajo, si es de forma, mantenimiento o apariencia.
- **Esfuerzo:** S es un cambio local con su prueba (del orden de medio día). M son varios archivos o una decisión de diseño (de 1 a 3 días). L es rehacer un cálculo o un flujo (más de 3 días). Son estimaciones mías, no medidas, para ordenar el trabajo y no para comprometer fechas.
- **Decisión previa:** lo que hay que resolver antes de tocar el código, porque cambia qué se considera correcto.
- **Cómo se verifica:** las pruebas de QA que fallan hoy ya existen y definen el criterio de cierre: un paquete está terminado cuando sus pruebas pasan. Están en la carpeta temporal de la sesión; ver "Siguiente paso" para conservarlas.

## Contexto que ordena las prioridades

- **Producción hoy:** una escuela con un campus, 669 alumnos reales, personal entrando por el Dashboard (SSO), `SSO_ONLY` apagado, Stripe con claves de prueba y, según tú, **sin datos de pagos todavía**.
- Por eso los defectos de dinero (paquetes P1 a P4) son **latentes**: no hay daño hoy, pero todos dejarían cobros mal calculados desde el primer día. Conviene corregirlos antes del primer cobro, no después.
- Los defectos de permisos que requieren **otro campus** u **otra escuela** (parte de P6) no son explotables hoy con un solo campus, pero sí los que requieren solo un rol bajo (asistente, admisiones) con una cuenta válida.
- **Impacto sobre `SSO_ONLY`:** Q-06 (superadmin sin escuela) y la app móvil de tutores bloquean encenderlo. Q-13 y Q-47 dejan de importar si las ligas mágicas se cierran con `SSO_ONLY`.

## Orden recomendado, en cuatro olas

| Ola | Qué | Por qué en este orden |
|---|---|---|
| 1. Rápidas y de alto valor | Las correcciones puntuales de P5, P6 y P7 que no piden decisión: guardas de permiso faltantes, lista blanca de columnas en el alta de alumno, no enviar credenciales al navegador, no borrar cargos con pagos, aprobar solo lo que está pendiente | Cierran huecos que existen hoy con una cuenta válida y cuestan poco |
| 2. Dinero antes del primer cobro | P1, P2, P3 y P4 | Sin ellas, los saldos, la emisión y el cierre de caja darían resultados incorrectos desde el primer pago |
| 3. Cifras y accesos | P8 y el resto de P6 y P7 | Las decisiones de cobranza se apoyarán en esos reportes; y cierran los permisos que dependen de decisiones de producto |
| 4. Calidad y deuda | P9, P10, P11 y P12 | Errores 500, importaciones, coherencia del menú y limpieza; no urgentes pero evitan soporte |

## Acciones inmediatas que no son código

| Acción | Quién | Por qué |
|---|---|---|
| Rotar las credenciales que aparecen en `switch-to-school.tsx`, `logout-and-login-school.tsx` y `super-admin-access.tsx`, **si existen o existieron** en algún entorno | Tú | El repositorio es público y esas contraseñas están en texto plano en el código |
| Quitar la variable `TOKEN_ROTADO` del servicio de Cloud Run si es el antiguo token de arranque | Tú, con el Propietario si hace falta | Está en texto plano en la configuración del servicio |
| Averiguar quién creó la revisión `edupay-00011-sv7` y si se puede borrar | Tú | Nunca recibió tráfico y su origen es desconocido |
| Aprobar el borrado de las páginas huérfanas listadas en `plan-qa-2026-11.md`, sección 8 | Tú | Reducen superficie y confusión; borrar archivos requiere tu confirmación |
| No encender `SSO_ONLY` hasta resolver Q-06 y definir cómo entra la app móvil de tutores | Tú | Hoy dejaría sin acceso de emergencia al superadmin y sin acceso a los tutores |

## Paquetes de trabajo

### P1. Un solo cálculo de saldo en todos los canales de cobro

**Estado: implementado el 27-nov-2026, pendiente de tu commit.** Decisión 1 confirmada por Karla: la beca aplica en todos los canales de cobro. Seis archivos (`payments.ts`, `conciliacion.ts`, `charges.ts`, `guardian.ts`, `misc.ts` y `lib/stripe-spei-settlement.ts`) y una prueba nueva, `server/tests/charge-balance-channels.test.ts` (7 pruebas).

Ahora usan el mismo saldo que la tarjeta (`chargeBalance`: monto menos beca, más recargo, menos lo aplicado):
- **Pago manual:** el listado de opciones y el registro (Q-34). Pagar el neto de un cargo con beca lo liquida; un segundo pago o un monto mayor al saldo se rechaza.
- **Cobro en efectivo:** el saldo ahora incluye beca y recargo (Q-34 y Q-35).
- **`pagar-manual`:** registra el neto y no el bruto.
- **SPEI:** el monto de la intención de pago y la validación al liquidarla (sin Stripe no se pudo ejercer; ver pendientes).
- **Convenios:** la lista de cargos reestructurables y la creación del convenio parten del saldo neto. Las cuotas que genera un convenio nacen sin beca (ya son montos netos), por lo que la cancelación del plan no necesitó cambio.

Verificación:
- Las 7 pruebas nuevas **fallan con el código anterior** (por ejemplo, saldo 110000 en lugar de 60000, o un 201 donde debía haber 409) y pasan con el nuevo.
- `server/tests` completo: 163 archivos y 1511 pruebas pasan (1 omitida, como antes). Suite de seguridad: 52 archivos y 1349 pruebas. `tsc` sin errores.
- En `qa/fase4-dinero` las fallas bajaron de 16 a 11: los 4 casos de beca y recargo (C-10) pasan; las 11 restantes son de P2, P3, P4 y P6.

Pendiente o no verificado de P1:
- **SPEI (intención y liquidación)** se cambió y se leyó, pero no se ejerció en ejecución porque depende de Stripe; solo la compilación y las pruebas existentes lo cubren.
- **Transferencias SPEI ya creadas con monto bruto** antes de este cambio no coincidirían con el saldo neto al liquidarse y fallarían con un error claro. Según Karla no hay pagos en producción, así que no debería haber ninguna.
- **El recargo se sigue calculando sobre el monto base** (`surcharge-accrual.ts`), no sobre el neto de beca. No lo cambié porque no es un canal de cobro y es otra decisión: ¿el recargo debe calcularse sobre el monto con beca o sin ella?
- **Los reportes** (P8) aún dan cifras distintas entre sí; P1 es la base para unificarlas, pero no las corrige.
- **Interfaz:** no revisé las pantallas de pago manual ni de caja con montos netos.

Detalle original del paquete:

| | |
|---|---|
| Defectos | Q-34 (beca ignorada en pago manual y efectivo), Q-35 (el efectivo ignora el recargo) |
| Riesgo | **Alto**: un alumno con beca del 50% no puede liquidar su cargo pagando el neto, y el sistema permite cobrarle el monto completo |
| Esfuerzo | M |
| Qué hacer | Que el pago manual, el efectivo, `pagar-manual`, los convenios, SPEI y los recargos usen la misma función `chargeBalance` que ya usa la liquidación con tarjeta |
| Decisión previa | Confirmar que **la beca aplica en todos los canales** (sospecho que sí; hoy la tarjeta y el tablero del tutor la aplican y la caja no) |
| Se verifica con | `fase4-dinero`: pago manual y efectivo con beca, y efectivo con recargo |
| Dependencias | Ninguna. Es la base de P8: sin un saldo único, las cifras de los reportes no pueden coincidir |

### P2. Idempotencia y cierre de caja

**Estado: implementado el 27-nov-2026, pendiente de tu commit.** Decisión 2 confirmada por Karla: se bloquean los cobros posteriores al corte (sin reapertura). Archivos: `server/lib/cash-closure.ts` (nuevo), `routes/payments.ts`, `routes/charges.ts`, `routes/conciliacion.ts`, `client/src/pages/caja-conciliacion.tsx`, prueba `server/tests/cash-close-integrity.test.ts` (6 pruebas) y `qa/fase4-dinero.spec.ts` (doble envío ahora con llave).

- **Q-36:** `pago-efectivo` acepta `idempotency_key` (100 caracteres como máximo, mal formada responde 400). Misma llave y mismos datos repite la respuesta (`idempotent: true`); misma llave con otro monto responde 409. La pantalla de caja envía una llave por cobro. **La llave es opcional** por compatibilidad: sin ella cada petición sigue siendo un cobro nuevo.
- **Q-43:** `cerrar-dia` rechaza fechas futuras (400).
- **Q-44:** efectivo, pago manual y `pagar-manual` responden 409 `CAJA_CERRADA` si el campus ya cerró el día escolar. Comparten el candado `pg_advisory_xact_lock` con `cerrar-dia`, así que un cobro y el corte no se cruzan. Repetir un cobro ya registrado (misma llave) sigue respondiendo 200. El corte de un campus no bloquea a otro.

Verificación: 6 pruebas nuevas pasan contra el servidor actualizado (antes, con el servidor viejo, fallaron 5 de 6). `server/tests`: 1513 pasan; 2 archivos (`report-exporter-database-date`, `reportes-financiero-fecha-pago`) no cargan porque en mi shell faltaba `DATABASE_URL` (entorno, no código; no los reejecuté con la variable). Seguridad: 52 archivos y 1349 pruebas. `tsc` sin errores. e2e de caja, planes de pago y pago manual (09, 10, 23, 24, 27): 16 de 16. `qa/fase4-dinero`: 26 pasan y 8 fallan, todas de otros paquetes (P3 emisión, P4 recargos y convenios, C-H10 y Q-15); los casos C-45 y de doble envío pasan.

Pendiente o no verificado de P2:
- **Conciliación bancaria y Stripe (tarjeta y SPEI) pueden crear pagos tras el corte**: no los bloqueé (el dinero ya entró). Si el corte debe incluirlos, es decisión aparte.
- **Sin llave no hay protección** contra doble envío; clientes que no sean la pantalla de caja (app móvil, scripts) deberían enviarla.
- No probé la pantalla de caja a mano en navegador; solo los e2e 24 y 10.

Detalle original del paquete:

| | |
|---|---|
| Defectos | Q-36 (el efectivo no es idempotente), Q-43 (cierre con fecha futura), Q-44 (cobros posteriores al cierre) |
| Riesgo | **Alto** para Q-36 y Q-44 (cobros duplicados y corte que deja de cuadrar); Medio para Q-43 |
| Esfuerzo | M |
| Qué hacer | Llave de idempotencia en el cobro en efectivo (como la del pago manual); rechazar fechas de cierre futuras; rechazar cobros en efectivo y pagos manuales de un día ya cerrado |
| Decisión previa | **Qué pasa si hay que cobrar después del corte:** bloquear y exigir reabrir el día, o registrarlo en el día siguiente. Hoy las devoluciones sí respetan el corte |
| Se verifica con | `fase4-dinero`: doble envío, cierre con fecha futura y cobros tras el cierre |

### P3. Emisión de cargos

**Estado: implementado el 27-nov-2026, pendiente de tu commit.** Decisiones de Karla: la clave de unicidad es alumno + concepto + periodo, y el nivel sale de `nivel_escolar` (sin nivel, se omite y se avisa).

Qué cambió:
- **Migración nueva `drizzle/migrations/0012_cargos_periodo_unico.sql`** (con snapshot y journal; también `shared/schema.ts` y `drizzle/physical/schema.ts`): columna `charges.periodo` (nullable) e índice único parcial `charges_student_concept_periodo_unique` sobre (alumno, concepto, periodo) para cargos no cancelados con periodo. Las filas existentes quedan con `periodo` NULL, así que el índice no puede fallar al crearse. **Solo se aplicó en la base desechable de QA; no en Cloud SQL.**
- **Q-37:** `generar-mensual` y `charges/generate` guardan el periodo (mensual `AAAA-MM`; cuatrimestral, semestral y anual `ciclo|clave`) y no duplican; responden `ya_existian`. Un cargo cancelado libera el periodo. Los extraordinarios no llevan periodo y pueden repetirse. El índice cubre la carrera entre dos solicitudes simultáneas.
- **Q-38:** `generar-mensual` elige la colegiatura por nivel con el nombre del concepto ("Colegiatura Mensual Primaria"). Alumno sin nivel reconocible o nivel sin concepto: se omite y la respuesta lo lista (`alumnos_omitidos`). Si ningún concepto de colegiatura nombra un nivel, el primero aplica a todos, como antes. Se resuelven los vencimientos de todos los conceptos antes de crear nada: si a un nivel le falta su fecha configurada, responde 422 y no queda nada a medias.
- **Q-33:** `desde-catalogo` y `charges/generate` (precio de catálogo y filtro `nivel_academico`) usan `students.nivel_escolar` (`levelFromNivelEscolar`, mismos patrones que la migración 017) y no el texto de `grado`; sin nivel se omiten (`skipped_without_level`, `omitidos_sin_nivel`) y no se cobran como Primaria. `desde-catalogo` es único por ciclo escolar y responde `already_existed`.
- **Q-09 y Q-39:** `charges/generate` exige `charges.create` (vista previa incluida).
- Pantalla de emisión: el aviso muestra creados, ya existentes y omitidos.

Cambios de contrato que conviene saber:
- `generar-mensual` ahora exige `periodo` con formato `AAAA-MM` (400 si falta) y responde 400 si no hay ningún concepto de colegiatura (antes tomaba el primer concepto cualquiera).
- **Cada concepto de colegiatura por nivel necesita su fecha de vencimiento configurada.** Antes se usaba un solo concepto; ahora, si falta la de un nivel, la emisión completa se rechaza.
- Tres suites existentes creaban alumnos solo con `grado`: `server/tests/charges-generate-product-id.test.ts`, `e2e/27-cargos-emision-persistencia.spec.ts` y `e2e/28-asignacion-precios-real.spec.ts`. Les agregué `nivel_escolar` a las fixtures; las aserciones no cambiaron. Y en `qa/fase4-dinero.spec.ts` reescribí las pruebas de `generar-mensual` al contrato nuevo (configuran los vencimientos de cada nivel y verifican omitidos y rechazo completo).

Verificación: `server/tests/charge-emission.test.ts` (6 pruebas: nivel, concepto por nivel, clave de periodo e índice) pasa. `qa/fase4-dinero` y `qa/fase3-datos`: pasan los casos de `generar-mensual`, `charges/generate`, B-30 y asignación de precios. e2e 27 y 28: 3 de 3. `npm run check` (tsc) y `check:migration-policy` sin errores. Suite de seguridad: 52 archivos y 1349 pruebas. `server/tests` completo: 1519 pasan; las únicas fallas son los 2 archivos que no cargan sin `DATABASE_URL` en mi shell (los mismos de P2; no los reejecuté con la variable).

Pendiente o no verificado de P3:
- **No sé qué trae `nivel_escolar` en los 669 alumnos de producción.** Si hay alumnos con el campo vacío, la primera emisión los omitirá (y lo dirá). La consulta de solo lectura (`SELECT nivel_escolar, count(*) FROM students GROUP BY 1`) no se corrió ni está autorizada.
- **Los conceptos de producción pueden no llevar el nivel en el nombre.** Si tienen una sola colegiatura, aplica a todos; si tienen varias sin nivel en el nombre, se usa la primera (comportamiento anterior). Conviene revisarlo antes de emitir.
- **Migración 0012 sin aplicar en Cloud SQL**; requiere tu visto bueno y el job de migración.
- La asignación de precios sigue creando concepto "unica" con el precio máximo como `monto_centavos` (sin cambio).
- Q-33 (c) queda cubierto solo para conceptos únicos por ciclo y periódicos; `charges/generate` con producto de catálogo no deduplica.
- No revisé la pantalla de asignación de precios a mano.

Detalle original del paquete:

| | |
|---|---|
| Defectos | Q-37 (`generar-mensual` duplica al repetir el periodo), Q-38 (cobra el concepto de Primaria a todos los niveles), Q-33 (asignación de precios: nivel por texto de `grado` y duplicación), Q-39 y Q-09 (`charges/generate` sin permiso de módulo: el asistente crea cargos) |
| Riesgo | **Alto**: duplicar la mensualidad de 48 alumnos y cobrar el precio equivocado por nivel afecta a todas las familias |
| Esfuerzo | L (la unicidad y el nivel tocan varios flujos), con una parte S: la guarda de permiso de `charges/generate` |
| Qué hacer | Unicidad por (alumno, concepto, periodo) con índice en la base y respuesta clara al repetir; deducir el nivel desde `nivel_escolar` y no del texto del grado; elegir el concepto de colegiatura por nivel; exigir `charges.create` en `charges/generate` |
| Decisión previa | La **clave de unicidad** de un cargo (¿puede haber dos cargos del mismo concepto y periodo si son distintos por diseño?) y la fuente del nivel cuando `nivel_escolar` viene vacío |
| Se verifica con | `fase3-datos` (asignación de precios) y `fase4-dinero` (mensual, `charges/generate` como asistente) |
| Nota | Para Q-33 puedes medir el efecto en producción con una consulta de solo lectura sobre `grado` y `nivel_escolar`; no la he corrido |

### P4. Recargos y convenios

**Estado: implementado el 27-nov-2026, pendiente de tu commit.** Decisiones de Karla: los cargos originales de un convenio quedan `reestructurado`, y el recargo se sigue calculando sobre el monto base (sin cambio).

Qué cambió:
- **Q-40:** `surcharge-accrual.ts` ya trata como elegibles los cargos `parcial` (el candidato y la validación). El recargo inicial se calcula sobre lo que falta por pagar (base menos aplicado), como ya hacía el código para ese caso: con 100000 vencidos y 20000 pagados, un 10% da 8000.
- **Q-41, estado:** al crear un convenio de reestructuración (modo A), los cargos originales pasan a `reestructurado` y no a `cancelado`. Sin migración (`estado` es texto libre). El nombre de la acción de auditoría `charge_cancelado_por_plan` no se cambió para no romper la bitácora existente.
- **Q-41, ciclo escolar:** las cuotas heredan el ciclo del cargo origen más reciente; si no hay, y en el modo B (acuerdo a futuro), se deriva de la fecha de inicio (agosto a julio, `schoolCycleForDate`).
- **Efecto en reportes y saldos:** `reestructurado` se excluye ahora donde solo se excluía `cancelado`: reporte de cobranza (dos consultas), reporte financiero (total facturado), antigüedad de saldos, estado de cuenta de familia, opciones de pago manual y auto-match de conciliación. `chargeBalance` y los créditos de familia ya lo trataban como saldo cero.
- `pagar-manual` rechaza un cargo `reestructurado` con 422 (igual que uno cancelado): se cobran sus cuotas.

Cambios de contrato que conviene saber:
- Cuatro pruebas existentes afirmaban `cancelado` en el cargo original; ahora afirman `reestructurado`: `planes-pago.test.ts` (3), `planes-pago-hardening.test.ts` (1) y `e2e/27-planes-pago-flujos-completos.spec.ts` (1). No cambié las aserciones sobre las cuotas canceladas por cancelar un plan, que siguen `cancelado`.
- Los cargos originales ya convertidos antes de este cambio (si los hubo) siguen como `cancelado`. No hay migración de datos; con los datos de producción que dices (sin pagos) no debería haber convenios.

Verificación: `server/tests/convenio-recargo-integrity.test.ts` (3 pruebas); la de recargo con pago parcial falla con el código anterior (`expected 1 to be 2`) y pasa con el nuevo. `server/tests` completo: 1522 pasan; los únicos que no cargan son los 2 archivos sin `DATABASE_URL` en mi shell. Seguridad: 52 archivos y 1349 pruebas. `tsc` sin errores. e2e de planes de pago y caja (09, 24, 27): 10 de 10. `qa/fase4-dinero`: 34 pasan y 2 fallan, de otros paquetes (C-H10 y Q-15).

Pendiente o no verificado de P4:
- **El listado de morosos (`/api/admin/cargos/morosos`) sigue considerando solo `pendiente`**: omite vencidos con pago parcial. Es un tema de carteras y reportes (P8); no lo toqué.
- Otras consultas que cuentan adeudo con listas positivas de estado (`pendiente`, `parcial`) ya excluyen `reestructurado` por construcción; no auditoré las 30 menciones de `cancelado` una por una, solo las negativas que encontré con búsqueda.
- El recargo de un cargo con beca sigue calculándose sobre el monto base (decisión confirmada, sin cambio).
- No revisé a mano las pantallas de convenios ni cómo muestran el estado `reestructurado`; la interfaz no tiene etiqueta propia para ese estado.

Detalle original del paquete:

| | |
|---|---|
| Defectos | Q-40 (un cargo vencido con pago parcial no recibe recargo), Q-41 (los cargos de un convenio quedan `cancelado` y las cuotas sin ciclo escolar) |
| Riesgo | Medio (cobro de menos y datos que se confunden con cancelaciones reales) |
| Esfuerzo | M |
| Qué hacer | Incluir cargos parciales en el cálculo de recargos; marcar los cargos originales como `reestructurado`; heredar el ciclo escolar en las cuotas |
| Decisión previa | Q-41: confirmar el estado deseado de los cargos originales y su efecto en reportes y cuentas por cobrar |
| Se verifica con | `fase4-dinero`: recargo con pago parcial y convenio |

### P5. Aprobaciones

**Estado: implementado el 27-nov-2026, pendiente de tu commit.** Cambios en `server/routes/notifications.ts` y `server/storage.ts`, y una prueba nueva, `server/tests/approval-integrity.test.ts` (5 pruebas).

- **Decidir una sola vez (Q-14):** la actualización de estado es condicional (`status = 'pending'`); una solicitud ya decidida responde 409 `APPROVAL_ALREADY_DECIDED`, también ante dos decisiones simultáneas.
- **Borrar cargos con pagos (Q-42):** aprobar `delete_charge` sobre un cargo con pagos o aplicaciones ya no lo borra: responde 409 `APPROVAL_EXECUTION_FAILED`, deja la solicitud en `pending` y registra `execution_failed` en la bitácora. En general, si la ejecución de un cambio aprobado falla, la solicitud se reabre y no se responde éxito.
- **Bitácora (Q-59):** `GET /api/approvals/logs/:id` valida el identificador (400), la existencia (404) y la regla del historial: superadmin ve todo, administración general ve su escuela y cualquier otro rol solo lo que él pidió (403 en los demás casos).
- **Notificaciones (Q-60):** solo el destinatario puede marcarlas como leídas (404 si no son suyas, 400 si el id no es numérico).

Verificación: las 6 pruebas de `qa/` que antes fallaban por estos defectos ahora pasan; `server/tests` completo pasa (162 archivos y 1504 pruebas; 1 omitida, como antes); la suite de seguridad pasa (52 archivos y 1349 pruebas); `tsc` sin errores.

Pendiente o no verificado de P5:
- La interfaz de aprobaciones no se revisó con las respuestas 409 nuevas; el cliente las recibirá como errores de red y no sé cómo las muestra.
- Los cambios que ejecuta una aprobación (`modify_charge_amount`, `delete_concept`, etc.) siguen identificando la entidad solo por su id: la escuela se validó al crear la solicitud, no al ejecutarla. Es una defensa adicional que dejé fuera para mantener el cambio mínimo.
- La reapertura de una solicitud tras un fallo no es transaccional con la ejecución; es correcta hoy porque cada ejecución es una sola sentencia.
- No corrí los e2e de Playwright (ninguno toca aprobaciones); los correrá el CI.

Detalle original del paquete:

| | |
|---|---|
| Defectos | Q-14 (una solicitud rechazada se puede aprobar después), Q-42 (aprobar `delete_charge` borra el cargo con sus pagos y responde éxito), Q-59 (la bitácora se lee desde otra escuela), Q-60 (cualquiera marca como leída la notificación de otro) |
| Riesgo | **Alto** para Q-42 y Q-14 (se pierde historial de cobro); Medio para Q-59 y Q-60 |
| Esfuerzo | M |
| Qué hacer | Hacer condicional la decisión (`UPDATE ... WHERE status = 'pending'`); no ejecutar el borrado si el cargo tiene pagos o aplicaciones, y devolver error si la ejecución falla; validar escuela y dueño en la bitácora y en las notificaciones |
| Decisión previa | Ninguna. Es la corrección más clara y barata del grupo |
| Se verifica con | `fase1` (aprobar tras rechazar), `fase4` (borrar un cargo con pagos), `fase6` (bitácora y notificación ajenas) |

### P6. Autorización por módulo y por alcance

**Estado, primera parte: implementada el 30-nov-2026, pendiente de tu commit.** Cubre Q-07, Q-10, Q-17 y Q-29, las que no piden decisión de producto. Falta la segunda parte (Q-08, Q-45, Q-58, Q-04).

Qué cambió (`server/routes/misc.ts`, `system.ts`, `assistant.ts` y `conciliacion.ts`, sin migración):
- **Q-07:** guarda de permiso en las seis lecturas. `/api/receivables`, `/api/caja` y `/api/dashboard/contador` piden `receivables.read`; `/api/admin/charges` pide `charges.read`; `/api/admin/dashboard` pide `dashboard.read`; `/api/crm/prospects` pide `crm.read` (y el alta, `crm.update`). Asistente y admisiones siguen entrando donde la matriz de roles les da el permiso (por ejemplo, el asistente lee cargos y el dashboard; admisiones lee cargos y prospectos).
- **Q-10:** `/api/assistant/modules` y `/api/assistant/diagnose` piden `settings.read` o `settings.configure`; con `autoFixConfirmed` se exige `settings.configure`. El asistente, admisiones, el contador y el auxiliar contable reciben 403; administración de campus y superadmin sí.
- **Q-29:** `/api/payment-rules` pide `settings.read` para leer y `settings.configure` para crear.
- **Q-17 (parcial):** `/api/conciliacion/excepciones` y su contador usan el permiso `receivables.read` en lugar de una lista de roles (que incluía `asistente` y roles que no existen). El asistente recibe 403 y el auxiliar contable 200; de paso queda resuelto Q-15 para ese rol.

Cambios de contrato que conviene saber:
- Quien no tenga el permiso recibe 403 donde antes recibía 200: asistente y admisiones en `/api/receivables`, `/api/caja` y `/api/dashboard/contador`; admisiones en `/api/admin/dashboard`; roles sin `crm.read` (administración de campus, contador, auxiliar) en `/api/crm/prospects`. Las pantallas que llamaban esos endpoints con esos roles mostrarán el error (ya lo mostraban en otros casos; ver Q-15).
- **No cambié** `/api/caja/pagos-efectivo` ni `/api/caja/estadisticas-conciliacion`: el asistente las sigue leyendo porque la prueba existente `estadisticas-fiscal-caja-guard.test.ts` (EFC-07) fija ese contrato. Q-17 las marcaba como inconsistentes; **decisión pendiente tuya**: ¿el asistente debe dejar de verlas?

Verificación: `server/tests/module-guards.test.ts` (13 pruebas, matriz de siete roles); con el código anterior fallan 11 y con el nuevo pasan las 13. `server/tests` completo: 1534 pasan, salvo los 2 archivos que no cargan sin `DATABASE_URL` en mi shell. Seguridad: 52 archivos y 1349 pruebas. `tsc` sin errores. e2e completo: 116 pasan y 15 se omiten. Suites QA por separado, con el servidor reiniciado antes de cada una: fase 4, 35 pasan y 1 falla (Q-45); fase 6, 36 pasan y 8 fallan (cifras de reportes, búsqueda, `/cuentas` y la exportación de admisiones: P8, P9, P12 y Q-58); fase 2, 7 pasan; fase 3, 37 pasan y 15 fallan (validaciones y datos: P9 y P10). Ya pasan los casos de Q-10, Q-17 y Q-29, y el de D-18 (admisiones sin dashboard).

Pendiente o no verificado de P6, primera parte:
- Correr las cinco suites QA en una sola invocación contra el mismo servidor da 429 por el límite de peticiones (55 fallas falsas); hay que correrlas por separado o subir `AUTH_RATE_LIMIT_MAX`.
- No revisé a mano las pantallas con los roles que ahora reciben 403 (dashboard de caja, dashboard de admisiones para administración de campus).
- `/api/crm/prospects` ya no sirve a administración de campus; si el dashboard de admisiones debe verlo, hay que dar `crm.read` a ese rol.

**Segunda parte: implementada el 30-nov-2026, pendiente de tu commit.** Cubre Q-08, Q-45, Q-58 y Q-04 con tus decisiones: el administrador de campus solo opera su campus; exportar exige poder consultar; los permisos personalizados tienen techo; y las dos lecturas de caja del asistente y los prospectos del administrador de campus quedan como están.

- **Q-08 y Q-45:** guarda nueva `checkCampusAccess` (`server/routes/shared.ts`) en 11 rutas con `:campusId`: `admin/dashboard`, `admin/students`, `admin/guardians`, `admin/concepts`, `dashboard/comandos`, `riesgo/semaforo`, `conciliacion/transacciones`, `conciliacion/auto-match`, `fiscal/pendientes-cfdi`, `planes-pago` y `calendario/eventos`. Quien no es administración general ni superadmin recibe 403 si el campus no es el de su sesión; el campus de otra escuela se rechaza para todos. `families` y `becas-auto` ya eran estrictos.
- **Q-58:** las exportaciones de contable (`fiscal.read`), consejo (`financial.read`), riesgo (`receivables.read`) y admisiones (`admissions.read`) piden además ese permiso de lectura. Los otros cuatro reportes ya lo cumplían. Efecto: admisiones deja de exportar consejo, contable y riesgo; administración general y contador dejan de exportar el de admisiones.
- **Q-04:** `customPermissionsDenial` (`server/lib/user-authorization.ts`): al crear o editar un usuario, solo se otorgan permisos con formato `modulo.accion` que el otorgante ya tiene (403 si no, 400 si el formato es inválido). El administrador de campus ya no da `system.configure` ni `security.configure`.

Cambios de contrato: tres pruebas existentes usaban un contrato anterior y se ajustaron sin tocar sus aserciones: `custom-permissions.test.ts` (los permisos de ejemplo ahora son del rol del otorgante), `assistant-export.test.ts` EXP-19 (usa un administrador de campus, que sí consulta admisiones) y el mock de `barrido-simulados.test.ts` (agrega `checkCampusAccess`).

Verificación: `server/tests/access-scope.test.ts` (7 pruebas con siete tipos de usuario); con el código anterior fallan 6 de 7 (la que pasa es la de la administración general, que ya cruzaba campus). Suite de seguridad: 1349 pasan. QA fase 4: **36 de 36**. QA fase 6: D-35 y D-18 ya pasan (quedan 6 fallas de cifras y `/cuentas`). QA fase 1: A-32 ya pasa. e2e completo: 116 pasan y 15 se omiten.

Detalle original del paquete:

| | |
|---|---|
| Defectos | Q-07 (seis lecturas sin guarda), Q-08 y Q-45 (cruce de campus), Q-10 (asistente ejecuta diagnóstico con reparación automática), Q-29 (el asistente crea reglas de pago), Q-58 (admisiones exporta reportes que no puede consultar), Q-17 (el asistente lee excepciones bancarias), Q-04 (un administrador de campus otorga permisos de sistema) |
| Riesgo | **Alto** para Q-10, Q-29 y Q-04 (escritura sin permiso o escalada); Medio para el resto (lectura de datos financieros por roles sin permiso) |
| Esfuerzo | L, partible en dos: una parte S/M con las guardas que no piden decisión (Q-07, Q-10, Q-29, Q-17) y otra con las que sí (Q-08, Q-45, Q-58, Q-04) |
| Qué hacer | Agregar `hasPermissionForUser` en las rutas sin guarda; comparar el campus de la URL con el de la sesión; alinear el permiso de exportación con el de consulta; poner un techo a `custom_permissions` |
| Decisión previa | (1) ¿Un administrador de campus puede operar otro campus de su escuela? (2) ¿Asistente y admisiones deben leer reportes financieros? (3) ¿Se alinea exportar con consultar? Recomiendo que sí, porque hoy exportar abre datos que consultar niega |
| Se verifica con | `fase1` y `fase2` (matriz de roles), `fase6` (exportaciones) |
| Nota | El ruido de 403 de la fase 2 (`onboarding-status` y `excepciones/count` para roles sin permiso) se resuelve aquí también |

### P7. Credenciales, sesión y cuentas

**Estado, primera parte: implementada el 30-nov-2026, pendiente de tu commit.** Cubre Q-20, Q-49, Q-02, Q-03 y Q-51, las que no piden decisión de producto. Sin migración. Faltan Q-52, Q-01, Q-06 y Q-50 (ver abajo).

Qué cambió:
- **Q-20:** el alta de alumno (`POST /api/admin/students`) usa una lista blanca de columnas (`server/lib/student-input.ts`). `id`, `username`, `password_hash`, `campus_id`, `tenant_id`, `nombre_completo` y las marcas de tiempo del cuerpo se descartan en silencio; campus y escuela salen de la sesión.
- **Q-49:** `username` y `password_hash` del alumno ya no viajan al navegador. `storage.ts` devuelve el alumno sin credenciales (`StudentPublic`) en `getStudentsByCampus`, `getStudentScoped`, `getPendingChargesByGuardian`, `getPaymentsByGuardian` y `getPaymentsByCampus`. Además, tres consultas `SELECT * FROM students` de `admin.ts` ahora piden columnas explícitas (`STUDENT_PUBLIC_COLUMNS_SQL`). La primera versión de la corrección no cubría el historial de pagos del tablero; la suite QA lo detectó y quedó corregido.
- **Q-02:** `POST /api/users` valida el formato del correo (400), exige contraseña de 12 caracteres y 72 bytes como máximo (400) y responde 409 si el correo ya existe (antes: 500).
- **Q-03:** el cambio voluntario de contraseña del personal (`PUT /api/profile/password`) exige esa misma política (`server/lib/password-policy.ts`). Antes solo se exigía al cambiar la contraseña temporal inicial. La contraseña generada por la interfaz ya tiene 12 caracteres, así que ese flujo no se rompe.
- **Q-51:** `PUT /api/guardian/profile` rechaza un correo vacío o sin formato (400) o ya usado por otro tutor de la escuela (409), y un nombre vacío. Con eso un tutor ya no puede quedarse sin poder entrar.

Cambios de contrato que conviene saber:
- Quien creaba usuarios con contraseñas cortas o cambiaba la suya a algo corto recibe 400.
- Un correo repetido al crear usuario responde 409 con el mensaje "Ya existe un usuario con ese correo"; la comparación es en toda la base, no solo en tu escuela.
- Fixtures cambiados, sin tocar sus aserciones: `server/tests/password-changed-at.test.ts` (la contraseña nueva ahora tiene 13 caracteres), `server/safety-tests/user-routes-policy.test.ts` (el alta incluye correo y contraseña válidos y el SELECT de duplicados no devuelve filas) y `qa/fase1-acceso.spec.ts` (los usuarios que crea la suite usan una contraseña ficticia de 20 caracteres).

Verificación: `server/tests/credential-hygiene.test.ts` (5 pruebas); con el código anterior fallan las 5 y con el nuevo pasan. `server/tests` completo: 1538 pasan, salvo los 2 archivos sin `DATABASE_URL` en mi shell. Seguridad: 52 archivos y 1349 pruebas. `tsc` sin errores. e2e completo (antes del último ajuste de `getPaymentsByGuardian`): 116 pasan y 15 se omiten; repetido después, ver más abajo. Suites QA por separado con el servidor reiniciado: fase 1, 47 pasan y 9 fallan (A-08 es Q-01; A-32 es Q-04; A-50 es Q-05; H-A05 es Q-06); fase 5, 17 pasan y 6 fallan (liga mágica, Q-50 y Q-52). Ya pasan A-38 (Q-03), el tablero sin columnas de credenciales (Q-49) y la validación del correo del perfil (Q-51).

**Segunda parte: decisiones de Karla del 30-nov-2026, implementadas y pendientes de commit.**
- **Q-52 (tutores sin contraseña propia):** `PUT /api/guardian/profile/password` responde 410 (`GUARDIAN_PASSWORD_RETIRED`) y la pestaña "Cambiar Contraseña" se oculta al tutor. Se eliminó el código anterior del cambio (está en el historial de git). Efecto: mientras `SSO_ONLY` siga apagado, un tutor con contraseña temporal no puede cambiarla desde EduPay. `password-changed-at.test.ts` (PCA-04) ahora reproduce el cambio de contraseña con un UPDATE directo para seguir probando la invalidación de sesiones, y `qa/fase5-portal` espera 410.
- **Q-06 (superadmin sin escuela):** la cuenta sin escuela puede configurar su 2FA y editar su perfil (`userInSessionScope` reconoce la propia cuenta, decidido con la fila de la base), crear usuarios por `/api/super-admin/create-user` indicando `tenant_id` y `campus_id` (deben corresponder; 400 si faltan y 404 si no coinciden) y restablecer contraseñas de cualquier escuela. Esa ruta ahora acepta también `name` y `password_hash` (como las demás rutas de usuarios) y aplica la política de correo y contraseña. `qa/fase1-acceso` H-A05 se reescribió: sin 2FA verificado la API responde 403 `TWOFA_SETUP_REQUIRED` (diseño de A-11); la ruta con sesión verificada se prueba en `server/tests/access-scope.test.ts` (AS-04).
- **Q-01 (cierre de sesión):** queda abierto por tu decisión.

Pendiente de P7, con decisión tuya (resto):
- **Q-52:** política de contraseña del tutor (hoy acepta 1 carácter). ¿12 caracteres o la actual con SSO?
- **Q-01:** no existe cierre de sesión que revoque el token. Hay que decidir cómo: una columna nueva de "sesiones válidas desde", o reutilizar `password_changed_at` (que cierra también las demás sesiones del usuario).
- **Q-06:** cómo se usa el superadmin sin escuela en producción (afecta el acceso de emergencia de `SSO_ONLY`).
- **Q-50:** el teléfono del perfil se guarda en `telefono` pero el perfil muestra `celular`; ¿cuál es el campo correcto?

Pendiente o no verificado: no revisé a mano las pantallas de usuarios ni del perfil del tutor con los mensajes de error nuevos.

Detalle original del paquete:

| | |
|---|---|
| Defectos | Q-20 (el alta de alumno guarda `id`, `password_hash` y `username` del cuerpo), Q-49 (el tablero del tutor envía `username` y `password_hash` de cada alumno), Q-01 (no existe cierre de sesión en el servidor), Q-02 y Q-03 y Q-52 (contraseñas de 1 carácter y correos sin validar), Q-51 (un correo vacío deja al tutor sin poder entrar), Q-06 (superadmin sin escuela) |
| Riesgo | **Alto** para Q-20 y Q-49 (podrían combinarse y entregar un hash al navegador); Alto para Q-51 (bloqueo de cuenta) y Q-06 (bloquea el acceso de emergencia de `SSO_ONLY`); Medio para el resto |
| Esfuerzo | M a L |
| Qué hacer | Lista blanca de columnas en el alta de alumno; un serializador que nunca incluya columnas de credenciales en respuestas al cliente; endpoint de cierre de sesión que invalide el token; una política de contraseña única (hoy el personal exige 12 y el resto 0); validar el correo del perfil; permitir 2FA y perfil a un superadmin sin escuela |
| Decisión previa | Política de contraseña para tutores (¿12 caracteres o la actual con SSO?); cómo se usa el superadmin sin escuela en producción |
| Se verifica con | `fase1` (usuarios, 2FA, logout, superadmin sin escuela), `fase3` (alta masiva), `fase5` (tablero, perfil y contraseña) |

### P8. Cifras confiables en dashboards y reportes

**Estado: implementado el 30-nov-2026, pendiente de tu commit.** Cubre Q-53, Q-54, Q-55, Q-56 y Q-57, con las definiciones que confirmaste: **cartera pendiente** = saldo neto (monto menos beca, más recargo, menos lo aplicado) de los cargos abiertos; **vencida** = la parte con vencimiento anterior a la fecha escolar de hoy, parciales incluidos; **alumno con adeudo** = saldo neto pendiente mayor a cero. Sin migración.

Una sola definición, en la librería nueva `server/lib/portfolio.ts` (`OPEN_BALANCES_SQL`, `portfolioTotalsSql`, `studentRiskSql`). Un **cargo abierto** es el que no está pagado, cancelado, reestructurado ni condonado (agregué `condonado`: un cargo condonado ya no se debe). El saldo es el mismo que usa el cobro (`chargeBalance`).

Dónde se aplicó:
- **Dashboard administrativo** (`/api/admin/dashboard/:campusId`): por cobrar, vencido y alumnos con adeudo desde la cartera; **alumnos activos** pasa a ser el número de alumnos con status `activo` (antes, los que tenían algún cargo en el ciclo: por eso mostraba 105 y no 117); alertas de riesgo y desglose por nivel (antes dependían de un estado `vencido` que nada asigna).
- **Reporte del consejo:** `pendiente` y `vencido` reales (antes, `facturado - ingresos` del periodo y un 40% inventado del pendiente); top de deudores con una fila por alumno y su saldo neto.
- **Dashboard del contador:** pendiente, vencido y alumnos con saldo desde la cartera (antes, suma en memoria de montos base de cargos `pendiente`).
- **Antigüedad de saldos:** ya calculaba el saldo neto; solo se agregó `condonado`.
- **Semáforo y reporte de riesgo** (incluido el alias sin `campusId`, que es el que usa la interfaz): una sola consulta compartida, con adeudo por alumno desde la cartera y la tasa de pago con conteos separados. Antes unía pagos, cargos y tutores en una sola consulta, de modo que el adeudo se multiplicaba (24 veces en el caso de 2 tutores con 3 pagos históricos) y el cargo con pago parcial no aparecía. Ahora hay una sola fila por alumno y el tutor mostrado es el responsable de pago.
- **Morosos, comandos (y su alias) y el alias del dashboard:** misma cartera; morosos incluye los parciales.

Cambios de contrato que conviene saber:
- Las cifras de **pendiente, vencido y top de deudores del consejo** ya no dependen del periodo seleccionado: son la cartera actual del campus.
- El **semáforo de riesgo** pasa de una fila por alumno y tutor a una fila por alumno.
- Los números del dashboard y los reportes **van a cambiar** respecto a lo que mostraban antes; es lo esperado: antes sumaban montos base sin beca ni recargo ni pagos.

Verificación: `server/tests/portfolio-consistency.test.ts` (8 pruebas sobre un campus controlado con cifras calculadas a mano: cargos vencido, con beca y parcial, por vencer, cancelado, reestructurado, condonado, pagado, alumno inactivo y un alumno con 2 tutores y 3 pagos históricos); con el código anterior fallan las 7 que ya existían al probarse y con el nuevo pasan las 8. `server/tests`: 1569 pasan, salvo los 2 archivos sin `DATABASE_URL` en mi shell. Seguridad: 52 archivos y 1349 pruebas. `tsc` sin errores. e2e completo: 116 pasan y 15 se omiten. QA fase 6: **43 pasan y 1 falla** (la ruta pública `/cuentas`, que es del paquete P12); ya pasan las cuatro de cifras, las dos de semáforo y la de exportación de admisiones. Fase 4: 36 de 36. Fase 2: 7 de 7.

Pendiente o no verificado de P8:
- El **asistente** (`server/assistant-actions.ts`) tiene sus propias consultas de pendiente y morosidad que no se unificaron; sus cifras pueden diferir de las pantallas.
- El **dashboard del contador** calcula los ingresos con pagos en estado `completado`, y el resto del sistema usa `exitoso`; no lo toqué ni verifiqué si siempre sale en cero.
- La **antigüedad de saldos** limita el detalle a 5000 filas, y su total es la suma de ese detalle; con más de 5000 cargos abiertos el total se truncaría.
- No revisé a mano las pantallas con las cifras nuevas ni comparé contra datos reales de producción.

Detalle original del paquete:

| | |
|---|---|
| Defectos | Q-54 (riesgo y semáforo inflan el adeudo), Q-55 (omiten cargos vencidos con pago parcial), Q-53 (la cartera pendiente cambia entre cuatro pantallas), Q-56 (el vencido cambia entre tres), Q-57 (conteos del dashboard) |
| Riesgo | **Alto** una vez haya cargos: el semáforo y el reporte de riesgo son los que usaría cobranza, y hoy multiplican el adeudo (13.8 veces) y pintan en verde a un deudor |
| Esfuerzo | L |
| Qué hacer | Una sola función de cartera (basada en el saldo único de P1) que usen dashboard, consejo, contador, antigüedad y riesgo; reescribir el cálculo de riesgo con subconsultas agregadas por cargo, sin unir pagos y tutores en una sola consulta; incluir cargos parciales |
| Decisión previa | **Definiciones:** qué es "pendiente" y "vencido" (fecha de corte, ciclo, neto o bruto de beca) y qué significa "alumno con adeudo" |
| Se verifica con | `fase6`: coincidencia entre reportes y contra la base, y el caso controlado de 2 tutores |
| Dependencias | Después de P1 |

### P9. Validaciones y errores 500

**Estado: implementado el 30-nov-2026, pendiente de tu commit.** Cubre Q-19, Q-23, Q-24, Q-25, Q-26, Q-27, Q-28, Q-30, Q-48, Q-50 y Q-61. Sin migración. Q-29 ya se había resuelto en P6.

Qué cambió (`server/routes/admin.ts`, `guardian.ts`, `misc.ts`, `users.ts`, `auth.ts`, `shared.ts`, `server/index.ts`, `storage.ts` y la librería nueva `server/lib/config-input.ts`):
- **Q-19:** el alta de alumno rechaza una CURP sin formato oficial y un `status` fuera de activo, baja, suspendido o egresado (400); guarda la CURP en mayúsculas.
- **Q-24:** crear un concepto exige nombre, tipo, periodicidad y un monto entero de centavos mayor o igual a cero (400); editar solo cambia los campos enviados, de modo que editar sin `iva` ya no lo pone en `false`.
- **Q-25:** `PATCH /api/products/:id` exige un `activo` booleano (400); esa ruta solo activa o desactiva.
- **Q-26:** la información institucional rechaza un RFC sin formato (3 o 4 letras, 6 dígitos y homoclave) y un correo sin formato.
- **Q-27:** las fechas de vencimiento exigen día de 1 a 28, meses del año en minúsculas sin repetir y `concepto_id` válido; una segunda regla activa del mismo concepto que comparta un mes responde 409. Se resolvió con una comprobación en la ruta y no con un índice único, porque los meses se guardan como texto JSON; dos solicitudes simultáneas podrían colarse. La edición (`PUT`) no se tocó.
- **Q-28:** `due-date-periods` con cuerpo vacío responde 400.
- **Q-30:** un evento de calendario exige título y una fecha real (400); completar un evento inexistente o de otro campus responde 404.
- **Q-48:** el historial de ligas con un id que no es número responde 400.
- **Q-23:** un archivo de tipo no permitido responde 400 (antes 500); un archivo demasiado grande, 413.
- **Q-61:** la búsqueda global quita los bytes nulos y trata `%`, `_` y `\` como texto literal.
- **Q-50:** `PUT /api/guardian/profile` guarda el teléfono también en `celular`, que es lo que el perfil muestra (máximo 20 caracteres).
- **Hallazgo adicional:** el manejador global de errores de `server/index.ts` volvía a lanzar el error después de responder; Express cerraba entonces el socket y la siguiente petición de esa conexión recibía `ECONNRESET`. Ahora solo registra los errores de servidor (5xx).

Cambios de contrato que conviene saber:
- Los datos que antes se guardaban sin validar (CURP, RFC, correo institucional, meses, títulos) ahora devuelven 400 con un mensaje. La pantalla correspondiente mostrará ese error.
- Solo se aceptan los cuatro status de alumno del catálogo del esquema (`activo`, `baja`, `suspendido`, `egresado`); no revisé si alguna pantalla envía otro valor.
- `server/tests/institutional-info-guard.test.ts` usaba un RFC de 9 caracteres sin formato válido y esperaba el prefijo `RFADM`; ahora usa un RFC válido (`RFAD` más 6 dígitos y `XYZ`) y espera el prefijo `RFAD`. La aserción sigue siendo que el RFC se actualiza.

Verificación: `server/tests/input-validation.test.ts` (11 pruebas); con el código anterior fallan las 11 y con el nuevo pasan. `server/tests` completo: 1549 pasan, salvo los 2 archivos sin `DATABASE_URL` en mi shell. Seguridad: 52 archivos y 1349 pruebas. `tsc` sin errores. e2e completo: 116 pasan y 15 se omiten. Suites QA por separado con el servidor reiniciado: fase 3, 52 pruebas con 7 fallas que son de P10, P11 y P12 (nombre completo al editar, importación legada, BOM, becas, validación de integridad y estatus de escuela); fase 5, 19 pasan y 4 fallan (liga mágica y la contraseña del tutor); fase 6, 37 pasan y 7 fallan (cifras de reportes, exportación de admisiones y `/cuentas`). Ya pasan los casos de CURP y status al crear, conceptos, productos, información institucional, fechas y periodos de vencimiento, calendario, `.txt` en importaciones, teléfono del perfil y búsqueda.

Pendiente o no verificado de P9:
- No revisé a mano las pantallas con los mensajes de error nuevos.
- La edición de fechas de vencimiento (`PUT due-dates-complete`) y de periodos no recibió las mismas validaciones.
- El resto de las rutas de configuración no se auditó para otros 500 por falta de validación.

Detalle original del paquete:

| | |
|---|---|
| Defectos | Q-19, Q-23, Q-24, Q-25, Q-26, Q-27, Q-28, Q-30, Q-48, Q-50, Q-61 |
| Riesgo | Medio y Bajo: el servidor responde 500 o acepta datos inválidos (CURP, RFC, correo, fechas, meses, título de evento, `activo`, byte nulo) y una regla duplicada que fallará después al emitir cargos |
| Esfuerzo | M en conjunto, S por cada ruta |
| Qué hacer | Esquemas de validación (zod) en cada ruta y que respondan 400; índice único para evitar dos reglas de vencimiento activas por concepto y mes; escapar comodines en la búsqueda; que el PUT del perfil actualice el campo que el perfil muestra |
| Decisión previa | Ninguna |
| Se verifica con | `fase3` y `fase5` y `fase6` (casos de validación) |

### P10. Importaciones y datos de alumnos

**Estado: implementado el 30-nov-2026, pendiente de tu commit.** Cubre Q-12, Q-21 y Q-22. Sin migración y sin dependencias nuevas.

Qué cambió (`server/routes/admin.ts`, `server/routes/payments.ts` y dos librerías nuevas):
- **Q-22:** la importación incremental (`/api/import/data/...`) quita el BOM de UTF-8 antes de leer el CSV. Con el código anterior, un archivo con BOM importaba 0 de 2 filas.
- **Q-21, lectura:** la importación legada del botón de Estudiantes usa un lector de CSV real (`server/lib/csv-parse.ts`, RFC 4180): comas y saltos de línea entre comillas, comillas escapadas, CRLF y BOM.
- **Q-21, nombres:** el "Nombre Completo" se separa en nombres, apellido paterno y materno (`server/lib/student-name.ts`). Es una heurística: con coma se lee "Apellidos, Nombres"; sin coma y con 3 o más términos, los dos últimos son apellidos; con 2, nombre y apellido paterno. `nombre_completo` se compone con esas partes.
- **Q-21, duplicados:** reimportar el mismo archivo no duplica. Se omite al alumno cuyo nombre completo (sin distinguir mayúsculas) o CURP ya existe en el campus; la respuesta trae `skipped_duplicates`. La inserción deja de usar `RETURNING *` para no devolver credenciales.
- **Q-12:** al editar `nombres` o un apellido, `nombre_completo` se recompone; editar otro dato no lo toca.

Decisión previa: no retiré la importación legada. Arreglarla es más seguro que borrar una función sin tu confirmación. La importación incremental ya trae apellidos en columnas separadas, así que sigo recomendando usar solo esa a futuro.

Cambios de contrato que conviene saber:
- Un alumno importado por la vía legada ahora queda con apellidos separados; antes quedaba todo en `nombres`. La separación es una suposición: un nombre de pila compuesto sin coma ("Juan Carlos López") se parte como "Juan" y "Carlos López"; conviene revisar la primera carga.
- Los alumnos ya importados antes de este cambio siguen con el nombre completo dentro de `nombres`; no hice migración de datos.
- La duplicación se detecta por nombre completo exacto o CURP: dos alumnos distintos con el mismo nombre en el mismo campus ya no se pueden importar juntos por esta vía.

Verificación: `server/tests/student-import-integrity.test.ts` (5 pruebas); con el código anterior fallan SI-03, SI-04 y SI-05 (con BOM importaba 0 de 2) y pasan con el nuevo. `server/tests` completo: 1554 pasan, salvo los 2 archivos sin `DATABASE_URL` en mi shell. Seguridad: 52 archivos y 1349 pruebas. `tsc` sin errores. e2e completo: 116 pasan y 15 se omiten. QA fase 3, con el servidor reiniciado: 49 pasan y 3 fallan, todas de otros paquetes (B-31 es Q-11; B-43 es Q-31; B-57 es Q-32). Ya pasan B-04, B-06 y las dos de BOM y `.txt` de B-18.

Pendiente o no verificado de P10:
- No revisé a mano la pantalla de Estudiantes ni el botón de importación con un archivo real de Excel.
- No probé XLSX en la vía legada: la corrección es del CSV.
- La importación incremental sigue sin su propio lector de CSV (usa `XLSX.read`); solo se corrigió el BOM.

Detalle original del paquete:

| | |
|---|---|
| Defectos | Q-21 (importación legada: comas entre comillas, nombre sin separar y duplicados), Q-22 (CSV con BOM falla completo), Q-12 (`nombre_completo` desactualizado al editar) |
| Riesgo | Medio: afecta la carga masiva de datos y la consistencia del nombre entre pantallas |
| Esfuerzo | M |
| Qué hacer | Quitar el BOM antes de leer el archivo; usar un parser de CSV real; separar apellidos o retirar la importación legada y dejar solo la incremental; recomponer `nombre_completo` en cada edición |
| Decisión previa | ¿Se retira la importación legada del botón de Estudiantes en favor de la incremental? |
| Se verifica con | `fase3` (importaciones y edición de alumno) |

### P11. Menú, permisos de pantalla y ligas mágicas

| | |
|---|---|
| Defectos | Q-11 (administración general y contador sin lectura de Becas y Configuración de Pagos), Q-15 (16 enlaces que abren pantallas con 403), Q-16 (la pantalla de inicio llama a un endpoint retirado), Q-18 (403 repetidos por el contador de excepciones), Q-31 (validación de integridad cuenta becas de otro campus), Q-13 (la liga mágica no lleva `campus_id`), Q-46 (asistente y admisiones emiten ligas de pago), Q-47 (un GET gasta un uso de la liga) |
| Riesgo | Medio: pantallas rotas para roles concretos y un acceso por liga que no sirve para pagar |
| Esfuerzo | M |
| Qué hacer | Alinear los permisos con lo que el menú ofrece (dar `settings.read` y `scholarships.read` o quitar el enlace); que el menú use los mismos permisos que el servidor; retirar la llamada a `admissions-report`; agregar `campus_id` al token de la liga y no consumir un uso en un GET |
| Decisión previa | ¿Administración general debe leer Becas y Configuración de Pagos? ¿Existirán ligas mágicas después de `SSO_ONLY`? Si no, Q-13, Q-46 y Q-47 se resuelven cerrándolas |
| Se verifica con | `fase2` (matriz de roles), `fase5` (ligas) |

### P12. Limpieza y deuda técnica

| | |
|---|---|
| Defectos | Q-05 (los endpoints de mantenimiento de BD responden siempre 500), Q-32 (`update-school-status` responde éxito sin cambiar nada), Q-62 (`/cuentas` pública con cifras inventadas) |
| Riesgo | Bajo a Medio |
| Esfuerzo | S a M |
| Qué hacer | Reparar o retirar los endpoints de mantenimiento (columna `tablename` y tabla `sessions`); hacer que `update-school-status` actualice de verdad o devuelva 501; retirar `/cuentas` y `/cuentas-standalone`; borrar las páginas huérfanas y el router heredado de Replit; corregir la ruta duplicada de `audit-log` |
| Decisión previa | Q-05: reparar o retirar el mantenimiento manual |
| También conviene | Agregar las pruebas de correo (`vitest.email.config.ts`, 172 pruebas) al CI, que hoy no las corre, y que la suite de seguridad defina por sí sola las variables falsas que necesita |

## Decisiones de producto pendientes, consolidadas

| # | Decisión | Paquetes |
|---|---|---|
| 1 | Confirmar que la beca aplica en todos los canales de cobro | P1 |
| 2 | Cobros después del cierre de caja: bloquear o permitir con reapertura | P2 |
| 3 | Clave de unicidad de un cargo y fuente del nivel académico | P3 |
| 4 | Estado de los cargos originales de un convenio | P4 |
| 5 | Si un administrador de campus puede operar otro campus de su escuela | P6 |
| 6 | Si asistente y admisiones leen reportes financieros, y alinear exportar con consultar | P6 |
| 7 | Política de contraseña de tutores y uso del superadmin sin escuela | P7 |
| 8 | Definiciones de cartera pendiente, vencido y "alumno con adeudo" | P8 |
| 9 | Retirar o conservar la importación legada de alumnos | P10 |
| 10 | Permisos de Becas y Configuración de Pagos para administración general y contador | P11 |
| 11 | Ligas mágicas después de `SSO_ONLY` (cómo entra la app móvil de tutores) | P7, P11 |
| 12 | Reparar o retirar el mantenimiento manual de base de datos | P12 |

## Índice: cada defecto en su paquete

| Paquete | Defectos |
|---|---|
| P1 | Q-34, Q-35 |
| P2 | Q-36, Q-43, Q-44 |
| P3 | Q-09, Q-33, Q-37, Q-38, Q-39 |
| P4 | Q-40, Q-41 |
| P5 | Q-14, Q-42, Q-59, Q-60 |
| P6 | Q-04, Q-07, Q-08, Q-10, Q-17, Q-29, Q-45, Q-58 |
| P7 | Q-01, Q-02, Q-03, Q-06, Q-20, Q-49, Q-51, Q-52 |
| P8 | Q-53, Q-54, Q-55, Q-56, Q-57 |
| P9 | Q-19, Q-23, Q-24, Q-25, Q-26, Q-27, Q-28, Q-30, Q-48, Q-50, Q-61 |
| P10 | Q-12, Q-21, Q-22 |
| P11 | Q-11, Q-13, Q-15, Q-16, Q-18, Q-31, Q-46, Q-47 |
| P12 | Q-05, Q-32, Q-62 |

Total: 62 defectos, 12 paquetes (2 + 3 + 5 + 2 + 4 + 8 + 8 + 5 + 11 + 3 + 8 + 3 = 62).

## Lo que este plan no resuelve

- **Los hallazgos de agentes no reproducidos** (por ejemplo, el re-timbrado de CFDI, el pago de varios cargos con fallo a la mitad, o la visibilidad de las pruebas de correo) dependen de Stripe, Facturapi o un proveedor de correo y siguen pendientes de probarse.
- **Interfaz:** casi todo se probó por API; los textos de error, el diseño y los flujos de varios pasos no se evaluaron.
- **Estimaciones de esfuerzo:** son orientativas. Los paquetes P3, P6 y P8 podrían crecer al abrir el código.

## Siguiente paso

1. **Conservar las pruebas de QA.** Los scripts viven en la carpeta temporal de la sesión y se perderían. Puedo copiarlos al repositorio como pruebas de regresión (sin dependencias nuevas), de modo que cada paquete cierre cuando sus pruebas pasen. Esto agrega archivos al repositorio, así que necesito tu aprobación.
2. **Responder las decisiones** de la tabla anterior, empezando por las de la ola 1 y 2: la 1, la 2, la 3 y la 5.
3. **Elegir el primer paquete.** Recomiendo empezar por P5 (aprobaciones): es la corrección más clara, barata y sin decisiones previas, y evita la pérdida de historial de cobro.
