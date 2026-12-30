# Bitácora de la revisión de pantallas

**Consúltalo como contexto:** este archivo es el punto de partida para retomar la revisión. Resume el estado, lista cada hallazgo con un identificador y apunta a la evidencia. El detalle largo vive en `docs/INVENTARIO-VISTAS.md`.
**Última actualización:** 28-dic-2026. **Rama:** `puente-firebase`.
**No contiene datos reales:** sin nombres, CURP, teléfonos, correos ni cifras exactas de la escuela. Las capturas de la usuaria traen datos reales y no se suben al repositorio.

## 1. Documentos que forman el contexto

| Archivo | Para qué |
|---|---|
| `docs/REVISION-PANTALLAS-BITACORA.md` | Este archivo: estado y hallazgos con id |
| `docs/INVENTARIO-VISTAS.md` | Qué hace cada vista, funciones repetidas (D-01 a D-31), cifras que no coinciden, sección 10 con el cotejo de capturas |
| `docs/PLAN-UNIFICACION-PANTALLAS.md` | Cómo se unen las 39 vistas en 10 pantallas, etapas 0 a 4 |
| `docs/PREGUNTAS-PARA-EL-CLIENTE.md` | Preguntas abiertas (P-xx), asuntos internos (I-xx) y respondidas (D-x) |
| `docs/DECISIONES-CIFRAS-FINANCIERAS.md` | Definiciones de cobrado, cartera, tasa de cobro y morosidad (7-dic-2026) |

## 2. Reglas de trabajo vigentes

- **El portal de padres no se modifica** hasta que Karla revise cada función (`portal-padres-3clics`, `guardian-login`, `magic-link-redirect`, `/api/guardian/*`, sesión del tutor).
- Karla hace los commits y los push; aquí solo se entregan los comandos `git add` y el mensaje.
- Nada se ejecuta contra producción; solo bases desechables marcadas `edupay:test`.
- Ninguna cifra ni regla de negocio se cambia sin respuesta del cliente (ver preguntas abiertas).
- Las capturas son de la sesión `administrador_general` de Karla. El ruteo propio del superadmin sigue sin cotejarse.
- Se retira código muerto solo con confirmación de Karla.

## 3. Avance por pantalla del menú

Estado: **cotejada** (captura contrastada con el código), **pendiente** (sin captura todavía).

| Menú | Estado | Destino en el plan | Hallazgos |
|---|---|---|---|
| Dashboard | cotejada | Inicio | DASH-01 a DASH-07 |
| Estudiantes | cotejada | Personas | EST-01 a EST-06 |
| Familias | cotejada | Personas | FAM-01 a FAM-07 |
| Cargos (lista, Generar, Extraordinarios, Recargos y mora, diálogos) | cotejada | Cobranza | CAR-01 a CAR-11 |
| Pagos (lista y Conciliación) | cotejada | Caja y banco (pestaña) | PAG-01 a PAG-09 |
| Cuentas por Cobrar (lista, seguimiento, reportes y diálogos) | cotejada | Cobranza | CXC-01 a CXC-15 |
| Caja y Conciliación (5 pestañas y cierre de caja) | cotejada | Caja y banco | CAJ-01 a CAJ-19 |
| Excepciones bancarias (bandeja, resolver, devoluciones) | cotejada | Caja y banco | EXC-01 a EXC-11 |
| Reportes Financieros (6 pestañas y exportación) | cotejada con código y una captura (Resumen); corregida; faltan capturas de Ingresos y exportación | Reportes | REP-01 a REP-13 |
| Catálogo Productos (lista, filtros, crear, editar, eliminar) | cotejada con código y 3 capturas; corregida salvo CAT-06 y CAT-11 | Catálogo y precios | CAT-01 a CAT-12 |
| Asignación de Precios (selección de producto, vista previa y aplicación) | cotejada con código y 2 capturas; corregida salvo ASG-06 (P-32) | Catálogo y precios | ASG-01 a ASG-11 |
| Becas y Descuentos (4 pestañas, asignar, importar, documentos) | cotejada con código y una captura (el aviso de error); corregida el 30-dic-2026 | Catálogo y precios | BEC-01 a BEC-17 |
| Fiscal y Contable (6 pestañas) | cotejada con código y 6 capturas; corregida el 30-dic-2026 salvo la parte que espera P-37 a P-41; migración 0016 preparada sin aplicar | Fiscal | FIS-01 a FIS-16 |
| Centro de Comandos (KPIs, tareas de hoy, accesos rápidos) | cotejada y corregida el 30-dic-2026 (parciales: CMD-06 y CMD-10) | Inicio (bloque del contador) | CMD-01 a CMD-10 |
| Riesgo | pendiente | Reportes | |
| Planes de Pago | pendiente | Cobranza (pestaña) | |
| Calendario Fiscal | pendiente | Fiscal (pestaña) | |
| Reporte Consejo | pendiente | Reportes | |
| Antigüedad de Saldos | pendiente | Reportes | |
| Gestión de Usuarios | pendiente | Personas (pestaña Personal) | |
| Importación de Datos | pendiente | Configuración | |
| Notificaciones | pendiente | Oculta | |
| Reportes | pendiente | Se retira | |
| Configuración | pendiente | Configuración | |
| Configuración de Pagos | pendiente | Configuración y Catálogo | |
| Aprobaciones | pendiente | Sistema | |
| Historial | pendiente | Sistema | |
| Capacitación (botón) | cotejada (menú) | Sin cambio | |

## 4. Registro de hallazgos

Tipo: **D** dinero o cifra, **E** engaña al usuario, **R** función repetida, **M** maqueta o código muerto, **S** seguridad o riesgo, **V** presentación. Destino: etapa del plan (E1 a E4), pregunta (P-xx) o asunto interno (I-xx). Todos están **abiertos**: ninguno se ha corregido.

### Generales y encabezado
| Id | Hallazgo | Tipo | Evidencia | Destino |
|---|---|---|---|---|
| GEN-01 | La sesión de las capturas es `administrador_general`; el ruteo del superadmin no se ha cotejado | — | `App.tsx:92-143` | Pendiente de captura |
| GEN-02 | En las capturas de Reportes Financieros y Catálogo hay barra de desplazamiento horizontal y el borde derecho queda cortado (botón "Agregar Producto", cuarta tarjeta, correo del usuario). Causa probable: el contenedor `flex-1 flex flex-col` de `App.tsx` no tiene `min-w-0` y el encabezado con tres selectores, buscador y botones es más ancho que el espacio disponible; con ENC-01 el encabezado queda más angosto fuera del Dashboard [NO VERIFICADO en pantalla] | V | capturas 29-dic, `App.tsx:96-98, 153-155` | E2 |
| ENC-01 | Filtros Ciclo, Nivel y Período del encabezado casi nunca tienen efecto; solo se ocultan en Estudiantes y Familias (D-26) | E | `header.tsx:24` | E2 |

### Dashboard
| Id | Hallazgo | Tipo | Evidencia | Destino |
|---|---|---|---|---|
| DASH-01 | El desglose por nivel cuenta solo alumnos con cargos del ciclo; el total cuenta todos los activos | D | `admin.ts:339-356` | E2, cifras |
| DASH-02 | "Al corriente" incluye alumnos sin ningún cargo emitido | D | `admin.ts:367` | E2, cifras |
| DASH-03 | "Riesgo alto" en cero con cartera vencida: dos criterios en la misma pantalla (D-14) | D | `admin.ts:322-328` | P-08 |
| DASH-04 | Importes del ciclo muy bajos | D | — | I-01 |
| DASH-05 | Textos: "Pulso De Diciembre De 2026" por `capitalize`, nivel en minúsculas, rol crudo en el pie del menú, botón Dashboard que repite el menú | V | `admin-dashboard.tsx:233,328` | E2 |
| DASH-06 | "Sistema activo" fijo (también en Familias y Pagos) | E | `admin-dashboard.tsx:237`, `familias.tsx:875`, `pagos.tsx:558` | E2 |
| DASH-07 | Bandeja de excepciones copiada en el tablero (D-09) | R | `admin-dashboard.tsx` | E2 |

### Estudiantes
| Id | Hallazgo | Tipo | Evidencia | Destino |
|---|---|---|---|---|
| EST-01 | El filtro "Ciclo escolar" no filtra; la tabla no tiene ciclo | E | `estudiantes.tsx:931` | E2, P-14 |
| EST-02 | "CURP: null" impreso como texto | E | `estudiantes.tsx:1557` | E2 |
| EST-03 | "Saldo pendiente $0" y "Responsable" vacíos en todas las filas | E/D | `students` no tiene esas columnas | P-14 |
| EST-04 | Resumen con bloques sin datos (sexo, nacionalidad, idioma natal) | M | `estudiantes.tsx` | P-14 |
| EST-05 | Abre sin lista; "Todos" incluye bajas | V | `estudiantes.tsx` | E2 |
| EST-06 | Cuatro botones de exportación, dos pares iguales (D-16) | R | `estudiantes.tsx` | E3 |

### Familias
| Id | Hallazgo | Tipo | Evidencia | Destino |
|---|---|---|---|---|
| FAM-01 | "Vincular estudiantes" simulado con alumnos del seed de demostración | E/M | `familias.tsx` | E2, P-15 |
| FAM-02 | Datos fiscales y de ocupación visibles pero sin formulario que los capture | E | `family-editor.tsx:8-9` | P-16 |
| FAM-03 | El alta de familia pide IDs de alumno a mano (D-30) | R | `family-editor.tsx:91` | E3, P-15 |
| FAM-04 | Etiqueta fija "Padre:" | E | `familias.tsx:1379` | E2 |
| FAM-05 | "A tu favor" en una pantalla del personal | E | `familias.tsx:1443` | E2 |
| FAM-06 | Estado civil y similares sin datos | M | `familias.tsx` | P-14 |
| FAM-07 | Unas 1,050 líneas muertas (pestaña individual y rama de edición) | M | `familias.tsx` | E2 |

### Cargos
| Id | Hallazgo | Tipo | Evidencia | Destino |
|---|---|---|---|---|
| CAR-01 | Cuatro caminos de emisión (colegiaturas del mes, catálogo, por concepto y el diálogo); corrige D-01 | R | `cargos-paneles.tsx`, `cargos.tsx` | E3 |
| CAR-02 | Cargo extraordinario duplicado: la pestaña tiene "Alumno puntual" y el diálogo no (D-02) | R | `cargos.tsx:514` | E3 |
| CAR-03 | "Monto estimado" = alumnos activos por el monto del primer concepto con monto, no por nivel | D | `charges.ts:104-109` | E2 |
| CAR-04 | `mxn()` no fuerza dos decimales ("$1,465.2 MXN") | V | `cargos-paneles.tsx:16` | E2 |
| CAR-05 | Etiqueta "AUTOMÁTICA" según tenga ciclo escolar, no según cómo se creó | E | `cargos.tsx:269` | E2 |
| CAR-06 | "Aplicar recargos por mora" actúa en masa sin vista previa ni confirmación y el aviso no dice cuántos | D/E | `cargos-paneles.tsx:176-199`, `charges.ts:371-394` | P-21 |
| CAR-07 | Tres mecanismos de recargo visibles a la vez (D-24) | R | `cargos-paneles.tsx`, Configuración de Pagos | P-11 |
| CAR-08 | "Alumnos morosos" y "Cargos vencidos" salen del mismo listado, filtrado solo por `campus_id` | D/S | `charges.ts` (morosos) | E2, I-04 |
| CAR-09 | Importes idénticos y muy bajos; el concepto "Mensualidades" se cargó por otra vía | D | `charges.ts:104-109` | I-01 |
| CAR-10 | Posible desbordamiento horizontal con botón "Exportar" cortado | V | Captura | E2 [NO VERIFICADO] |
| CAR-11 | La emisión mensual exige un concepto con "colegiatura" en el nombre; el concepto se llama "Mensualidades" | E | `charges.ts:132` | P-22 |

