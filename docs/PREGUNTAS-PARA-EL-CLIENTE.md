# Preguntas abiertas para la reunión con el cliente

**Creado:** 28-dic-2026. **Se actualiza** cada vez que aparece una decisión que no le toca al equipo de desarrollo.
**Para qué sirve:** reunir en un solo lugar lo que hay que preguntarle a la escuela antes de cambiar cifras, pantallas o reglas. Cada pregunta trae las opciones, la recomendación del equipo y un espacio para la respuesta.
**Cómo se usa:** el equipo agrega preguntas con el siguiente número libre; no se renumera. Al responder, se llena "Respuesta del cliente" y "Fecha", y la pregunta pasa a la sección "Respondidas". Nada se implementa sobre una pregunta abierta.

Referencias: `docs/DECISIONES-CIFRAS-FINANCIERAS.md` (cifras, 7-dic-2026), `docs/INVENTARIO-VISTAS.md` (pantallas) y `docs/PLAN-UNIFICACION-PANTALLAS.md` (cómo se unirán).

## A. Cifras financieras

| Id | Pregunta | Opciones | Recomendación del equipo | Respuesta del cliente | Fecha |
|---|---|---|---|---|---|
| P-01 | ¿Qué monto cuenta como "facturado"? Hoy tablero, consejo y Reportes financieros suman el monto base del cargo, sin descontar beca ni sumar recargo. | (a) Monto base. (b) Monto menos beca, más recargo (igual que el saldo de la cartera). | (b): así facturado, cobrado y saldo hablan del mismo dinero. Cambia las cifras visibles de las tres pantallas. | | |
| P-02 | ¿Los cargos cancelados, reestructurados y condonados cuentan como facturados? Hoy tablero y consejo los incluyen; Reportes financieros no. | (a) No cuentan. (b) Sí cuentan. | (a): un cargo cancelado no se va a cobrar y baja artificialmente la tasa de cobro. | | |
| P-03 | ¿El "facturado del mes" se cuenta por fecha de vencimiento o por fecha de emisión del cargo? Hoy el tablero usa vencimiento; consejo y centro de comandos usan emisión. | (a) Vencimiento. (b) Emisión. | (a): responde "lo que debía cobrarse este mes". Si la escuela emite todo el ciclo en agosto, la emisión muestra un agosto enorme y los demás meses en cero. Depende de cómo emite la escuela. | | |
| P-04 | ¿Qué cuenta como "cobrado"? | (a) Solo pagos confirmados (estado exitoso). (b) También pagos pendientes de conciliar, por ejemplo una transferencia que aún no se concilia. | (a), que es lo vigente desde el 7-dic. | | |
| P-05 | ¿El índice de morosidad (%) se compara contra lo facturado del ciclo completo o contra lo facturado hasta hoy? ¿Se muestra en porcentaje, en pesos o en ambos? | Ciclo completo / hasta hoy; % / pesos / ambos | Ciclo completo, en pesos y en porcentaje (vigente). | | |
| P-06 | Pagos en efectivo de más (excedente): ¿qué se hace con el sobrante? | Saldo a favor de la familia / aplicar al siguiente cargo / rechazar | Saldo a favor de la familia. La regla sigue sin cerrarse y afecta cuánto cuenta como cobrado. | | |
| P-07 | ¿Cuántos decimales y qué tope se usan en las tasas de cobro? Reportes financieros muestra un decimal; las demás pantallas muestran enteros con tope de 100. | Entero con tope 100 / un decimal | Entero con tope 100, para que el mismo mes muestre el mismo número. | | |
| P-08 | ¿Qué regla define a un alumno "moroso" o "en riesgo"? Hoy hay tres: cargo con más de 60 días vencido (tablero), puntaje del reporte de Riesgo y la regla narrativa del Consejo. | Una de las tres, o una nueva | Una sola regla, la que la escuela use en la práctica para llamar a una familia. | | |

## B. Pantallas y funciones

