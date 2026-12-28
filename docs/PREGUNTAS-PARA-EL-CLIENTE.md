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
| I-01 | Importes del ciclo muy bajos en las capturas (un saldo de $2.64 por familia). ¿Son datos de prueba o un error de pesos contra centavos en el puente? | Sin respuesta de Karla; revisar cómo guarda el puente `monto_base_centavos` sin consultar producción. |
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