### Pagos
| Id | Hallazgo | Tipo | Evidencia | Destino |
|---|---|---|---|---|
| PAG-01 | Los cuatro KPI son texto fijo ("$15,750", "+12.5% vs ayer", "94.2%", "Excelente") | M/E | `pagos.tsx:573-604` | E2 |
| PAG-02 | Pestaña Conciliación con 15, 3 y 1 fijos | M | `pagos.tsx:833-842` | E2 |
| PAG-03 | Las dos gráficas de pastel son datos fijos (`paymentMethodData`, `paymentStatusData`): dicen "20 total" aunque la lista muestra un solo pago | M | `pagos.tsx:82-94` | E2 |
| PAG-04 | Filtros incoherentes: el de método ofrece PayPal y OXXO Pay y no "Transferencia", que sí aparece en la gráfica; la gráfica usa Completado y Procesando y el filtro de estado usa exitoso, pendiente y fallido | E | `pagos.tsx:680-703` | E2 |
| PAG-05 | El recibo (ver y descargar) pone "03 - Transferencia" a todo lo que no sea tarjeta, incluido efectivo; además RFC y folio inventados (D-11) | D/E | `pagos.tsx:436` | E2 |
| PAG-06 | Monto con `toLocaleString()` sin dos decimales | V | `pagos.tsx:789` | E2 |
| PAG-07 | Todos los pagos llevan `origen: 'Portal Padres'` fijo | E | `pagos.tsx:114` | E2 [NO VERIFICADO dónde se muestra] |
| PAG-08 | El filtro de "solo inscripciones" para admisiones y asistente es solo de cliente; `/api/payments` entrega todos | S | `pagos.tsx:77-79` | I-04 |
| PAG-09 | Lo real de la pantalla: la lista de pagos, el detalle y los enlaces a Caja | — | `pagos.tsx` | Se conserva |

### Cuentas por Cobrar
Prioridad alta: CXC-02 y CXC-09 (datos inventados que se pueden entregar como reales, y una promesa que puede quedar en la cuenta equivocada).

| Id | Hallazgo | Tipo | Evidencia | Destino |
|---|---|---|---|---|
| CXC-01 | Pestaña Reportes: seis reportes fijos con tamaño y fecha de enero de 2025 | M | `cuentas-por-cobrar.tsx:175-218` | E2 (los reportes viven en Reportes) |
| CXC-02 | "Descargar" y vista previa generan archivos con nombres, montos y tasas ficticios (`datosEjemplo`); el "PDF" es un HTML con ventana de impresión | D/E | `:320-380, 626-678` | E2, P-17 |
| CXC-03 | "Generar Reporte TXT / Excel / PDF" solo muestran avisos de éxito; no descargan nada | E | `:305-317` | E2 |
| CXC-04 | "Reporte de Gestión" solo avisa y cierra; el diálogo promete un PDF | E | `:597-603, 1579` | E2 |
| CXC-05 | El diálogo de recordatorios dice que se enviarán automáticamente; el servidor solo guarda una actividad "programado" y no envía | E | `:1399`, `receivables.ts:242-275` | P-09 |
| CXC-06 | El selector "Cuenta" del diálogo de recordatorios no controla a quién se registra (usa `seguimientoData`; el envío usa `cobranzaSeleccionada` o todas) | E | `:1355-1358, 474-477` | E2 |
| CXC-07 | Sin selección el cliente manda todas las cuentas con saldo y el servidor rechaza con 400 (tope de 100) | E | `:474-477`, `receivables.ts:251` | E2 |
| CXC-08 | "Cancelar" no limpia la selección: queda "Cuentas seleccionadas: 1" con el selector vacío | E | `:1404-1406` | E2 |
| CXC-09 | "Registrar Promesa" tiene dos selectores de cuenta; solo se guarda con el segundo ("Estudiante"), el primero está ligado a otro estado | E/D | `:1427-1453, 492-503` | E2 |
| CXC-10 | "Se programará seguimiento automático" es falso: el servidor solo guarda la promesa | E | `:1487`, `receivables.ts:216-240` | P-23 |
| CXC-11 | "Llamar" abre el formulario de programar seguimiento; "Enviar Email" abre el de recordatorios | E | `:1703-1715` | E2 |
| CXC-12 | El botón "$" de seguimiento prioritario lleva a Pagos, que ya no cobra (D-10) | R | `:610-613` | E3 |
| CXC-13 | Dos definiciones de moroso: MOROSO es más de 30 días y "Cuentas morosas" marca cero con cuentas a 28 días; Cargos cuenta como moroso todo lo vencido (D-14) | D | `storage.ts:589`, `cargos-paneles.tsx:193` | P-08 |
| CXC-14 | "Iniciar Cobranza" compara contra "Vencido" y el estado llega como "VENCIDO": la lista del diálogo queda vacía (sin captura) | E | `:1299`, `storage.ts:592` | E2 |
| CXC-15 | El filtro "Formato" de la lista no se usa en ninguna acción | M | `:75, 300, 862` | E2 |
| CXC-16 | Los filtros "Fecha Inicio" y "Fecha Fin" se capturaban y no se aplicaban a la lista | E | `:141-169` | E2 |
| CXC-17 | El HTML de los reportes interpolaba nombre de institución y logo sin escapar (riesgo de inyección al pasar a datos reales) | S | `:383-451` | E2 |
| CXC-18 | El selector "Cuenta" del Reporte de Gestión estaba ligado a `escalacionData`, no al reporte | E | `:1517` | E2 |
| CXC-19 | "Último Contacto" mostraba la fecha de cualquier actividad, incluidos recordatorios que nunca se enviaron | E | `:1107-1111` | E2 |
| CXC-20 | "Iniciar Cobranza" prometía "envío de notificaciones, programación de llamadas"; el servidor solo guarda una actividad "cobranza/iniciado" | E | `:1325-1330`, `receivables.ts` | E2 |

**Corregido el 29-dic-2026 en `cuentas-por-cobrar.tsx` (sin commit):** CXC-01 a CXC-12, CXC-14 a CXC-20.
- Reportes: cuatro reportes con datos reales (antigüedad por rangos, cartera vencida, seguimiento de promesas, resumen ejecutivo), calculados en `shared/cobranza-reportes.ts`. Se retiraron "Eficiencia de Cobranza" y "Análisis de Morosidad" porque no se pueden calcular con estos datos (viven en Reportes financieros y Antigüedad).
- Botones TXT, Excel (CSV) y PDF del encabezado: descargan la lista filtrada con saldo; PDF abre la vista de impresión. Reporte de Gestión: tres tipos reales, por cuenta o de todas.
- Recordatorios: el selector ya controla la cuenta, sin selección no se registra nada, cancelar limpia la selección; el texto dice que queda programado y que todavía no sale ningún mensaje.
- Promesa: un solo selector ("Estudiante"); texto veraz. "Llamar" y "Enviar Email" ahora dicen "Programar llamada" y "Registrar recordatorio". El botón "$" lleva a Caja y Conciliación. Iniciar Cobranza lista VENCIDO y MOROSO.
- **Sigue abierto:** CXC-13 (dos definiciones de moroso, requiere decisión P-08) y el envío real de recordatorios (depende del módulo de correo: worker apagado a propósito, Resend sin confirmar en producción).

### Caja y Conciliación
Prioridad alta: CAJ-01 (excedente del cobro en efectivo), CAJ-04 (HTML del recibo sin escapar), CAJ-08 (la conciliación aplica pagos sin avisar), CAJ-11 y CAJ-12 (cierre de caja irreversible, sin confirmación y sin mostrar la diferencia).

| Id | Hallazgo | Tipo | Evidencia | Destino |
|---|---|---|---|---|
| CAJ-01 | Si el monto recibido excede el saldo del cargo, el servidor guarda el excedente como saldo a favor de la familia (`family_credits`, origen `excedente_caja`); la pantalla no lo avisa, no calcula cambio y el recibo imprime el monto recibido como total. El mensaje del servidor que lo explica se ignora | D/E | `cash-payment.ts:113-123`, `conciliacion.ts:802-804`, `caja-conciliacion.tsx:643-670` | P-24 |
| CAJ-02 | El folio del recibo es `REC-` más milisegundos del navegador, serie "A" fija: no es el número del pago, no se puede reimprimir igual ni auditar; Pagos genera otro recibo distinto (PAG-05) | E/R | `:235-237` | E2 |
| CAJ-03 | "SON: ..." escribe cifras, no letras ("5 MIL 0 PESOS") e ignora los centavos | E | `:599-605` | E2 |
| CAJ-04 | Nombre del alumno, "Recibido por", observaciones y logo se insertan sin escapar en el HTML del recibo, que se pasa a `innerHTML` (descarga PNG) y a `document.write` en una ventana del mismo origen (imprimir). La vista previa sí va en iframe con sandbox | S | `:150-171, 516-550, 1910-1913` | E2, I-04 |
| CAJ-05 | "Enviar por Email" y "Compartir por WhatsApp" abren un correo y un chat vacíos (sin adjunto ni número); el correo dice "Adjunto el recibo" y el aviso dice que se abrió para compartir el recibo. Las funciones de compartir y generar imagen están duplicadas (dos copias) | E/R | `:173-198, 552-597, 1931-1947` | E2 |
| CAJ-06 | "Transferencias" y "Total del día" usan el total histórico de todos los movimientos del campus (conciliados o no, créditos y débitos) sumado al efectivo de hoy; "Por conciliar" también es histórico | D/E | `:95-103, 1779, 1815`, `conciliacion.ts:940-962` | E2, P-25 |
| CAJ-07 | Cobro: "Recibido por" es texto libre y el recibo lo imprime como "Autorizado por"; no está ligado al usuario de la sesión (la auditoría sí guarda el id) | E | `:216-224, 496` | E2 |
| CAJ-08 | "Ejecutar conciliación" aplica pagos a cargos de forma automática (puntuación 90 o más) sin vista previa ni confirmación, y el texto solo dice "detectar diferencias". El aviso no dice cuántos se conciliaron, se descartan las sugerencias de 70 a 89 y no se refrescan las cifras (invalida `["/api/caja"]`, que no coincide con `/api/caja/estadisticas-conciliacion`) | D/E | `:1501-1509, 1620-1623`, `conciliacion.ts:965-1056` | E2, P-26 |
| CAJ-09 | Dos motores de auto-conciliación con el mismo código (`/api/caja/ejecutar-conciliacion` y `/api/conciliacion/auto-match/:campusId`) y dos botones (pestaña Conciliación y "Auto-conciliar N pendientes" en Importar SPEI), con respuestas distintas | R | `conciliacion.ts:965, 1627`, `:1101` | E2 |
| CAJ-10 | Los dos motores comparan contra una lista fija de roles que incluye `caja` y `auxiliar_caja` (no son roles actuales) y deja fuera a contador general y auxiliar contable, mientras el resto de Caja usa permisos; el botón se muestra a todos [NO VERIFICADO el efecto con la matriz de permisos] | S/E | `conciliacion.ts:970, 1634` | E2 |
| CAJ-11 | "Cerrar caja del día" (rojo) cierra con un clic, sin confirmación. El corte es irreversible y después no entran cobros ese día | E | `:1701-1709`, `conciliacion.ts:758, 1140` | E2 |
| CAJ-12 | Tras el cierre no se muestra la diferencia de efectivo ni el efectivo registrado, aunque se guardan (`diferencia_efectivo_centavos`); solo aparecen lo capturado y las devoluciones. Quien cuenta nunca ve el resultado del arqueo | E | `:1651-1660`, `conciliacion.ts:1058-1068` | E2 |
| CAJ-13 | "Ingresos bancarios confirmados" del cierre suma pagos del día que no son efectivo (tarjeta, etc.), no movimientos del banco ni conciliados | D/E | `conciliacion.ts:1166-1167` | P-25 |
| CAJ-14 | "Generar reporte" del cierre no tiene acción | M | `:1710-1713` | E2 |
| CAJ-15 | El cierre de caja está dentro de la pestaña "Conciliación automática", mezclado con la conciliación bancaria | M | `:1642-1716` | E1 (pestaña propia) |
| CAJ-16 | Transferencia manual sin nombre ni CLABE del ordenante: el motor solo puede puntuar por monto. Siempre crédito. Lista de "recientes" limitada a 100 y sin paginar, con fecha cruda y solo dos estados | E | `:849-860, 971-984`, `conciliacion.ts:870` | E2 |
| CAJ-17 | Importar SPEI (CSV pegado): el análisis parte por comas (rompe descripciones con comas o comillas), no hay vista previa del servidor como en el PDF y el campus cae a 1 si la sesión no lo trae. El texto "nada se guardará sin tu confirmación" solo vale para la pestaña de PDF/XML | E/S | `:995-1072` | E2 |
| CAJ-18 | El cajero ve texto técnico ("dry_run=true") | V | `:1375` | E2 |
| CAJ-19 | "Registro de Pagos Manual" solo registra efectivo (otros métodos manuales no existen aquí); el monto muestra "5000" como texto de ejemplo y parece un valor | V | `:703, 757` | E2 |