| Id | Pregunta | Opciones | Recomendación del equipo | Respuesta del cliente | Fecha |
|---|---|---|---|---|---|
| P-09 | Notificaciones: hoy no envía nada. ¿La escuela quiere envío automático de recordatorios? ¿Por qué canal (correo, WhatsApp, SMS)? ¿Con qué calendario (antes del vencimiento, el día, después)? | Sí, con canal y calendario / no por ahora | Mientras no exista el envío, la pantalla se oculta del menú (decidido internamente el 28-dic). | | |
| P-10 | Importación de datos: la pantalla anuncia 9 plantillas y el servidor solo importa 2. ¿Qué cargas masivas necesita la escuela de verdad? | Solo alumnos y familias / también becas, cargos, pagos, otras | Una sola pantalla con las 2 plantillas reales; agregar otras solo si la escuela las pide. | | |
| P-11 | Recargos por pago tardío: hoy existen tres mecanismos (un 5 % fijo al emitir el cargo, reglas configurables en Configuración de pagos y un botón que aplica recargos). ¿Cuál es la regla real de la escuela? | Porcentaje fijo / reglas por concepto y días / ambos | Una sola regla configurable, visible para quien cobra. | | |
| P-12 | Roles: ¿qué puede hacer cada rol en cobranza y caja? Hoy el contador general y el auxiliar contable ven botones de escritura que el servidor rechaza, y existen en el código dos roles (`caja` y `auxiliar_caja`) que no se pueden asignar. | Definir una matriz rol por acción / crear un rol de cajero | Que el equipo proponga la matriz y la escuela la corrija. | | |
| P-13 | Becas: las secciones Documentos, Ahorro y Auditar, y los reportes en PDF y Word, hoy son simulados. ¿La escuela los necesita? | Construirlos / retirarlos | Retirarlos hasta que la escuela confirme el uso. | | |
| P-14 | Datos del alumno que hoy salen vacíos: saldo pendiente, responsable, sexo, nacionalidad, idioma natal. ¿Se capturan o se retiran de las pantallas? El filtro "Ciclo" de Estudiantes tampoco filtra, porque el alumno no guarda ciclo escolar. | Capturar y mostrar / retirar | Mostrar el saldo y el responsable (salen del sistema); retirar lo que la escuela no capture. | | |
| P-15 | Alta de familias y vínculo con alumnos: hoy el formulario pide números internos de alumno y "Vincular estudiantes" es simulado. ¿Cómo quiere la escuela dar de alta una familia? | Desde el alumno (agregar tutores) / desde la familia (buscar alumnos) / solo por importación | Desde el alumno, con búsqueda por nombre. | | |
| P-16 | Datos fiscales de la familia (RFC, régimen, uso de CFDI): se muestran en el detalle, pero ningún formulario los captura. ¿Quién los captura y dónde? | Administración / el propio tutor / solo en la facturación | Por definir con el área fiscal. | | |
| P-17 | Reportes que hoy son maqueta (pantalla Reportes, "Cobranza por nivel" del Consejo, tareas del Centro de Comandos): ¿hay un reporte concreto que la escuela espera tener? | Lista de reportes esperados | Un índice de reportes reales por permiso; agregar los que pidan. | | |
| P-21 | Recargos por mora: hoy un botón los aplica de golpe a todos los cargos vencidos del campus, sin vista previa ni confirmación. ¿Cómo quiere la escuela aplicarlos? | (a) Manual, con vista previa y confirmación. (b) Automático cada mes según una regla. (c) Solo el que ya hay por regla configurable | (a) mientras se define la regla de P-11, porque es una acción masiva que mueve dinero. | | |
| P-22 | Colegiaturas: ¿cómo se debe llamar el concepto y cómo se emiten? Hoy hay cuatro formas de emitir cargos y la emisión mensual solo reconoce conceptos cuyo nombre contiene "colegiatura" (el de la escuela se llama "Mensualidades"). | Una sola emisión mensual por nivel / emisión por concepto elegido | Una sola emisión con un concepto por nivel, elegido por el usuario y no por el texto del nombre. | | |
| P-23 | Seguimiento de cobranza: al registrar una promesa de pago, ¿qué debe pasar cuando llega la fecha prometida (aviso al responsable de cobranza, cambio de estado, recordatorio a la familia)? ¿Y cuándo una cuenta pasa de "vencida" a "morosa" (hoy, más de 30 días)? | Definir acciones por fecha / solo registrar | Que la promesa avise a quien cobra el día prometido y marque cumplida o incumplida; confirmar el umbral de 30 días (ver P-08). | | |
| P-24 | Cobro en efectivo en caja: si la familia entrega más que el saldo del cargo (por ejemplo, paga $5,000 un cargo de $3,000), hoy el sistema guarda la diferencia como saldo a favor de la familia y no calcula cambio. ¿Qué debe pasar? | (a) La caja entrega el cambio y solo se registra el saldo del cargo. (b) La diferencia queda como saldo a favor y la pantalla lo avisa. (c) Preguntar al cobrar | (c): mostrar la diferencia y pedir que el cajero elija antes de registrar. | | |
| P-25 | Cifras de Caja: "Transferencias", "Total del día" e "Ingresos bancarios confirmados" hoy no significan lo que dicen (suman movimientos de todos los días, o pagos con tarjeta). ¿Qué debe mostrar cada una? | Solo del día y solo conciliados / del periodo elegido / separar efectivo, transferencias y otros métodos | Tres cifras del día: efectivo, transferencias conciliadas y otros métodos (tarjeta y OXXO), más los pendientes de conciliar. | | |
| P-26 | Conciliación automática: hoy un botón aplica pagos a cargos cuando la coincidencia es de 90 a 100 puntos, sin pedir confirmación (las de 90 a 99 quedan en una cola de revisión de 24 horas). ¿Quiere que se apliquen solos? | (a) Solo con 100 y el resto con confirmación. (b) Como está, con aviso del resultado. (c) Siempre con vista previa | (c) vista previa con la lista antes de aplicar. | | |
| P-27 | Pagos bancarios que no coinciden con ningún cargo (parciales, abonos, adelantos, pagos de más): hoy solo se pueden aplicar si el importe es igual al cargo (con un peso de tolerancia) o descartarlos como "no escolar", y lo descartado no se puede consultar ni revertir. ¿Cómo debe manejarlos la escuela? | (a) Aplicar parcialmente al cargo elegido. (b) Mandarlos a saldo a favor de la familia. (c) Mantener solo aplicar exacto o descartar | (a) y (b): permitir un abono parcial con el cargo elegido y mandar el sobrante a saldo a favor; y una lista de descartados con motivo y quién los descartó. | | |
| P-28 | Movimientos de salida del banco (retiros, comisiones, devoluciones) que llegan en el extracto: hoy se guardan como pendientes y aparecen entre las excepciones. ¿Qué debe pasar con ellos? | (a) No importarlos. (b) Importarlos con estado propio "no aplica" fuera de la bandeja. (c) Conciliarlos contra las devoluciones registradas | (b), y (c) cuando la escuela use la función de devoluciones. | | |
| P-29 | Reportes Financieros, tasa de cobranza: hoy se calcula como los ingresos del período entre todo lo facturado de la escuela (monto base de todos los cargos no cancelados, sin becas ni recargos y sin importar las fechas). ¿Cómo quiere la escuela medirla? | (a) Cobrado del período entre lo que venció en ese período (con becas y recargos). (b) Cobrado entre lo facturado del ciclo escolar. (c) Mantener la definición actual | (a), porque compara contra lo que debía cobrarse en esas fechas. | | |
| P-30 | Reportes Financieros, pestañas Pagos y Morosidad: repiten cifras del Resumen y la morosidad ya existe en Antigüedad de Cartera y en Riesgo. ¿Se conservan como pestañas o se retiran? | (a) Retirarlas y dejar la morosidad solo en Antigüedad de Cartera. (b) Conservarlas con detalle por alumno y por antigüedad. (c) Dejarlas como están | (a) | | |
| P-31 | Reportes Financieros, "Ingresos Totales": solo suma pagos ligados a un cargo y los cuenta por fecha de pago. ¿Deben incluir también saldos a favor aplicados, excedentes de caja y pagos descartados, y por qué fecha se cierra el mes (fecha de pago o fecha en que llegó al banco)? | (a) Solo pagos aplicados a cargos, por fecha de pago. (b) Incluir también entradas a saldo a favor. (c) Cerrar por fecha de conciliación bancaria | (a) para el reporte de ingresos y un renglón aparte para saldos a favor. | | |
| P-32 | Catálogo de Productos y Conceptos de Configuración de Pagos son dos catálogos de cobros distintos que se unen solo por nombre. ¿La escuela quiere seguir manteniendo los dos o uno solo? | (a) Unificar: el producto es el concepto con precio por nivel. (b) Mantener los dos y ligarlos por identificador, no por nombre. (c) Dejarlo como está | (b) como paso corto y (a) más adelante. | | |
| P-33 | Catálogo de Productos: Clave SAT y Unidad de medida se capturan pero hoy no llegan a ninguna factura. ¿Se van a usar para facturar? | (a) Sí: usar claves SAT reales de producto y de unidad en las facturas. (b) No: quitar los dos campos del formulario | Depende de si la escuela factura con estos productos; preguntar al área fiscal. | | |
| P-20 | Aprobaciones: ninguna pantalla genera solicitudes de aprobación (por ejemplo descuentos o condonaciones), así que la bandeja siempre está vacía. ¿La escuela necesita un flujo de aprobación? ¿Para qué acciones y quién aprueba? | Conectar a acciones concretas / retirar la pantalla | Retirarla del menú hasta que la escuela defina qué acciones requieren aprobación. | | |