**Corregido el 29-dic-2026 (sin commit):** CAJ-04, CAJ-11 y CAJ-12 en `caja-conciliacion.tsx`.
- CAJ-04: todo valor externo del recibo (alumno, grado, matrícula, concepto, recibido por, observaciones, institución) se escapa con `escapeHtml`, y el logo solo se incrusta si es imagen en línea o https (`logoSeguro`).
- CAJ-11: "Cerrar caja del día" abre una confirmación que muestra la fecha y el efectivo contado y advierte que no se puede deshacer; además ya no se cierra con el campo de efectivo vacío. El formulario de cierre pasó al estado de la página para que un nuevo render no cierre el diálogo ni borre lo capturado. Los e2e `10-caja-onerror` y `24-caja-efectivo-cierre` ganaron el clic de confirmación (no se quitó ninguna aserción).
- CAJ-12: después del cierre se muestran efectivo contado, efectivo registrado, devoluciones y la diferencia (sobrante, faltante o sin diferencia); el aviso de cierre también la indica.

**Segunda corrección, 29-dic-2026 (sin commit):** CAJ-03, CAJ-05, CAJ-14, CAJ-15, CAJ-18 y CAJ-19.
- CAJ-03: el "SON: ..." sale de `shared/importe-en-letras.ts` ("TRES MIL QUINIENTOS PESOS 50/100 M.N."), con prueba propia.
- CAJ-05: se quitaron "Enviar por Email" y "Compartir por WhatsApp" (abrían mensajes vacíos) y las copias duplicadas de las funciones de imagen; quedan descargar PNG e imprimir. Enviar el recibo por correo real depende del módulo de correo (ver Parte 2 de Cuentas por Cobrar).
- CAJ-14: "Generar reporte del corte" abre la vista de impresión del corte (efectivo contado y registrado, devoluciones, diferencia, cobros que no son efectivo, pagos en efectivo del día); se habilita solo después del cierre.
- CAJ-15: el cierre de caja es la pestaña "Cierre de caja"; los e2e 10 y 24 cambian de pestaña (sin quitar aserciones).
- CAJ-18: se quitó "dry_run=true" del texto. CAJ-19: los ejemplos "5000" de monto pasan a "0.00". El nombre de la pestaña "Registro de Pagos Manual" no se cambió (los e2e lo usan).

**Tercera corrección, 29-dic-2026 (sin commit):** CAJ-16 y CAJ-17.
- CAJ-16: la transferencia manual captura nombre y CLABE del ordenante (opcionales, CLABE de 18 dígitos); la lista muestra fecha legible, ordenante, débito y el estado "Sin identificar", y avisa cuando solo caben los 100 más recientes. Sigue registrando solo créditos y sin paginar.
- CAJ-17: el CSV pegado se lee con `shared/csv-bancario.ts` (comas y saltos dentro de comillas, comillas dobles, montos con $ y comas de miles, fechas AAAA-MM-DD o DD/MM/AAAA). La vista previa tiene columna Aviso por fila (fecha, monto o CLABE inválidos) y cuenta las filas omitidas por tener menos de 3 columnas; las filas con aviso siguen siendo seleccionables porque el e2e CB-02 comprueba que el servidor rechaza el lote. Sin campus en la sesión ya no se consulta ni se concilia (antes caía al campus 1) y el error de importación muestra el mensaje del servidor.
- Pendiente de CAJ-17: la importación CSV no usa la vista previa del servidor (`dry_run`) como el PDF.

**Lo real de la pantalla (se conserva):** cobro en efectivo con llave de idempotencia, candado por día y bloqueo después del corte; importación de estado de cuenta BBVA/Santander con vista previa y confirmación; cierre persistido con auditoría.

### Excepciones bancarias
Prioridad alta: EXC-01 (un fallo se muestra como "todo conciliado"), EXC-02 (un retiro del banco puede aplicarse como pago) y EXC-03 (un pago parcial solo puede descartarse).

| Id | Hallazgo | Tipo | Evidencia | Destino |
|---|---|---|---|---|
| EXC-01 | Si la consulta falla (sin permiso, error del servidor, sesión vencida) o el usuario no tiene campus (superadmin), la pantalla muestra "Sin excepciones pendientes. Todos los pagos bancarios están conciliados": no se maneja el error | E | `excepciones-conciliacion.tsx:73-83, 237-244` | E2 |
| EXC-02 | El servidor deja aplicar a un cargo un movimiento de tipo débito (retiro del banco): al resolver no revisa `tipo`. Además los débitos pendientes salen como excepciones, cuentan en la insignia del menú y en "Por conciliar" de Caja, y la conciliación automática nunca los toma (solo créditos) | D/S | `conciliacion.ts:1809-1817, 1884-1931, 975-981` | E2, P-28 |
| EXC-03 | Un pago parcial o de otro importe no se puede aplicar (tolerancia de 1 peso contra el neto del cargo, sin considerar abonos previos). El mensaje del servidor manda a "Marcar como no escolar", que saca el dinero de la cobranza (estado `ignorado`); la pantalla solo ofrece "Descartar (no escolar)", con motivos como "Pago identificado manualmente" y "Duplicado confirmado". Un pago real parcial termina descartado sin quedar en la cuenta | D/E | `conciliacion.ts:1917-1931, 2027-2035`, `:152-157, 342-353` | P-27 |
| EXC-04 | Ver la bandeja usa permisos, pero Resolver usa una lista fija de roles con `caja` y `auxiliar_caja` (no son roles actuales): contador general y auxiliar contable la ven y reciben 403 al resolver; el botón se muestra a todos (igual que CAJ-10) [NO VERIFICADO con la matriz de permisos] | S/E | `conciliacion.ts:1803-1807, 1863-1866` | E2 |
| EXC-05 | Tras resolver una excepción bancaria se invalida el tablero del campus 48 fijo (`/api/admin/dashboard/48`) y no se avisa al menú: la insignia de excepciones no se actualiza (las tarjetas de Stripe y saldos sí emiten `exceptions-updated`) | E | `:122-123`, `sidebar.tsx:36` | E2 |
| EXC-06 | El selector "Cargo a aplicar" lista todos los cargos pendientes del campus en un solo desplegable, sin búsqueda ni orden por monto o alumno; el servidor no limita la consulta | E | `:390-394`, `conciliacion.ts:1819-1831` | E2 |
| EXC-07 | Los KPI mezclan orígenes: "Excepciones pendientes" y "Monto sin identificar" suman bancarias, Stripe, saldos a favor y devoluciones; el título dice "Transacciones sin identificar", el subtítulo solo habla de pagos bancarios y "Días promedio" cuenta solo las bancarias. El buscador solo filtra las bancarias | E | `:185-211, 247-256` | E2 |
| EXC-08 | El panel "Devoluciones de saldo a favor" vive aquí (solo superadmin y administrador general), con etiquetas y botones sin el estilo del sistema, texto técnico ("aviso firmado") y pide un código de autenticación sin explicar cómo obtenerlo | M/V | `:183`, `credit-refunds-panel.tsx:94-146` | E1 (Familias o Caja) |
| EXC-09 | La pantalla, el panel y las tarjetas usan `fetch` con el token del almacenamiento local en lugar de `apiRequest`: una sesión vencida no se trata como en el resto del sistema | R | `:77, 107`, `credit-refunds-panel.tsx:21`, `family-credit-card.tsx:31`, `stripe-review-card.tsx:36` | E2 |
| EXC-10 | Descartar no se puede revertir ni consultar desde la interfaz: el estado `ignorado` no aparece en ninguna lista [NO VERIFICADO fuera de esta pantalla] | E | `conciliacion.ts:2027-2035` | P-27 |
| EXC-11 | Detalles: fechas crudas (`split("T")`, "Fecha local: ..."), CLABE completa visible, etiqueta "Nota (opcional)" con condición que da lo mismo, opción "Descartar (no escolar)" con motivos que no son "no escolar" | V | `:273, 304, 406`, `stripe-review-card.tsx:60` | E2 |

**Corregido el 29-dic-2026 (sin commit):** EXC-01, EXC-02, EXC-05, EXC-06, EXC-07 y EXC-11; EXC-09 solo en la pantalla.
- EXC-01: si la consulta falla se muestra el error con "Reintentar"; sin campus se avisa; el estado vacío "Sin excepciones pendientes" solo sale cuando la consulta respondió y no hay nada; una búsqueda sin resultados dice eso.
- EXC-02: el servidor responde 422 al aplicar un movimiento de tipo débito a un cargo (se puede seguir descartando); la interfaz deshabilita "Aplicar" para retiros. Prueba nueva en `excepciones-conciliacion.test.ts` (no corrida: requiere base de datos). Los débitos pendientes siguen apareciendo como excepciones hasta que el cliente responda P-28.
- EXC-05: al resolver se refrescan todos los tableros, las cifras de Caja y la insignia del menú (se quitó el campus 48 fijo).
- EXC-06: el selector de cargos tiene buscador por alumno o concepto, ordena del importe más cercano al más lejano, marca "coincide con el importe", muestra 50 a la vez e indica la tolerancia de 1 peso.
- EXC-07: la lista se agrupa por origen (pagos bancarios, Stripe, saldos a favor, devoluciones) con su conteo; el KPI de monto es solo de pagos bancarios sin retiros; el buscador alcanza todos los orígenes; "Días promedio sin conciliar" conserva su texto (lo usa el e2e 40) y aclara que es solo de pagos bancarios.
- EXC-11: fechas legibles (salvo la tarjeta de Stripe, ver abajo), CLABE enmascarada (últimos 4), "Nota (opcional)", y "Descartar este movimiento" con aviso de que no se registra como pago. Los motivos de descarte no cambian hasta P-27.
- EXC-11, tarjeta de Stripe: la fecha "Fecha local" se queda en formato AAAA-MM-DD porque el e2e `33-stripe-review.spec.ts` (línea 43) la espera así; cambiarla exige modificar esa aserción y se deja para que Karla lo decida.
- Pendientes: EXC-03 y EXC-10 (P-27), EXC-04 (matriz de permisos), EXC-08, EXC-09 en el panel y las tarjetas.

**Lo real de la pantalla (se conserva):** resolución con bloqueo de fila y auditoría, validación del importe antes de aplicar, tarjetas de Stripe con doble confirmación y justificación, devoluciones con segunda confirmación y código de autenticación, y saldos a favor que se asignan o aplican con un clic.

### Reportes Financieros
Cotejo hecho el 29-dic-2026 solo contra el código (`reportes-financieros.tsx` y `reportes-financiero.ts`); faltan las capturas para confirmar lo que se ve. Prioridad alta: REP-01 (la pestaña Conciliación siempre muestra ceros), REP-02 (la "Proyección Mensual" es una copia de los ingresos) y REP-03 (la tasa de cobranza mezcla un período con todo el historial).

| Id | Hallazgo | Tipo | Evidencia | Destino |
|---|---|---|---|---|
| REP-01 | La pestaña "Conciliación" lee `reportData.reconciliation` y el servidor nunca envía ese campo: "Movimientos Conciliados" y "Pendientes de Conciliar" siempre dicen 0, aunque haya cientos | D | `reportes-financieros.tsx` pestaña conciliacion, `reportes-financiero.ts:405-441` | E2 |
| REP-02 | "Análisis Financiero Avanzado" promete "análisis predictivo y recomendaciones", pero "Proyección Mensual" repite el total de ingresos del período y no hay recomendaciones | T | pestaña analisis | E2 |
| REP-03 | "Tasa de Cobranza" = ingresos del período entre todo lo facturado de la escuela (suma del monto base de todos los cargos no cancelados, sin filtro de fechas, sin becas ni recargos). Un mes suelto da una tasa mínima y cambia según el filtro de ciclo; no es comparable con la cartera. "Cuentas por Cobrar" y "Monto Vencido" tampoco dependen del período y la pantalla no lo dice [NO VERIFICADO si los abonos parciales se descuentan] | D | `reportes-financiero.ts:152-225` | E2, I-02 |
| REP-04 | Las tarjetas dicen siempre "vs mes anterior"; el servidor compara contra el período anterior de igual duración, así que en trimestral, semestral o anual la etiqueta es falsa | T | `reportes-financieros.tsx` resumen, `reportes-financiero.ts:227-272` | E2 |
| REP-05 | "Tendencia de Ingresos por Mes" ignora el período elegido: el cliente no manda `meses` y el servidor devuelve los últimos 12 meses desde hoy; cambiar período, mes o año no cambia la pestaña Ingresos | D | `reportes-financiero.ts:379-403` | E2 |
| REP-06 | Las pestañas "Pagos" y "Morosidad" repiten cuatro cifras del Resumen (conteos y monto vencido) sin detalle por alumno ni por antigüedad; Morosidad duplica a Antigüedad de Cartera y a Riesgo | M | pestañas pagos y morosidad | E1 |
| REP-07 | Errores: si la consulta falla (403, 400 por superadmin sin campus, 500) la pantalla enseña `$0.00` y ceros como si no hubiera datos (solo sale un aviso que se pierde); no se revisa `response.ok`. Cada cambio de filtro reemplaza toda la página por un spinner y la pestaña vuelve a Resumen | E | `loadReportData`, `if (loading)` | E2 |
| REP-08 | Filtros: el selector "Mes" se queda activo con período anual y no tiene efecto; trimestral y semestral se calculan en silencio a partir del mes; el año ofrece una ventana fija de hoy -2 a hoy +2; el diálogo de exportación dice "Mes Año" aunque el período sea anual | V | `getDateRange`, diálogo de exportación | E2 |
| REP-09 | Exportar: el progreso es un temporizador falso (llega a 90% sin relación con el servidor); si el servidor responde con error el diálogo se queda abierto sin mensaje; el archivo solo trae el detalle de pagos exitosos (no el resumen, la cartera ni la conciliación) y corta en 5000 filas sin avisar; la interfaz no ofrece ciclo ni concepto aunque el servidor los soporta | E/D | `exportReport`, `reportes-financiero.ts:499-517` | E2 |
| REP-10 | "Ingresos Totales" solo cuenta pagos ligados a un cargo (junta con `charges`) y por fecha de pago; no se sabe si cuadra con Caja, Dashboard y Cuentas por Cobrar [NO VERIFICADO con datos] | D | `reportes-financiero.ts:154-165` | I-01 |
| REP-11 | Presentación: "Gráficos de Resumen" son listas con puntos de color (4 colores fijos por posición), sin gráfica; hay importaciones sin uso (Badge, DialogTrigger, `formatDate`, varios íconos) | V | encabezado del archivo | E2 |
| REP-13 | En la captura la barra superior muestra Ciclo, Nivel y Período ("Este mes") encima de los filtros propios de la pantalla (Período, Mes, Año); los de arriba no hacen nada aquí, porque solo Dashboard, Configuración, Estudiantes y Familias leen esos valores. Es el mismo caso de ENC-01 | E | captura 29-dic, `header.tsx:24`, `use-academic-filter.tsx` | E2, ENC-01 |
| REP-12 | Los botones de exportar se muestran a cualquier rol que vea la pantalla aunque el servidor pide el permiso de exportar (403 con mensaje que la pantalla no muestra) [NO VERIFICADO con la matriz de permisos] | S/E | `reportes-financiero.ts:455-459` | E2 |

**Cotejo con la captura (29-dic-2026, versión anterior a las correcciones):** las cifras cuadran con lo que ya se sabía. 337 cuentas pendientes por $889.68 son exactamente 337 cargos de $2.64, y los 337 están vencidos, por eso "Cuentas por Cobrar" y "Monto Vencido" son idénticos. Ingresos Totales ($2.64, 1 pago en efectivo, concepto Mensualidades) confirma I-01: el importe de $2.64 viene del dato cargado, no de este reporte. La captura muestra las etiquetas "N/D vs mes anterior" sin rango y sin aviso de que la cartera es de hoy, que ya quedaron corregidas en el código (aún sin ver en pantalla). REP-13 es nuevo (corregido después, junto con ENC-01).

**Corregido el 29-dic-2026 (sin commit):** REP-01, REP-02, REP-04, REP-05, REP-07, REP-08, REP-09, REP-11 y REP-12; de REP-03 solo las etiquetas.
- REP-01: la pestaña Conciliación recibe del servidor los movimientos bancarios del período (conciliados, pendientes y descartados). Cambio en `reportes-financiero.ts`.
- REP-02: se quitó la "Proyección Mensual" y el texto de análisis predictivo; la pestaña queda con la tasa de cobranza y una nota de que su definición está por confirmar (P-29).
- REP-03 (solo etiquetas): cuentas por cobrar y monto vencido dicen "al día de hoy"; la nota de la tasa explica su cálculo. La definición espera P-29.
- REP-04: la comparación dice mes, trimestre, semestre o año anterior según el período.
- REP-05: con fechas, la tendencia mensual cubre el período elegido (antes siempre los últimos 12 meses). Cambio en el servidor.
- REP-07: si la consulta falla se muestra el mensaje del servidor con "Reintentar" y sin cifras; ya no se reemplaza la página por un spinner al cambiar filtros ni se pierde la pestaña activa; una respuesta tardía no pisa a la más reciente.
- REP-08: el mes se deshabilita en el período anual y la pantalla indica el rango consultado (también en el diálogo de exportación).
- REP-09: se quitó el progreso falso; un error del servidor se muestra y cierra el diálogo; si el archivo se corta en 5000 filas el aviso sale en el archivo (renglón "Aviso" de filtros) y en la pantalla.
- REP-11 y REP-12: se quitaron importaciones sin uso y los botones de exportar solo se ven con el permiso de exportar.
- REP-13 y ENC-01 (29-dic-2026, sin commit): los selectores Ciclo, Nivel y Período del encabezado solo aparecen en el Dashboard (`/` y `/admin`), que es lo único que los lee; el buscador universal sigue en todas las pantallas salvo Estudiantes y Familias. Cambio en `header.tsx`.
- Pruebas nuevas FIN-30 y FIN-31 en `rpt01-financiero.test.ts` (tendencia por período y conciliación); no corridas por falta de base de datos.
- Preguntas nuevas: P-29 (tasa de cobranza), P-30 (pestañas Pagos y Morosidad, REP-06), P-31 (qué cuentan los ingresos, REP-10). Siguen abiertas.

**Lo real de la pantalla (se conserva):** filtros validados en el servidor (400 si un filtro viene repetido o el concepto no es numérico), consulta por campus del usuario, exportación a Excel y PDF reales con encabezado de filtros y nombre del usuario.

### Catálogo de Productos
Cotejo del 29-dic-2026 con tres capturas (lista, crear y editar) y el código (`catalogo-productos.tsx`, `misc.ts:1819-1984`, `charges.ts`). Las capturas son anteriores a ENC-01: todavía muestran Ciclo, Nivel y Período arriba. La pantalla sí se usa: Cargos ("Desde catálogo de productos") y Asignación de Precios generan cargos con sus precios por nivel. Prioridad alta: CAT-01 (un fallo se ve como catálogo vacío), CAT-05 (editar con un código repetido da error 500) y CAT-06 (el vínculo con los conceptos es por nombre).

| Id | Hallazgo | Tipo | Evidencia | Destino |
|---|---|---|---|---|
| CAT-01 | Si la consulta falla (error del servidor, sin permiso, usuario sin campus) la pantalla muestra "No hay productos en este catálogo. Agrega el primer producto": no lee el error. Usa `fetch` directo en lugar de `apiRequest` (EXC-01 y EXC-09 en otra pantalla) | E | `:41-45, 62-65, 323-329` | E2 |
| CAT-02 | El filtro "Todos los niveles / Solo Kinder…" no filtra productos: solo cambia qué precio se enseña en cada fila ("Precio para KINDER"). Visible en la captura como un selector igual al de categoría | E | `:211-216, 280-291, 331-355` | E2 |
| CAT-03 | Las tarjetas "Colegiaturas" y "Reinscripciones" cuentan productos de esa categoría (no dinero, no cargos) y llevan ícono de dinero; cubren 2 de las 6 categorías y no cambian con los filtros. En la captura: 1 producto de categoría "Otros" y las dos en 0 | E/V | `:206-211, 246-261` | E2 |
| CAT-04 | Los precios se dan con `toLocaleString()` sin moneda fija ni centavos: $300 pero $299.5 si hay centavos, distinto del resto del sistema | V | `:343, 351` | E2 |
| CAT-05 | Editar un producto con un código que ya existe en el campus responde 500 "Error interno del servidor"; crear sí responde 409 con mensaje claro | E/S | `misc.ts:1876-1933` (sin captura de 23505) | E2 |
| CAT-06 | Los cargos "Desde catálogo" unen producto y concepto solo por nombre exacto: renombrar un producto crea un concepto nuevo, y un concepto existente con ese nombre se reutiliza con su periodicidad (el monto del concepto nuevo es el mayor de los 4 precios) | D | `charges.ts:~436-450`, D-04 | P-32, E1 |
| CAT-07 | Un precio vacío o 0 en un nivel se guarda sin aviso y la lista lo muestra como $0; al generar cargos esos alumnos se omiten (el servidor sí los reporta como "sin precio") | V | `:121-124, 343`; `charges.ts:~494-500` | E2 |
| CAT-08 | Crear, editar, activar o borrar productos y cambiar precios no deja registro de auditoría en esas rutas [NO VERIFICADO si otro mecanismo general lo registra]; el borrado es permanente y el aviso no dice que los cargos ya emitidos no cambian | S/E | `misc.ts:1841-1984` | E2 |
| CAT-09 | Las etiquetas de Código, Nombre, Descripción, Categoría, Unidad y Clave SAT no están ligadas a su campo (sin `htmlFor`/`id`); solo los cuatro precios sí | V | `:455-515` | E2 |
| CAT-10 | Al guardar solo se refresca la consulta `["products"]`, pero Cargos y Asignación de Precios leen `["/api/products"]`: sus listas no se renuevan al instante (30 s o al volver a enfocar la ventana) [NO VERIFICADO con cambios en vivo] | R | `:55-56`; `asignacion-precios.tsx:65`, `cargos-paneles.tsx:72` | E2 |
| CAT-11 | Clave SAT y Unidad de medida se capturan pero ningún flujo del servidor las usa fuera de este CRUD y la carga de demostración (no llegan a facturas); "Unidad de medida" es una lista propia (Servicio, Pieza, Lote, Kilogramo), no las claves de unidad del SAT, y la Clave SAT no se valida | M | `misc.ts`, `seed-demo.ts` (búsqueda en `server/`) | P-33, E1 |
| CAT-12 | Los botones Agregar, Editar y Eliminar se muestran sin revisar el permiso de configurar; hoy los roles que ven la pantalla coinciden con los que pueden configurar. El menú y el comentario de la página hablan del módulo Conceptos, el servidor exige Productos | S/V | `catalogo-productos.tsx:9`, `sidebar.tsx:135-143` | E2 |

**Corregido el 29-dic-2026 (sin commit):** CAT-01, 02, 03, 04, 05, 07, 08, 09, 10 y 12, y GEN-02. Quedan CAT-06 (P-32) y CAT-11 (P-33).
- CAT-01: si la consulta falla se muestra el mensaje del servidor con "Reintentar"; sin campus se avisa; las tarjetas muestran "—"; la pantalla usa `apiRequest`.
- CAT-02: el selector de nivel se llama "Ver precio de" y una nota aclara que la categoría filtra la lista y el nivel solo cambia el precio mostrado.
- CAT-03: las tarjetas son Total, Activos, "Con algún nivel sin precio" y "Por categoría" (solo categorías con productos).
- CAT-04 y CAT-07: precios en pesos con centavos (es-MX); un nivel en 0 se ve como "Sin precio" y el formulario explica que esos alumnos se omiten al generar cargos.
- CAT-05: editar con un código repetido responde 409 con el mismo mensaje que crear (`misc.ts`).
- CAT-08: alta, cambio de campos o precios, activación y baja de productos quedan en `audit_log` (acciones `product.created`, `product.updated`, `product.status_changed`, `product.deleted`) con el usuario y, en los cambios, solo los campos modificados con su valor anterior y el nuevo. Un guardado sin cambios no registra nada. El aviso de eliminar dice que los cargos ya emitidos no cambian.
- CAT-09: etiquetas ligadas a sus campos; botones de editar, eliminar y el interruptor con nombre accesible.
- CAT-10: la pantalla usa la misma llave de consulta (`/api/products`) que Cargos y Asignación de Precios; al guardar se refrescan las tres.
- CAT-12: Agregar, Editar y Eliminar solo aparecen con el permiso de configurar productos; el interruptor se deshabilita sin él. El comentario de la página ya dice Productos; el permiso del menú (Conceptos) no se tocó.
- GEN-02: el contenedor principal lleva `min-w-0` (`App.tsx`, dos bloques) para que un encabezado ancho ya no ensanche la página; en pantallas menores a 1536 px los selectores del Dashboard pierden su ícono y rótulo y conservan un nombre accesible.
- Pruebas nuevas: CAT-15, CAT-15b y CAT-16 en `catalogo-productos.test.ts`, y `e2e/45-catalogo-productos.spec.ts` (CP-01 error de lectura, CP-02 alta, código repetido y auditoría).