## C. Portal de padres (sin cambios hasta la revisión de Karla)

Por indicación de Karla (28-dic-2026) no se modifica nada del portal de tutores hasta que ella revise cada función. Las preguntas se anotan aquí para cuando toque.

| Id | Pregunta | Opciones | Recomendación del equipo | Respuesta del cliente | Fecha |
|---|---|---|---|---|---|
| P-18 | OXXO: el portal permite elegirlo y el servidor lo rechaza. ¿La escuela quiere cobrar por OXXO? | Habilitar (requiere proveedor) / retirar de la pantalla | Pendiente de la revisión de Karla. | | |
| P-19 | Pestaña "Historial" del portal, constancia fiscal (CFDI) y cierre de sesión del tutor: hoy no hacen nada o no existen. ¿Cuáles espera la escuela? | Construir / retirar | Pendiente de la revisión de Karla. | | |

## D. Asuntos internos que no se le preguntan al cliente

Se listan aquí para no perderlos.

| Id | Asunto | Estado |
|---|---|---|
| I-01 | Importes del ciclo muy bajos en las capturas (todos los cargos de la lista de Cargos tienen el mismo importe de $2.64). ¿Son datos de prueba o un error de pesos contra centavos al cargar los conceptos? | Revisado el 28-dic-2026: el puente con Firebase no escribe cargos ni importes, y los formularios de la aplicación convierten bien pesos a centavos. El concepto "Mensualidades" se cargó por otra vía [NO VERIFICADO cuál]. Para cerrarlo basta abrir Configuración de Pagos, pestaña Conceptos, y ver el monto de "Mensualidades": si dice $2.64, el dato está mal cargado; si dice $264.00, hay un error al mostrar o al guardar. Pendiente de Karla. Dato adicional del 29-dic-2026 (Reportes Financieros): las 337 cuentas pendientes suman $889.68, o sea 337 cargos de exactamente $2.64, y el único pago es de $2.64. |
| I-02 | Antigüedad de saldos resta solo aplicaciones de pagos exitosos y la cartera resta todas. Falta comprobar en una base desechable si existen aplicaciones de pagos no exitosos. | Pendiente de autorización de Karla para revisarlo. |
| I-03 | Sincronización automática de alumnos con el Dashboard (cambios y altas): revisar qué sincroniza hoy y qué falta. | Pedido por Karla el 28-dic-2026; se hace aparte de las pantallas. |
| I-04 | Hallazgos de seguridad de la sección 7 del inventario (rutas por campus sin filtro por escuela, GET que consume un enlace, etc.). | No corregidos; revisión aparte. Los del portal de padres esperan la revisión de Karla. |
| I-05 | Valor real de `SSO_ONLY` en producción y qué versión del código está desplegada frente a la rama `puente-firebase`. | No verificado. |

## E. Respondidas

| Id | Pregunta | Respuesta | Fecha | Quién respondió |
|---|---|---|---|---|
| D-1 | Pagos: ¿pantalla propia o pestaña de Caja? | Pestaña de solo lectura dentro de Caja | 28-dic-2026 | Karla (equipo; por confirmar con el cliente) |
| D-2 | Planes de Pago y Calendario Fiscal | Salen del menú y se vuelven pestañas de Cuentas por Cobrar y de Fiscal | 28-dic-2026 | Karla (equipo; por confirmar con el cliente) |
| D-3 | Notificaciones | Se oculta del menú hasta que exista el envío | 28-dic-2026 | Karla (equipo; por confirmar con el cliente) |
| D-4 | Centro de Comandos | Se absorbe en el tablero del contador | 28-dic-2026 | Karla (equipo; por confirmar con el cliente) |
| D-5 | Importación | Una sola, con las 2 plantillas que el servidor soporta | 28-dic-2026 | Karla (equipo; por confirmar con el cliente) |
| D-6 | Demo Setup y Demo Aprobaciones | Se retiran de producción | 28-dic-2026 | Karla (equipo) |
| D-7 | Portal de padres | No se modifica nada hasta su revisión | 28-dic-2026 | Karla |