**Lo real de la pantalla (se conserva):** consultas y escrituras filtradas por campus y escuela del usuario, código único por campus (409 al crear), validación de precios no negativos en el servidor, interruptor de activo con solo ese campo, y generación de cargos que reporta a los alumnos sin precio.

### Asignación de Precios
Cotejo del 30-dic-2026 con dos capturas (selección de producto con precios por nivel, y lista de alumnos con su nivel y precio) y el código (`asignacion-precios.tsx`, `charges.ts:395-575`, `academic-levels.ts`). Observación de Karla: la asignación se genera automáticamente por nivel educativo para todos y no por alumno, que es lo recomendable. Prioridad alta: ASG-01 (la vista previa y el cobro usan reglas distintas), ASG-02 (los alumnos omitidos no se muestran) y ASG-03 (no se pueden elegir alumnos).

| Id | Hallazgo | Tipo | Evidencia | Destino |
|---|---|---|---|---|
| ASG-01 | La vista previa calcula el nivel con `getAcademicLevel(grado)`, que adivina por el texto del grado y, si no entiende, asigna Primaria; el servidor cobra con `levelFromNivelEscolar(nivel_escolar)`, sin valor por omisión. Un alumno de "1ro" de Secundaria se vería como Primaria $420 y se cobraría como Secundaria $500; uno sin nivel se vería con precio y el servidor lo omite (ya anotado en D-03) | D | `asignacion-precios.tsx:109-118`, `charges.ts:~463-470`, `academic-levels.ts:84-112, 149-158` | E2 |
| ASG-02 | El servidor omite alumnos sin nivel reconocible, sin precio en su nivel o que ya tienen el cargo del ciclo, y devuelve cuántos (`skipped_without_level`, `skipped_without_price`, `already_existed`), pero la pantalla no lo usa: el botón dice "Aplicar cargos reales a N estudiantes" con N calculado en el cliente, y al terminar solo dice "Se generaron X cargos". Nadie ve a quién se dejó fuera ni por qué | E | `asignacion-precios.tsx:81-90, 326-336`; `charges.ts:~575-590` | E2 |
| ASG-03 | Se emite a todos los alumnos activos del campus de una sola vez, según su nivel. No se puede elegir alumnos, ni filtrar por nivel, grado o grupo, ni excluir casos (alumno que ya pagó por otra vía, cambio de campus, acuerdo especial). El servidor no acepta una lista de alumnos | E | `asignacion-precios.tsx:95-118`; `charges.ts:~455` | P-34, E2 |
| ASG-04 | La aplicación crea cargos reales de un golpe, sin pantalla de confirmación con el total, y la ruta no deja registro de auditoría del lote (quién, qué producto, cuántos cargos, cuánto suman) [NO VERIFICADO si otro mecanismo general lo registra] | S/E | `asignacion-precios.tsx:305-320`; `charges.ts:397-575` (sin llamadas de auditoría) | E2 |
| ASG-05 | El recuadro "Mapeo de grados a niveles" y el paso "El sistema lee el grado de cada estudiante" describen una regla por grado que el servidor no usa; la regla real es el nivel escolar del alumno (Preescolar, Kinder o Inicial; Primaria; Secundaria; Bachillerato, Preparatoria o Prepa) | V/E | `asignacion-precios.tsx:339-361` | E2 |
| ASG-06 | "Fecha de vencimiento" (hoy más 30 días por omisión, sin explicación) solo vale si el concepto del mismo nombre es de periodicidad única; si el concepto es mensual, cuatrimestral, semestral o anual el servidor calcula la fecha con las reglas configuradas e ignora la que se captura (consecuencia de CAT-06) [NO VERIFICADO con datos] | E | `charges.ts:~437-455`; `due-date-resolver.ts:58-64` | P-32, E2 |
| ASG-07 | La vista previa lista a todos los alumnos sin buscador, sin paginación y con el resumen por nivel al final; "Grupo:" queda vacío si el alumno no tiene grupo | V | `asignacion-precios.tsx:225-257, 270-290` | E2 |
| ASG-08 | Es la misma función que el panel "Desde catálogo de productos" de Cargos, pero con otro servicio: ese panel usa `/api/charges/generate` (filtra por nivel, no pasa `aplicar_becas`, o sea no aplica becas, y sí tiene la guarda de sincronización vencida) y esta pantalla usa `/api/admin/cargos/desde-catalogo` (aplica becas, sin esa guarda). Dos pantallas y dos reglas para lo mismo (D-03). Corrige lo que se anotó antes ("mismo endpoint") | R/D | `cargos-paneles.tsx` (panel retirado), `guardian.ts:622-700`, `charges.ts` | E1 |
| ASG-09 | Si falla la carga de productos o alumnos solo sale una línea pequeña roja y el botón queda deshabilitado sin forma de reintentar; usa la lista completa de alumnos del campus (D-31) | E/V | `asignacion-precios.tsx:198-203` | E2 |
| ASG-10 | El menú pide el permiso de configurar Conceptos, la página no revisa nada y el servidor exige crear cargos (Cargos); hoy coinciden los mismos roles [NO VERIFICADO con la matriz] | S/V | `sidebar.tsx`, `charges.ts:~399` | E2 |
| ASG-11 | El servicio de esta pantalla no tenía la guarda de sincronización vencida con el Dashboard (`SYNC_BLOCK_STALE_MINUTES`) que sí tiene `/api/charges/generate`: con los datos del Dashboard sin confirmar, este camino seguía creando cargos reales | S | `charges.ts` (antes), `guardian.ts:650-655` | E2 |

**Corregido el 30-dic-2026 (sin commit), con autorización de Karla:** ASG-01, 02, 03, 04, 05, 07, 08, 09, 10 y 11. ASG-06 queda como nota en la pantalla hasta que se responda P-32.
- Servidor (`charges.ts`, `POST /api/admin/cargos/desde-catalogo`): `dry_run` (vista previa calculada con las mismas reglas que el cobro, sin crear nada, ni siquiera el concepto), `student_ids` (alumnos específicos; máximo 2,000; un alumno inactivo o de otro campus responde 404 y no se crea ningún cargo), `nivel_academico` (un solo nivel; no se combina con `student_ids`), guarda de sincronización vencida solo en el cobro real, auditoría del lote (`cargos.desde_catalogo`: alcance, cantidades y total, sin nombres) y la lista de alumnos que ya tenían el cargo. Sin alcance sigue haciendo lo de siempre: todos los alumnos activos, cada uno con el precio de su nivel.
- Pantalla (`asignacion-precios.tsx`): "Aplicar a" con tres alcances (todos los activos, un nivel, alumnos específicos con casillas), vista previa del servidor con nivel, precio, beca y motivo de omisión por alumno, buscador y filtro por nivel, confirmación con el total antes de crear cargos reales, resultado con a quién se generó y a quién se dejó fuera, error con Reintentar, texto de ayuda con la regla real (nivel escolar, no grado) y nota de cuándo se ignora la fecha de vencimiento. Ya no pide la lista completa de alumnos.
- ASG-08: se retiró el panel "Desde catálogo de productos" de Cargos (`GeneracionDesdeCatalogo`); el endpoint `/api/charges/generate` sigue igual porque lo usan "Generar por concepto" y los cargos extraordinarios. La prueba F6-05 ahora exige que ese panel ya no esté, en lugar de exigir que esté.
- ASG-10: el menú (Conceptos: configurar) y el servicio (Cargos: crear) coinciden hoy en los siete roles; no se tocó el permiso del menú.
- Pruebas: `asignacion-precios-alcance.test.ts` (ASG-S01 a S08) y e2e 28 (AP-01 con confirmación, AP-02 alumno específico, AP-03 por nivel, AP-04 error con reintento).

**Lo real de la pantalla (se conserva):** la vista previa no escribe nada, el servidor aplica la beca vigente de cada alumno, evita duplicar el cargo del mismo ciclo (restricción por periodo) y reporta a los alumnos sin precio.

### Becas y Descuentos
Cotejo del 30-dic-2026 con una captura (cuenta de Administrador General: aviso "No se pudieron cargar los datos" con Reintentar, que según Karla sale siempre) y el código (`becas.tsx` 2,139 líneas, `admin.ts:525-583`, `fiscal.ts:664-760`, `shared/permissions.ts`). No hay e2e de esta pantalla. Prioridad alta: BEC-01 (causa del aviso), BEC-03 (cifras de ahorro) y BEC-06/07/08 (botones y documentos de maqueta).

| Id | Hallazgo | Tipo | Evidencia | Destino |
|---|---|---|---|---|
| BEC-01 | **Causa del aviso permanente para Administrador General.** El menú muestra Becas a quien tiene `SCHOLARSHIPS.ASSIGN`, pero la lista `GET /api/scholarships` exige `SCHOLARSHIPS.READ`, que `administrador_general` y `contador_general` no tienen en la matriz (sí `super_admin`, `administrador_campus`, `asistente` y `admisiones`). El servidor responde 403 y el aviso global oculta toda la pantalla. Es la causa más probable por código y matriz; no se reprodujo contra su cuenta, y un permiso personalizado en su usuario podría cambiarlo | S/E | `permissions.ts:173` (solo ASSIGN), `admin.ts:525-534`, `sidebar.tsx:157-161`, `data-read-boundary.tsx` | E2 (decisión de permisos) |
| BEC-02 | El aviso global dice lo mismo para un 403, un 500 o un error de red, y esconde la pantalla entera sin decir la causa. Con un 403 debería decir que el rol no tiene permiso, no ofrecer "Reintentar". Afecta a todas las pantallas con consultas del barrido (GEN-03) | E | `data-read-boundary.tsx:40-41` | E2 |
| BEC-03 | "Ahorro Total" y el ahorro por tipo suman, por cada beca, los descuentos de **todos** los cargos del alumno de cualquier fecha y ciclo, sin filtrar cargos cancelados [NO VERIFICADO si hay cancelados con beca]. El cálculo se une por alumno y no por beca: si un alumno tiene dos becas vigentes (el sistema lo permite con aviso), su ahorro se cuenta dos veces. En la ficha del alumno el mismo valor se rotula "monto mensual" | D | `admin.ts:566-576`, `becas.tsx:766-777` | P-35 |
| BEC-04 | El indicador "Tipos de Becas: Activos en el sistema" cuenta todos los tipos, incluidos los inactivos | E | `becas.tsx:767` | E2 |
| BEC-05 | Reportes: con cero alumnos beneficiados las barras dividen entre cero (NaN) y "Calcular Ahorro Total" da NaN; ese botón además multiplica por 10 meses fijos y llama "mensual" al total acumulado, así que su "ahorro anual" no corresponde a nada | D | `becas.tsx:877-890, 1620-1650` | P-35, E2 |
| BEC-06 | Tres botones de maqueta: "Auditar Asignaciones" cuenta y avisa (busca un estado "Pendiente Renovación" que no existe, siempre 0 pendientes), "ACTIVA" solo muestra un aviso diciendo que no hace nada, "Manual" abre el mismo modal que "Asignar Beca" y repite un aviso | M/R | `becas.tsx:892-921` | E2 |
| BEC-07 | "Generar Reporte Mensual": "Excel" baja un CSV, "PDF" y "Word" bajan un .txt con el nombre del formato prometido; no es mensual ni filtra por periodo; "Descargado exitosamente" aunque el contenido sea texto plano | E | `becas.tsx:814-875` | E2 |
| BEC-08 | Modal "Documentos" de maqueta: lista fija de documentos con "Completo/Pendiente" iguales para todos los alumnos, botones "Ver" que muestran "descargado exitosamente" sin descargar nada, y "Subir Nuevo Documento" que no guarda. No existe tabla ni almacenamiento de documentos de beca en el sistema | M/E | `becas.tsx:1877-2000`; sin tablas `scholarship_documents` | P-36, E2 |
| BEC-09 | "Hermanos Inscritos" aparece siempre en 0 en cada alumno (valor fijo en el código) | E | `becas.tsx:689` | E2 |
| BEC-10 | `becasYDescuentosMock`: unas 100 líneas de datos inventados (USEBEQ, empresas de convenio, montos) sin ningún uso; además `empresas_convenio` en la tarjeta nunca se llena | M | `becas.tsx:563-665` | E1 |
| BEC-11 | Pestaña "Estudiantes con Becas": sin buscador ni filtros; una beca vencida o por vencer aparece como "Activa" (solo distingue activa/suspendida) mientras los indicadores sí usan la vigencia, así que las cifras y la lista no cuadran | E | `becas.tsx:683-695` | E2 |
| BEC-12 | Errores mudos: eliminar regla y "Ejecutar motor" no muestran nada si fallan; crear regla dice "Error al crear regla" sin la causa; las consultas de tipos de beca y de alumnos fallan sin aviso y dejan listas vacías (solo `/api/scholarships` está en el aviso global) | E | `becas.tsx:40-62, 262-280` | E2 |
| BEC-13 | Selector "Estudiante": dice "Buscar estudiante..." pero es un selector sin búsqueda con la lista completa del campus (D-31) | V | `becas.tsx:960-990` | E2 |
| BEC-14 | `GET /api/becas-auto/reglas` está definido dos veces (`fiscal.ts:680` y `misc.ts:979`); rige el que se registre primero | R | rutas | E1 |
| BEC-15 | El motor automático usa `user?.campus_id || 1` en la llave de consulta: sin campus caería en el campus 1 (inofensivo porque el servidor usa el de la sesión, pero engañoso) | V | `becas.tsx:29` | E1 |
| BEC-16 | Importar Excel: reporta "Se procesaron N asignaciones exitosamente" con `results.successful` aunque el servidor devuelva errores por fila; no se revisó el endpoint genérico de importación | E | `becas.tsx:520-535`, `payments.ts:~454` | pendiente de revisar |
| BEC-17 | En la lista de alumnos, "Fecha Asignación" salía cruda (`2026-08-01T00:00:00.000Z`); se vio en una captura de la pantalla corregida | V | captura 30-dic-2026 | E2 |

**Corregido el 30-dic-2026 (sin commit), con autorización de Karla:** BEC-01 a BEC-17 (P-35 y P-36 siguen abiertas con el cliente; mientras tanto rige la opción recomendada de cada una).
- BEC-01: la matriz de permisos (`shared/permissions.ts`) da `SCHOLARSHIPS.READ` a `administrador_general` y `contador_general`, que ya podían asignar becas. Con eso el asistente también puede responder consultas de becas para esos dos roles (usa el mismo permiso). El control negativo STC-01 pasó de `contador_general` a `auxiliar_contable`, único rol que sigue sin permiso.
- BEC-02: el aviso global (`data-read-boundary.tsx`) distingue un 403: dice que el rol no tiene permiso y no ofrece Reintentar; los demás errores siguen igual.
- BEC-03 y BEC-04: `GET /api/scholarships` calcula el ahorro del ciclo vigente (`cicloEscolarActual()`), sin cargos cancelados ni reestructurados, una vez por alumno (si tiene dos becas, se asigna a la vigente de mayor porcentaje y la otra fila va en 0) y devuelve `ciclo_ahorro`. Los indicadores y tarjetas dicen "Ahorro del ciclo 2026-2027" y el indicador de tipos cuenta solo los activos.
- BEC-05 y BEC-07: sin divisiones entre cero; se retiró "Calcular Ahorro Total"; el reporte es un solo CSV real (UTF-8 con BOM, comillas escapadas, protegido contra fórmulas) con una fila por tipo de beca y el ciclo en el nombre del archivo; la exportación de alumnos de una beca también es CSV real. Las tarjetas de "Ver Estudiantes" ya traen grupo, estado y ahorro.
- BEC-06, 08, 09, 10: se retiraron "Auditar Asignaciones", "ACTIVA", "Manual", el modal y el botón "Documentos", "Hermanos Inscritos" y el arreglo de datos inventados.
- BEC-11: pestaña de alumnos con buscador y filtro por estado; el estado ahora es Activa, Suspendida, Vencida o Por iniciar según la vigencia, y las vencidas no ofrecen Suspender.
- BEC-12, 13, 15, 16: errores con causa en crear y eliminar reglas y en ejecutar el motor, reglas con error y Reintentar, aviso con Reintentar si fallan los tipos de beca o los alumnos, selector de alumno con buscador (`StudentCombobox`), sin el campus 1 por omisión, y la importación ya revisa la respuesta del servidor (un 403 o un error no se reporta como "N exitosas"), avisa cuántas filas fallaron y actualiza la lista al terminar.
- BEC-14: se retiró el duplicado de `GET /api/becas-auto/reglas` en `misc.ts` (nunca se ejecutaba; rige el de `fiscal.ts`).
- Pruebas: `becas-lectura-ahorro.test.ts` (BEC-S01 a S04) y e2e 46 (BE-01 a BE-04).

**Lo real de la pantalla (se conserva):** el catálogo de tipos de beca, la asignación individual con vigencia y aviso de traslape, la edición con motivo del cambio, suspender y reactivar, y el motor automático por hermanos son operaciones reales contra el servidor.

### Fiscal y Contable
Cotejo del 30-dic-2026 con 6 capturas (una por pestaña, cuenta de Administrador General, campus sin PAC configurado) y el código (`fiscal-contable.tsx` 836 líneas, `fiscal.ts` 943, `sat-statistics.ts`, `reportes-contable.ts`, adaptador de Facturapi). **Corregido el 30-dic-2026 con autorización de Karla (ver el final de esta sección).** Prioridad alta: FIS-01 (el timbrado no puede guardar la factura), FIS-02/03 (doble timbrado y pagos no exitosos) y FIS-11 (el reporte para el contador suma pagos no exitosos). Hoy ningún campus ha timbrado de verdad: el registro del CSD con la llave de pruebas actual responde 422 por diseño y ninguna prueba cubre el camino de éxito, por eso estos defectos no se han manifestado.

| Id | Hallazgo | Tipo | Evidencia | Destino |
|---|---|---|---|---|
| FIS-01 | **El timbrado no puede guardar la factura.** `POST /api/fiscal/timbrar-lote` inserta con `ON CONFLICT (payment_id)`, pero `invoices` no tiene índice único sobre `payment_id` (solo la llave primaria). Se reprodujo en una base PG18 desechable con las migraciones del repo: `there is no unique or exclusion constraint matching the ON CONFLICT specification`. Con un PAC activo, el proveedor timbraría el CFDI, el INSERT fallaría, el pago seguiría "sin CFDI" y el siguiente intento volvería a timbrar: CFDI duplicados ante el proveedor | D/S | `fiscal.ts:200-211`, `0000_baseline.sql:425-448`; ninguna prueba cubre el éxito (`fiscal-timbrar-tenant.test.ts` y `campus-invoicing-config.test.ts` solo prueban el 503) | E2 (código) y decisión de migración |
| FIS-02 | El servidor no revisa si el pago ya tiene factura antes de timbrar y el `DO UPDATE` sobrescribiría el UUID de una factura emitida o cancelada. La pantalla solo ofrece pagos sin CFDI, pero la API acepta cualquier id (doble clic, dos usuarios, llamada directa) y no hay candado de concurrencia | S | `fiscal.ts:144-211` | E2 |
| FIS-03 | "Pagos sin CFDI" y las estadísticas incluyen pagos de cualquier estado (`pendiente`, `fallido`, `reversado`); el lote tampoco exige `estado = 'exitoso'`, así que se podría timbrar un pago fallido o reversado. El resto de los reportes sí filtran `exitoso` | D | `fiscal.ts:83-97, 147-163, 297-299`; `conciliacion.ts:852` | E2 |
| FIS-04 | La lista repite un pago por cada tutor del alumno (`LEFT JOIN student_guardian` sin filtro), con lo que el contador "N pagos sin CFDI" se infla y la llave de fila React se duplica. El receptor del CFDI es el primer tutor que devuelva la base, no necesariamente quien pagó (`payments.guardian_id` existe y no se usa; `es_responsable_pago` tampoco). Tope de 500 filas sin avisar | D | `fiscal.ts:83-97, 147-160, 268-282` | P-38, E2 |
| FIS-05 | Datos del CFDI fijos: forma de pago `01` (efectivo) para todo pago aunque haya sido con tarjeta o SPEI (el pago trae `metodo` y `subtipo_tarjeta`; el esquema ya describe crédito `04` y débito `28`); sin RFC del tutor se timbra al RFC genérico con nombre "Público en General" y régimen `605` fijo [NO VERIFICADO contra la guía de llenado CFDI 4.0 del SAT: para el RFC genérico se esperan nombre y régimen específicos, revisar con el contador]; concepto "Servicios de educación" fijo y `taxes: []`. Además la factura guardada omite los campos IEDU, `uso_cfdi`, `forma_pago` y `clave_prod_serv`, que existen en la tabla | D/F | `fiscal.ts:181-211`, `facturapi-adapter.ts:187-204`, `schema.ts:577-602` | P-37, P-38 |
| FIS-06 | Timbrado masivo: el servidor devuelve el motivo por pago (`datos_iedu_incompletos`, `error_sat`, `error_red`…) y la pantalla lo descarta; el usuario ve "1 errores" sin saber qué corregir. Con el campus sin PAC el botón se habilita y solo falla con 503 al pulsarlo. "1 pagos" sin singular | E | `fiscal-contable.tsx:441-462, 514` | E2 |
| FIS-07 | Sin auditoría del timbrado (solo el registro de CSD se audita), sin tope de tamaño del lote (llamadas secuenciales al PAC sin límite) y los ids no se validan como enteros positivos (uno inválido cuenta como `error_interno`) | S | `fiscal.ts:108-232` | E2 |
| FIS-08 | "Facturación automática al recibir pago" no existe: `timbrado_automatico` se puede guardar con `PUT /api/fiscal/config-automatica`, pero ningún código lo lee (nada timbra al llegar un pago). Con la bandera activa la pantalla afirma "El campus tiene activado el timbrado automático en sandbox". No hay control en pantalla para cambiarla y las 3 tarjetas "—" no tienen origen de datos. El `PUT` además pisa régimen y uso con `601`/`D10` si el cuerpo no los trae | E | `fiscal-contable.tsx:190-259`, búsqueda de `timbrado_automatico` (solo `fiscal.ts`, esquema, migración y pruebas) | P-39 |
| FIS-09 | Dos "pendientes" distintos con nombres casi iguales: Gestión CFDI muestra "Pendientes de timbrar" (pagos sin factura; 1 en la captura) y Reportes SAT "CFDI pendientes" (facturas en estado `pendiente`, que ningún flujo crea; 0 en la captura). Reportes SAT repite las tarjetas de Gestión CFDI y Gestión CFDI muestra el pendiente dos veces (tarjeta y panel PAC) | E/D | `fiscal-contable.tsx:126, 166, 712`; `sat-statistics.ts:30-32` | E2 |
| FIS-10 | Selector de período fijo en "Enero 2025 / Diciembre 2024 / Noviembre 2024" (hoy es diciembre de 2026) y `selectedPeriod` inicia en `2025-01`. Las estadísticas CFDI y SAT lo mandan en la llave de consulta pero el servidor lo ignora (siempre acumulado del campus); la exportación contable sí lo usa, pero solo deja elegir esos tres meses. Los filtros Ciclo y Período del encabezado tampoco aplican | E | `fiscal-contable.tsx:77, 83, 614-616, 673` | E2 |
| FIS-11 | **Contadores Externos:** el reporte suma todos los pagos del campus sin filtrar estado (cuenta pendientes, fallidos y reversados como ingreso) y sin filtro de tenant; "Tipo de reporte" (completo, ingresos, CFDI, conciliación) no se envía y el servidor solo produce un resumen mensual (mes, pagos, ingreso, CFDIs); "Reportes contables disponibles" siempre vacío; el texto promete "acceso read-only" para contadores externos aunque solo es un Excel descargable; el error de exportación muestra el JSON crudo | D/E | `reportes-contable.ts:29-77, 128-166`, `fiscal-contable.tsx:549-659` | P-40, E2 |
| FIS-12 | "Facturas CFDI recientes" siempre vacío: no existe ningún endpoint que liste facturas ni descargue XML/PDF, aunque `invoices` guarda `xml_content` y `pdf_base64`. `regenerar-cfdi` y `cancelar-cfdi` responden 503 siempre (aun con PAC activo) y la pantalla tiene dos mutaciones para ellos que nadie llama | E/M | `fiscal-contable.tsx:89-109, 172-184`, `fiscal.ts:314-367` | P-41 |
| FIS-13 | Integración PAC: el registro del CSD con la llave de pruebas actual devuelve 422 por diseño (Facturapi pide una User Secret Key para organizaciones sandbox) y la pantalla deja intentarlo sin avisar. Muestra RFC pero no razón social ni vencimiento del CSD (se guarda `fecha_vencimiento_csd` y nadie marca `vencido`); sin configuración muestra "Timbres: 0" en lugar de "No disponible"; la contraseña de la llave se recorta con `trim` y la extensión se valida solo en minúsculas (`.cer`/`.key`) | E/V | `fiscal.ts:395-402, 434-440, 528-531`, `fiscal-contable.tsx:272-279, 416-418` | P-37, E2 |
| FIS-14 | `auxiliar_contable` tiene `FISCAL.READ` sin `CONFIGURE`, pero ve el formulario de CSD y el botón de timbrar; al usarlos recibe 403. Ya funciona el filtro del servidor; falta ocultar o desactivar los controles en pantalla | V | `permissions.ts:311`, `fiscal-contable.tsx:377, 481` | E2 |
| FIS-15 | Código muerto y duplicado: componente `ReportesSAT` no montado (con una mutación que siempre lanza), mutaciones `regenerarCFDI` y `cancelarCFDI`, `Eye` y otros imports sin uso; "No disponible por ahora" aparece dos veces en Reportes SAT; `GET /api/fiscal/pendientes-cfdi` está duplicada con y sin `:campusId`; `configurar-pac` y `generar-reporte-contable`/`generar-reporte-sat` son stubs que la pantalla no llama | R | `fiscal-contable.tsx:724-787`, `fiscal.ts:68, 256, 547-651` | E1 (con confirmación de Karla) |
| FIS-16 | Las pestañas son componentes definidos dentro de `FiscalContable` y `useToast()` vive en ese padre: cada toast vuelve a renderizar el padre, crea componentes nuevos y React los desmonta y vuelve a montar. Efecto esperado: al timbrar, el aviso "N CFDIs generados" (`progreso`) se pierde al instante; al fallar el registro del CSD se borran la contraseña y los archivos elegidos. **Por semántica de React y lectura del código; no se reprodujo en navegador** | V | `fiscal-contable.tsx:75, 81, 190, 262, 429, 549` | E2 |

**Lo real de la pantalla (se conserva):** el estado del PAC y de la configuración por campus, el registro del CSD (cuando el proveedor lo permita), las estadísticas acumuladas de facturas y el resumen mensual exportable. El timbrado sigue limitado a sandbox y el servidor rechaza producción (`SANDBOX_ONLY`); eso no se toca.

**Corregido el 30-dic-2026 (sin commit), con autorización de Karla:**
- FIS-01, 02, 03, 04, 07: la lógica de pendientes y timbrado vive en `server/lib/invoicing/stamp-batch.ts`. Solo pagos `exitoso` sin factura de ningún estado, una fila por pago (receptor: el tutor del pago y, si no lo trae, el responsable de pago); candado de PostgreSQL por pago (dos solicitudes simultáneas timbran una sola vez); validación de CURP, nivel y clave de autorización antes de llamar al proveedor; INSERT simple, sin `ON CONFLICT`; si el INSERT falla tras timbrar se responde `timbrado_sin_registro` con el UUID; lote de hasta 100 enteros positivos sin repetidos; auditoría `cfdi_timbrar_lote` (ids y conteos, sin datos personales); la lista avisa si se truncó a 500. `GET /api/fiscal/pendientes-cfdi` (con y sin `:campusId`) comparte un solo manejador y valida `mes` (AAAA-MM).
- FIS-01 (índice): migración **0016** preparada, **no aplicada** (índice único `invoices_payment_id_unique` con guarda de duplicados); runbook en `docs/MIGRACION-0016-CLOUD-SQL.md`. El código no depende de ella.
- FIS-05 (parcial): la factura guardada ya conserva CURP, nivel, autorización, uso de CFDI, forma de pago y clave de producto. **Siguen fijos** la forma de pago `01`, el RFC genérico con régimen `605` y el concepto, hasta P-37 y P-38.
- FIS-06, 14, 16: la pantalla se reescribió con una función por pestaña (ya no se remontan al salir un aviso); el resultado del lote lista el motivo por pago y permanece; aviso y botón desactivado cuando el campus no tiene PAC activo en sandbox; controles desactivados con nota para roles sin `FISCAL.CONFIGURE`; tope de 100 por lote en pantalla; singular y plural.
- FIS-08 (parcial): "Facturación Automática" dice que no existe y que se timbra por lote; se retiraron las tarjetas "—". El `PUT /api/fiscal/config-automatica` no se tocó (P-39).
- FIS-09, 10: "pendientes" significa lo mismo en Gestión CFDI y en Reportes SAT (pagos exitosos sin factura; la tarjeta ahora dice "Pagos pendientes de timbrar"); las estadísticas son acumuladas y lo dicen; los períodos del reporte contable son los últimos 12 meses reales y "Últimos 12 meses".
- FIS-11: el reporte contable (`fetchContableData`) suma solo pagos exitosos y solo la escuela de la sesión, valida `ciclo` y `periodo` (400 en vez de 500) y exige campus y escuela en la sesión. **Cambia una cifra:** el ingreso exportado deja de incluir pagos pendientes, fallidos y reversados. Se retiraron "Tipo de reporte" y "Reportes contables disponibles"; el texto aclara que el contador no tiene acceso y recibe el archivo; el error de exportación ya no muestra JSON crudo.
- FIS-12 (parcial): el texto de "Facturas CFDI recientes" explica que se consultan en el panel del proveedor; `regenerar-cfdi` y `cancelar-cfdi` no se tocaron (P-41).
- FIS-13: nota previa sobre el 422 de la llave de pruebas; razón social y vigencia del CSD visibles; "Timbres: No disponible" (el servidor devuelve `null` sin configuración); la contraseña ya no se recorta; `.cer` y `.key` se aceptan en mayúsculas.
- FIS-15: se retiró el código muerto de la pantalla (`ReportesSAT`, mutaciones de regenerar y cancelar, imports). Los stubs del servidor (`configurar-pac`, `generar-reporte-*`) no se tocaron.
- Asistente: la ficha de `/fiscal-contable` ya no promete notas de crédito ni facturas automáticas.
- Pruebas: `server/tests/fiscal-timbrado-lote.test.ts` (FTL-01 a FTL-12, base real con proveedor simulado) y e2e 47 (FC-01 a FC-06). FC-03 se corrió contra la pantalla anterior y falla (la contraseña se vacía): reproduce FIS-16. Cambio en `e2e/35-reportes-pdf.spec.ts`: ya no espera la tarjeta retirada "Reportes contables disponibles"; ahora exige el generador real ("Reportes para contadores externos" y el botón habilitado).

### Centro de Comandos
Cotejo y corrección del 30-dic-2026 con una captura (cuenta de Administrador General: facturado $892.32, tasa de cobro 0%, índice de mora 100%, 555 estudiantes, las cinco tareas con palomita verde) y el código (`centro-comandos.tsx` 189 líneas, `GET /api/dashboard/comandos` en `misc.ts:952`, manejador viejo `GET /api/dashboard/comandos/:campusId` en `conciliacion.ts:558`). La pantalla pide la ruta sin campus (la llave de consulta solo usa su primer elemento), así que rige el manejador de `misc.ts`. **Corregido el mismo día** (ver el párrafo "Corregido el 30-dic-2026" al final de esta sección). Por la decisión D-4 esta pantalla se absorberá en el tablero del contador; las correcciones de abajo son de cifras y avisos y sirven tal cual para ese bloque.

| Id | Hallazgo | Tipo | Evidencia | Destino |
|---|---|---|---|---|
| CMD-01 | **Las tareas urgentes siempre dicen "todo en orden".** El servidor devuelve fijos en 0 `cfdi_pendientes`, `deudores_criticos`, `cuotas_vencidas` y `becas_por_vencer`; la pantalla pinta palomita verde en cada una. En la captura la mora es 100% y aun así "Familias con 30+ días de adeudo" aparece en verde; Fiscal y Contable mostraba 1 pago pendiente de timbrar y aquí sale como atendido. Solo `spei_pendientes` es un conteo real | E/D | `misc.ts:972`, `centro-comandos.tsx:100-128` | E2 |
| CMD-02 | **El índice de mora mezcla ciclos.** El numerador es la cartera vencida de todos los ciclos (`portfolioTotalsSql` sin filtro de ciclo) y el denominador solo lo facturado del ciclo vigente, con tope de 100%. Con adeudos de ciclos anteriores o migrados la cifra sube a 100% aunque el ciclo actual vaya bien. La decisión del 07-dic dice "vencido entre facturado del ciclo"; el tablero de administración (`GET /api/admin/dashboard/:campusId`) ya usa `portfolioTotalsSql({ ciclo: true })` [NO VERIFICADO que en esta captura sea esa la causa: no se consultó la base de Karla] | D | `misc.ts:964-969`, `portfolio.ts:40-54`, `admin.ts:267` | E2 |
| CMD-03 | Los KPIs usan `resumen.x || kpis?.y || 0`: un cero real se reemplaza por otra cifra del tablero (`/api/admin/dashboard`, otras definiciones). Con "Facturado este mes" en 0 mostraría el total del tablero bajo la etiqueta "este mes"; una tasa de cobro de 0% se sustituiría por la tasa del tablero. La pantalla hace esa segunda consulta solo para eso | D | `centro-comandos.tsx:28-30, 71-74` | E2 |
| CMD-04 | Permiso desalineado: el menú muestra Centro de Comandos a quien tiene `FISCAL.READ`, pero el servidor exige `FINANCIAL.READ`. `auxiliar_contable` tiene el primero y no el segundo: ve la opción y recibe 403 (aviso global de permiso). **Decisión de Karla (30-dic-2026): `auxiliar_contable` sigue viendo la opción**; se resolvió del lado del servidor (ver abajo). La ruta `/centro-comandos` solo existe para el superadmin; la del menú es `/comandos-contador` | V/S | `sidebar.tsx:240-246`, `misc.ts:952-955`, `permissions.ts:311` | E2 (decisión de permisos) |
| CMD-05 | Los atajos no llevan al lugar que dicen: "Pagos pendientes de timbrar CFDI" y "Timbrado masivo CFDI" abren Fiscal y Contable en la pestaña Gestión CFDI, no en Timbrado masivo; "Transacciones SPEI sin conciliar" abre Caja en su pestaña inicial | E | `centro-comandos.tsx:101-105, 144` | E2 |
| CMD-06 | "Facturado este mes" cuenta cargos creados este mes (fecha de emisión) por su monto base, antes de becas; el rótulo no lo dice. Es la pregunta abierta P-03 | D | `misc.ts:962` | P-03 |
| CMD-07 | Código y datos muertos: el servidor siempre devuelve `tareas_hoy: []` y `alertas: []`, así que el bloque "Alertas del sistema" nunca se muestra y el listado de tareas del servidor nunca se usa (rige la lista fija de la pantalla); `urgencyColor`, `useMutation`, `useQueryClient`, `apiRequest`, `toast`, `Badge`, `Clock` y otros imports sin uso; `user?.campus_id || 1` cae al campus 1 sin sesión (igual que BEC-15) | R/M | `centro-comandos.tsx:1-50, 166-186` | E1 |
| CMD-08 | Dos manejadores del mismo servicio: el activo (`misc.ts`, definiciones del 07-dic) y `GET /api/dashboard/comandos/:campusId` en `conciliacion.ts`, que conserva las fórmulas retiradas por decisión (tasa = cobrado / (cobrado + pendiente), mora = pendiente / total, ingresos sin filtro `exitoso`, CFDI pendientes con pagos no exitosos). La pantalla nunca lo llama; solo lo ejercen las pruebas DCG-01 y DCG-03. El plan de unificación ya lo marca para retiro | R/D | `conciliacion.ts:558-606`, `dashboard-comandos-guard.test.ts`, `PLAN-UNIFICACION-PANTALLAS.md:49` | E1 (con confirmación) |
| CMD-09 | Sin consulta de errores propia: si `/api/dashboard/comandos` falla, el aviso global oculta la pantalla (correcto), pero el barrido e2e 34 no incluye esta pantalla en su lista | V | `data-read-boundary.tsx:8`, `34-barrido-simulados.spec.ts:20-23` | E2 |
| CMD-10 | Dos rutas para la misma pantalla (`/centro-comandos` y `/comandos-contador`) y refresco automático cada 60 s de consultas de cartera y riesgo por cada pestaña abierta | V | `App.tsx:122-123`, `centro-comandos.tsx:25` | E1 |

**Propuesta de corrección (pendiente de autorización de Karla):** servidor: las cuatro tareas con conteo real y la misma definición que su pantalla destino (CFDI: pagos exitosos sin factura, como Fiscal; 30+ días: alumnos con adeudo vencido de 30 días o más, como Riesgo; cuotas: cargos de convenio abiertos con vencimiento hoy o anterior, como Planes de Pago; becas: becas activas cuya vigencia termina en el mes), mora del ciclo vigente, todo filtrado por escuela. Pantalla: quitar los `||` y la consulta al tablero, rotular "Facturado este mes (cargos emitidos)", `Alumnos con 30+ días de adeudo` (Riesgo lista alumnos, no familias), palomita verde solo cuando el conteo es 0 de verdad, atajos con `?tab=timbrado-lote` en Fiscal, retiro de código muerto. Permiso: alinear el menú a `FINANCIAL.READ` (los cuatro roles que el servidor ya permite). Retiro del manejador viejo de `conciliacion.ts` con ajuste de DCG-01 y DCG-03 para que ejerzan el alias (no se borra la cobertura de permisos).

**Corregido el 30-dic-2026** (autorizado por Karla: corrección completa, `auxiliar_contable` conserva la opción del menú y se retira el manejador viejo):
- **CMD-01:** `contarTareasComandos` (`server/lib/comandos-tareas.ts`, nuevo) cuenta las cinco tareas con la definición de su pantalla destino y filtro de campus y escuela: CFDI = pagos exitosos sin factura (comparte condición con la lista de Fiscal, `countPaymentsWithoutCfdi`); SPEI = movimientos bancarios pendientes del campus; alumnos con 30+ días = alumnos con saldo abierto cuyo cargo vencido más antiguo tiene 30 días o más (cartera única); cuotas de convenio = cargos abiertos vencidos de un plan activo; becas = becas activas que terminan entre hoy y el fin del mes. Un fallo de base da 500, no un cero. Se quitaron `tareas_hoy` y `alertas` (siempre vacías).
- **CMD-02 y CMD-03:** la mora usa `portfolioTotalsSql({ ciclo: true })` (vencido del ciclo vigente entre facturado del ciclo); `vencido_centavos` ahora es el del ciclo. La pantalla ya no sustituye un cero por cifras del tablero ni consulta `/api/admin/dashboard`.
- **CMD-04 (decisión de Karla):** la ruta admite a quien tenga `FISCAL.READ` o `FINANCIAL.READ` y entrega cada dato solo con el permiso de su módulo (cifras financieras: `FINANCIAL.READ`; CFDI: `FISCAL.READ`; SPEI: `PAYMENTS.READ`; riesgo y convenios: `RECEIVABLES.READ`; becas: `SCHOLARSHIPS.READ`; alumnos: `STUDENTS.READ`). Lo que el rol no puede ver llega como `null` y la pantalla dice "Sin permiso" (no un cero ni una palomita). Efecto para `auxiliar_contable`: entra y ve CFDI, riesgo, convenios y estudiantes; no ve cifras financieras ni becas. Asistente y admisiones siguen en 403. Sin escuela o campus en la sesión (superadmin sin campus) responde 400 en vez de un tablero en ceros. Los accesos rápidos se filtran con los mismos permisos del menú.
- **CMD-05:** los atajos abren `/fiscal-contable?tab=timbrado-lote` y `/caja-conciliacion?tab=conciliacion` (ambas pantallas leen `?tab=` y lo validan contra su lista de pestañas). La tarea sin permiso no es un enlace.
- **CMD-07:** retirados `urgencyColor`, imports sin uso, el bloque de alertas, `user?.campus_id || 1` y el nombre "Familias" (ahora "Alumnos con 30+ días de adeudo"). Rótulos: "Facturado este mes (cargos emitidos)" e "Índice de mora (ciclo vigente)".
- **CMD-08:** retirado `GET /api/dashboard/comandos/:campusId` de `conciliacion.ts`. DCG-01 y DCG-03 ahora ejercen `GET /api/dashboard/comandos` (se conserva la cobertura de permisos; DCG-05 comprueba que la ruta vieja da 404); `access-scope.test.ts` y `barrido-simulados.test.ts` dejaron de listar la ruta retirada (el alcance por campus y escuela del servicio vigente lo cubren CMT-03 y CMT-05).
- **Parciales:** **CMD-06** ("Facturado este mes" sigue contando cargos emitidos a monto base; solo se rotuló; espera P-03). **CMD-10** (no se tocó: `/centro-comandos` sigue existiendo solo para el superadmin y el refresco de 60 s se conserva; con una sola consulta ya no pesa). **CMD-09** (el barrido e2e 34 no incluye esta pantalla; el aviso global la oculta y se cubre en el barrido unitario `degraded`; sin cambio).
- Pruebas nuevas: `server/tests/comandos-tareas.test.ts` (CMT-01 a CMT-09, base real) y `e2e/48-centro-comandos.spec.ts` (CC-01 a CC-03).
- Por verificar con datos reales: que el índice de mora de la captura (100%) baje al corregirse (depende de cuánto adeudo de ciclos anteriores haya en la base de Karla; no se consultó).

## 5. Decisiones y reglas ya tomadas

| Fecha | Decisión | Dónde |
|---|---|---|
| 7-dic-2026 | Cobrado, tasa de cobro, índice de morosidad y cartera con una sola definición | `docs/DECISIONES-CIFRAS-FINANCIERAS.md` |
| 28-dic-2026 | Pagos pasa a pestaña de solo lectura de Caja | Preguntas D-1 |
| 28-dic-2026 | Planes de Pago y Calendario Fiscal pasan a pestañas | Preguntas D-2 |
| 28-dic-2026 | Notificaciones se oculta hasta que envíe | Preguntas D-3 |
| 28-dic-2026 | El Centro de Comandos se absorbe en el tablero del contador | Preguntas D-4 |
| 28-dic-2026 | Una sola importación con las 2 plantillas reales | Preguntas D-5 |
| 28-dic-2026 | `demo-setup` y `demo-aprobaciones` se retiran de producción | Preguntas D-6 |
| 28-dic-2026 | El portal de padres no se modifica | Preguntas D-7 |
| 28-dic-2026 | Se retiraron 6 archivos sin uso (etapa 0) | `docs/PLAN-UNIFICACION-PANTALLAS.md` |

## 6. Lo que sigue abierto

- **De Karla:** responder P-01 a P-03 del facturado, autorizar el alcance de la etapa 1 del plan, mirar el monto de "Mensualidades" en Configuración de Pagos (I-01) y enviar las capturas restantes.
- **Cifras:** el facturado (monto base contra neto, cancelados, vencimiento contra emisión) espera al cliente. No se toca código de cifras hasta entonces.
- **Seguridad (I-04):** los hallazgos de la sección 7 del inventario siguen sin corregir. Los del portal de padres esperan la revisión de Karla.

## 7. Registro de sesiones

| Fecha | Qué se hizo |
|---|---|
| 23-dic-2026 | Inventario de las 40 vistas con seis lecturas en paralelo; 31 funciones repetidas |
| 29-dic-2026 | Corrección de REP-01, 02, 04, 05, 07, 08, 09, 11 y 12 (servidor y pantalla); preguntas P-29 a P-31; pruebas FIN-30 y FIN-31 |
| 30-dic-2026 | Centro de Comandos (una captura y código): CMD-01 a CMD-10; tareas con ceros fijos, mora que mezcla ciclos y menú con permiso distinto al del servidor. Corregido tras la autorización de Karla (auxiliar_contable conserva el menú; se retira el manejador viejo). Pruebas CMT-01..09 y CC-01..03 |
| 30-dic-2026 | Cotejo de Fiscal y Contable (6 capturas y código): FIS-01 a FIS-16; preguntas P-37 a P-41. FIS-01 reproducido en PG18 desechable (el INSERT del timbrado falla por falta de índice único). Corrección autorizada y hecha el mismo día: timbrado por lote en `stamp-batch.ts`, pendientes y reporte contable solo con pagos exitosos, pantalla reescrita, migración 0016 preparada sin aplicar; pruebas FTL-01 a FTL-12 y e2e 47 |
| 30-dic-2026 | Cotejo de Becas y Descuentos (captura del aviso y código): BEC-01 a BEC-16; causa probable del aviso permanente: permisos de Administrador General (BEC-01); preguntas P-35 y P-36. Corrección autorizada: permisos, aviso de 403, ahorro del ciclo, retiro de maquetas y documentos, CSV real, filtros y errores visibles |
| 30-dic-2026 | Cotejo de Asignación de Precios (2 capturas y código): ASG-01 a ASG-11; pregunta P-34. Corrección: vista previa del servidor, alcance por alumno o nivel, confirmación, auditoría, guarda de sincronización y retiro del panel duplicado de Cargos |
| 29-dic-2026 | Corrección de Catálogo Productos (CAT-01 a 05, 07 a 10 y 12), auditoría del catálogo en el servidor y GEN-02; pruebas CAT-15, CAT-15b, CAT-16 y e2e 45 |
| 29-dic-2026 | Cotejo de Catálogo Productos (3 capturas y código): CAT-01 a CAT-12 y GEN-02; preguntas P-32 y P-33 |
| 29-dic-2026 | CI en rojo desde el 29-dic (e2e CB-05): la vista previa del PDF bancario ya no decía "la base de datos no cambió"; se restauró la frase sin el texto técnico. Suite e2e completa (117 pasan, 20 omitidas) y unitarias (1700) corridas en PostgreSQL 18 desechable; la fecha de la tarjeta de Stripe se revirtió por el e2e 33 |
| 29-dic-2026 | Cotejo de Reportes Financieros contra el código (REP-01 a REP-12); faltan capturas |
| 28-dic-2026 | Retiro de 6 archivos sin uso; 7 decisiones de producto; documentos de preguntas y plan; cotejo de Dashboard, Estudiantes, Familias, Cargos y Pagos |
| 28-dic-2026 | Se encontró que las cifras ya estaban unificadas desde el 7-dic; se corrigió la sección 5 del inventario |
| 29-dic-2026 | Cotejo de Cuentas por Cobrar (10 capturas): CXC-01 a CXC-15; hallazgos de prioridad alta en reportes con datos inventados y en promesas de pago |
| 29-dic-2026 | Cotejo de Caja y Conciliación (6 capturas y código): CAJ-01 a CAJ-19; altas en excedente de efectivo, HTML del recibo, conciliación sin aviso y cierre de caja |
| 29-dic-2026 | Corrección de EXC-01, 02, 05, 06, 07 y 11 (bandeja con error visible, bloqueo de débitos en el servidor, selector de cargos con búsqueda, lista por origen); prueba de débito agregada; e2e 08 y 40 no corridos |
| 29-dic-2026 | Cotejo de Excepciones bancarias (2 capturas y código): EXC-01 a EXC-11; altas en errores mostrados como "todo conciliado", retiros aplicables como pago y pagos parciales que solo se descartan |
| 29-dic-2026 | Corrección de CAJ-16 y CAJ-17 (ordenante en transferencia manual, lector de CSV con comillas y avisos); pruebas de `csv-bancario`; e2e no corridos |
| 29-dic-2026 | Corrección de CAJ-03, CAJ-05, CAJ-14, CAJ-15, CAJ-18 y CAJ-19 (importe en letras, cierre en pestaña propia, reporte del corte); e2e 10 y 24 cambian de pestaña; no corridos |
| 29-dic-2026 | Corrección de CAJ-04, CAJ-11 y CAJ-12 en Caja y Conciliación; e2e 10 y 24 ajustados al paso de confirmación; no corridos |
| 29-dic-2026 | Primera corrección de código: Cuentas por Cobrar (reportes reales, textos veraces, selectores, filtros). tsc y build correctos; prueba nueva de 10 casos pasa; e2e no corridos |

## 8. Siguiente paso

Seguir con Riesgo (Fiscal y Contable queda a la espera de P-37 a P-41 y de que Karla aplique la migración 0016) (CAT-06 y CAT-11 esperan P-32 y P-33). La familia Caja y banco (Pagos, Caja y Conciliación, Excepciones) ya está cotejada completa. Al cotejar una pantalla: pasar su fila de la sección 3 a **cotejada**, agregar sus hallazgos a la sección 4 con el siguiente número y registrar la sesión en la sección 7.
