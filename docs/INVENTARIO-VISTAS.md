# Inventario de vistas y funciones de EduPay

**Estado:** borrador para revisión, 23-dic-2026. Rama `puente-firebase`.
**Propósito:** documentar qué funcionalidad está realmente programada en cada pantalla, detectar funciones repetidas y proponer una estructura de pantallas más clara. Es un documento de trabajo para futuras modificaciones; **no cambia código**.
**Cómo se hizo:** lectura estática de las 40 vistas de `client/src/pages/`, de los componentes que importan y de los endpoints que llaman en `server/routes/`. Seis lecturas en paralelo por dominio y una verificación puntual de los hallazgos más fuertes (marcados con "verificado" en la sección 7). **No se ejecutó la aplicación, ni pruebas, ni se consultó ninguna base de datos.** Todo lo que dice "funciona" significa "está conectado a un endpoint real según el código", no "se probó en pantalla".
**Cotejo pendiente:** la sección 10 queda para contrastar con las capturas del frontend y de la sesión de superadmin.

## 1. Cómo leer este documento

| Estado | Significado |
|---|---|
| funciona | La acción llama a un endpoint real que existe y la respuesta se usa en pantalla |
| parcial | Hace algo real, pero con partes fijas, campos que el servidor no devuelve o filtros sin efecto |
| maqueta | Se ve como funcionalidad, pero los datos o los botones son fijos o no hacen nada |
| muerto | No es alcanzable (sin ruta, sin importador, rama que nunca se renderiza) |

- Las referencias `archivo:línea` están en el detalle por vista (anexo B). Los números de línea pueden moverse con cualquier cambio posterior.
- `[NO VERIFICADO]` marca lo que no se pudo confirmar con el código.
- Las propuestas de estructura (sección 8) son propuestas: la decisión de producto es tuya.
- Todo ejemplo usa datos ficticios.

## 2. Mapa de acceso

### 2.1 Quién ve qué en el menú lateral

Generado ejecutando la función real `hasPermission` de `shared/permissions.ts` sobre las 27 opciones de `client/src/components/layout/sidebar.tsx`. "sí*" para `admisiones`: ese rol no usa el filtro por permiso, sino una lista fija (Dashboard, Estudiantes, Familias, Pagos y Reportes), con etiquetas cambiadas ("Pagos de Inscripciones", "Reportes de Inscripciones" que apunta a `/reportes-admisiones`).

| Menú | Ruta | Sección | Permiso | super_admin | administrador_general | administrador_campus | contador_general | auxiliar_contable | admisiones | asistente |
|---|---|---|---|---|---|---|---|---|---|---|
| Dashboard | / | principal | DASHBOARD.READ | sí | sí | sí | sí | sí | sí* | sí |
| Estudiantes | /estudiantes | academico | STUDENTS.READ | sí | sí | sí | sí | sí | sí* | sí |
| Familias | /familias | academico | FAMILIES.READ | sí | sí | sí | sí | sí | sí* | sí |
| Gestión de Usuarios | /usuarios | administrativo | USERS.READ | sí | sí | sí | no | no | no | no |
| Cargos | /cargos | financiero | CHARGES.READ | sí | sí | sí | sí | sí | no | sí |
| Pagos | /pagos | financiero | PAYMENTS.READ | sí | sí | sí | sí | sí | sí* | sí |
| Cuentas por Cobrar | /cuentas-por-cobrar | financiero | RECEIVABLES.READ | sí | sí | sí | sí | sí | no | no |
| Caja y Conciliación | /caja-conciliacion | financiero | RECEIVABLES.READ | sí | sí | sí | sí | sí | no | no |
| Excepciones bancarias | /excepciones-conciliacion | financiero | RECEIVABLES.READ | sí | sí | sí | sí | sí | no | no |
| Reportes Financieros | /reportes-financieros | financiero | REPORTS.READ | sí | sí | sí | sí | sí | sí* | sí |
| Catálogo Productos | /catalogo-productos | financiero | CONCEPTS.READ | sí | sí | sí | no | no | no | no |
| Asignación de Precios | /asignacion-precios | financiero | CONCEPTS.CONFIGURE | sí | sí | sí | no | no | no | no |
| Becas y Descuentos | /becas | financiero | SCHOLARSHIPS.ASSIGN | sí | sí | sí | sí | no | no | no |
| Fiscal y Contable | /fiscal-contable | financiero | FISCAL.READ | sí | sí | sí | sí | sí | no | no |
| Importación de Datos | /importacion-datos | sistema | SYSTEM.IMPORT | sí | sí | no | no | no | no | no |
| Notificaciones | /notificaciones | sistema | SYSTEM.READ | sí | sí | sí | no | no | no | no |
| Reportes | /reportes | sistema | REPORTS.READ | sí | sí | sí | sí | sí | no | sí |
| Configuración | /configuracion | sistema | SETTINGS.CONFIGURE | sí | sí | sí | no | no | no | no |
| Configuración de Pagos | /configuracion-pagos-completa | sistema | SETTINGS.CONFIGURE | sí | sí | sí | no | no | no | no |
| Aprobaciones | /aprobaciones | sistema | SYSTEM.APPROVE | sí | sí | no | no | no | no | no |
| Historial | /historial | sistema | SECURITY.READ | sí | sí | sí | sí | no | no | no |
| Centro de Comandos | /comandos-contador | contador | FISCAL.READ | sí | sí | sí | sí | sí | no | no |
| Riesgo | /reporte-riesgo | contador | RECEIVABLES.READ | sí | sí | sí | sí | sí | no | no |
| Planes de Pago | /planes-pago | contador | RECEIVABLES.READ | sí | sí | sí | sí | sí | no | no |
| Calendario Fiscal | /calendario-financiero | contador | FISCAL.READ | sí | sí | sí | sí | sí | no | no |
| Reporte Consejo | /reporte-consejo | contador | FINANCIAL.READ | sí | sí | sí | sí | no | no | no |
| Antigüedad de Saldos | /reporte-antiguedad-saldos | contador | REPORTS.READ | sí | sí | sí | sí | sí | no | sí |

Observaciones del menú:
- "Caja y Conciliación" y "Excepciones bancarias" piden `RECEIVABLES.READ` en el menú, pero el servidor exige `PAYMENTS` en varias rutas de caja: el menú y la API no se corresponden (detalle en la sección 7).
- "Calendario Fiscal" (menú) se llama "Calendario Financiero" en la pantalla; el menú pide `FISCAL.READ` y la API `CALENDAR.READ`.
- "Centro de Comandos" apunta a `/comandos-contador`; el menú pide `FISCAL.READ` y la API `FINANCIAL.READ`.
- El menú de `admisiones` incluye `/capacitacion`, que no existe en `App.tsx`.
- `admisiones` ve "Familias" y "Pagos de Inscripciones", pero su rol no tiene `FAMILIES.READ` ni `PAYMENTS.READ`: recibe 403 y listas vacías.

### 2.2 Tablero de inicio por rol (`RoleBasedDashboard`)

| Rol | Pantalla de inicio |
|---|---|
| super_admin, administrador_general, administrador_campus, contador_general, auxiliar_contable | `admin-dashboard.tsx` |
| admisiones, asistente | `dashboard-admisiones.tsx` (el asistente recibe este tablero aunque su menú no incluye Admisiones) |
| tutor (guardian) | Siempre `portal-padres-3clics.tsx`; nunca ve menú ni encabezado |

### 2.3 Rutas de `App.tsx`

**Públicas (sin sesión):** `/sso` (canje del Dashboard), `/acceso-padres`, `/demo-setup`, `/pagar/:token` (enlace mágico). Con `SSO_ONLY` activo el inicio de sesión propio se reemplaza por un redireccionamiento al Dashboard, salvo la ruta de acceso de emergencia del superadmin.

**Rutas del personal sin opción en el menú:** `/admin`, `/dashboard-admisiones`, `/reportes-admisiones` (solo por el menú sustituido de admisiones), `/configuracion-inicial` (entra por `OnboardingGuard`), `/demo-aprobaciones`, `/portal-3clics`, `/migration-refeerence`, `/profile` (desde el encabezado), `/demo-setup`.

**Alias y redirecciones:** `/semaforo-riesgo` a `/reporte-riesgo`; `/emision-cargos` a `/cargos`; `/comandos-contador` es la ruta real del Centro de Comandos y `/centro-comandos` existe solo para `super_admin`; `/perfil` existe solo para `super_admin`, `/profile` para todos.

**El superadmin tiene un ruteo aparte** (no pasa por `OnboardingGuard`). Frente al personal de campus: no tiene `/dashboard-admisiones`, `/reportes-admisiones`, `/configuracion-inicial`, `/portal-3clics`, `/demo-aprobaciones` ni `/migration-refeerence`; sí tiene `/centro-comandos`, `/perfil` y `/migracion`. Una ruta desconocida muestra `AdminDashboard` en lugar de "No encontrado". Esto importa para tus capturas: lo que ve el superadmin no es lo que ve un administrador de campus.

**Rutas sin salida útil:** `/migracion` y `/migration-refeerence` muestran un componente "No disponible por ahora" y no hay enlace a ellas desde ninguna parte. `checkout.tsx` no tiene ruta.

## 3. Estado de cada vista

Las líneas útiles son estimaciones de quien leyó cada archivo, no una medición. Los detalles y la evidencia están en el anexo B.

### 3.1 Personas
| Vista | Ruta | Líneas | Estado | Lo más relevante |
|---|---|---|---|---|
| Estudiantes | `/estudiantes` | 1722 | funciona, con columnas vacías | "Saldo pendiente", "Responsable" y teléfono salen siempre vacíos o en $0 porque `students` no tiene esas columnas; "Exportar Excel" y "Exportar CSV" hacen lo mismo y ignoran los filtros |
| Familias | `/familias` | 2921 | funciona, con ~38 % muerto | ~1,050 líneas de formularios individuales que no se pueden mostrar; "Vincular estudiantes" es simulado; "Cancelar" de la importación no cierra el diálogo |
| Usuarios | `/usuarios` | 1074 | funciona, con defectos | Abre el diálogo de credenciales antes de que responda el alta; la ayuda dice 8 caracteres y el servidor exige 12; "Exportar lista" sin acción; "Enviar email" simulado |
| Perfil | `/profile` | 1408 | funciona | La pestaña 2FA descarta los códigos de respaldo; la rama de tutor es inalcanzable |

### 3.2 Cargos, cobro y seguimiento
| Vista | Ruta | Líneas | Estado | Lo más relevante |
|---|---|---|---|---|
| Cargos | `/cargos` | 760 (+222) | funciona, con formularios duplicados | 3 formularios de emisión contra el mismo endpoint y 2 de cargo extraordinario; "Exportar CSV" exporta Excel |
| Pagos | `/pagos` | 946 | casi maqueta | Solo la lista es real; KPIs, gráficas y pestaña Conciliación son cifras fijas; el "recibo fiscal timbrado" es HTML del cliente con RFC y folio inventados |
| Cuentas por Cobrar | `/cuentas-por-cobrar` | 2073 | parcial | Abre en la pestaña Reportes, que es maqueta; "Iniciar cobranza" no se puede usar (filtro "Vencido" contra "VENCIDO"); recordatorios y promesas solo insertan filas, no envían nada |
| Planes de Pago | `/planes-pago` | 821 | funciona | "Marcar pagada" duplica el cobro de efectivo de Caja |
| Calendario Financiero | `/calendario-financiero` | 281 | funciona, limitado | Sin edición ni eliminación; sin eventos automáticos |
| Aprobaciones | `/aprobaciones` | 1036 | funciona, sin alimentador | Ninguna pantalla llama a `POST /api/approvals/request` (verificado): la bandeja nunca recibe solicitudes desde la interfaz |
| Demo Aprobaciones | `/demo-aprobaciones` | 484 | maqueta | Sin menú, sin ruta para superadmin, probablemente falla sin token |

### 3.3 Caja, banco, fiscal y auditoría
| Vista | Ruta | Líneas | Estado | Lo más relevante |
|---|---|---|---|---|
| Caja y Conciliación | `/caja-conciliacion` | 1962 | funciona, con duplicados | Dos botones y dos endpoints para la conciliación automática; "Transferencias" y "Total del día" son acumulados del campus; "Generar reporte" sin acción |
| Excepciones bancarias | `/excepciones-conciliacion` | 446 | funciona | Su bandeja y su descarte están copiados en el tablero de administración |
| Fiscal y Contable | `/fiscal-contable` | 836 | más de la mitad relleno | 4 placeholders, `ReportesSAT` muerto, regenerar y cancelar CFDI sin botón y con 503 fijo |
| Centro de Comandos | `/comandos-contador` | 189 | parcial | El alias que usa el cliente devuelve ceros fijos en `deudores_criticos`, `cuotas_vencidas` y `becas_por_vencer`, y listas vacías (verificado); la pantalla las dibuja como cumplidas |
| Historial | `/historial` | 358 | funciona, con defecto | `GET /api/audit-log` está registrado dos veces (verificado); con el activo el filtro "Usuario" no funciona |

### 3.4 Catálogo, precios, becas, configuración e importación
| Vista | Ruta | Líneas | Estado | Lo más relevante |
|---|---|---|---|---|
| Catálogo de Productos | `/catalogo-productos` | 544 | funciona | Es una fuente de precios distinta a los conceptos; se unen solo por nombre |
| Asignación de Precios | `/asignacion-precios` | 366 | funciona | Su vista previa usa `grado` y el servidor `nivel_escolar`: puede diferir |
| Becas y Descuentos | `/becas` | 2139 | ~60 % funciona | ~110 líneas de datos de ejemplo sin uso; Documentos, Ahorro, Auditar y reportes PDF/Word simulados (bajan un `.txt`) |
| Configuración | `/configuracion` | 929 | ~25 % funciona | Solo Institución y Diagnóstico son reales; 4 de 6 pestañas son relleno |
| Configuración de Pagos | `/configuracion-pagos-completa` | 1947 | funciona | Diálogos de concepto y categoría mal anidados en el JSX [NO VERIFICADO en ejecución] |
| Configuración Inicial | `/configuracion-inicial` | 1094 | funciona | Sus enlaces a `/configuracion` regresan al propio asistente |
| Importación de Datos | `/importacion-datos` | 927 | ~25 % funciona | Anuncia 9 plantillas; el servidor solo importa 2 |
| Demo Setup | `/demo-setup` | 269 | funciona fuera de producción | Se sirve sin sesión; el servidor lo bloquea en producción |

### 3.5 Tableros, reportes y notificaciones
| Vista | Ruta | Líneas | Estado | Lo más relevante |
|---|---|---|---|---|
| Dashboard (administración) | `/` | 701 | funciona | Bandeja de excepciones duplicada de la pantalla de Excepciones |
| Dashboard de Admisiones | `/dashboard-admisiones` | 542 | parcial | Ciclo "2025-2026" fijo; botón "Contactar" sin acción; "activos" cuenta todos los estatus |
| Reportes | `/reportes` | 575 | maqueta | Los 3 botones de generar y exportar están `disabled` (verificado); solo hacen algo el sondeo de conceptos y 3 enlaces |
| Reportes Financieros | `/reportes-financieros` | 631 | parcial | La pestaña Conciliación lee un campo que el servidor no devuelve |
| Reportes de Admisiones | `/reportes-admisiones` | 591 | funciona | Mismo endpoint y datos que el dashboard de admisiones |
| Reporte Consejo | `/reporte-consejo` | 432 | parcial | "Cobranza por nivel" con datos inventados; `nuevos_ingresos`, `cfdi_emitidos` y `mora_anterior` constantes |
| Antigüedad de Saldos | `/reporte-antiguedad-saldos` | 339 | funciona | Trunca a 5,000 filas y muestra cualquier error como "Sin acceso" |
| Riesgo | `/reporte-riesgo` | 300 | funciona | Su consulta difiere de la regla narrativa NI-03 del Consejo |
| Notificaciones | `/notificaciones` | 450 | parcial | No envía nada: ningún código de producción arranca el worker y `workerEnabled` está fijo en `false` (verificado) |

### 3.6 Acceso y portal de padres
| Vista | Ruta | Líneas | Estado | Lo más relevante |
|---|---|---|---|---|
| Login | emergencia / sin `SSO_ONLY` | 244 | funciona según la bandera | Con `SSO_ONLY` activo solo vive como acceso de emergencia del superadmin |
| Login de tutores | `/acceso-padres` | 48 | funciona según la bandera | Con `SSO_ONLY` activo el servidor responde 403 `LOGIN_DISABLED` |
| Canje SSO | `/sso` | 175 | funciona | Repite el paso TOTP de `login.tsx` |
| Enlace mágico | `/pagar/:token` | 114 | funciona según la bandera | Sus botones apuntan a `/login`, ruta que no existe |
| Portal de Padres | tutor, `/portal-3clics` | 999 | parcial | OXXO se puede elegir y el servidor lo rechaza con 422 (verificado); la pestaña "Historial" no hace nada; el CFDI nunca se muestra; el tutor no tiene "Cerrar sesión" |
| Checkout | sin ruta | 48 | muerto | Solo lo importa `payment-modal.tsx`, que nadie importa (verificado) |
| No encontrado | `*` | 21 | funciona | |

`SSO_ONLY` está apagado por defecto en el código (`server/lib/sso-only.ts`); su valor real en producción [NO VERIFICADO].

## 4. Funciones repetidas

Cada fila es una función que existe más de una vez. Las evidencias detalladas están en el anexo B; el anexo A lista los endpoints que usa más de un archivo del cliente.

| Id | Función repetida | Dónde está | Qué hay de distinto |
|---|---|---|---|
| D-01 | Emitir cargos por concepto | Cargos: modal "Generar Cargos", tarjeta "Generar por concepto" y `GeneracionDesdeCatalogo` (`cargos-paneles`); los tres llaman a `POST /api/charges/generate` | Los dos primeros comparten estado y llamada, copiados; el tercero usa el mismo endpoint con `product_id` |
| D-02 | Cargo extraordinario | Cargos: pestaña y modal | Capacidades distintas entre ambos |
| D-03 | Aplicar un producto a los alumnos | Asignación de Precios (`/api/admin/cargos/desde-catalogo`) y Cargos (`/api/charges/generate` con `product_id`) | Dos endpoints; la vista previa del cliente usa `grado` y el servidor `nivel_escolar` |
| D-04 | Catálogo de cobros | Catálogo de Productos (tabla `products`) y Conceptos en Configuración de Pagos (tabla `concepts`) | Se unen solo por nombre (`charges.ts:438-449`); dos endpoints de alta de conceptos |
| D-05 | Importación masiva por archivo | Importación de Datos, Configuración Inicial, Becas, Familias y Estudiantes | Endpoint único con 5 plantillas, pero Estudiantes usa uno propio; la plantilla de familias viene del servidor y la de estudiantes se arma en el cliente |
| D-06 | Datos de la escuela | Configuración (`/api/institutional-info`), Configuración Inicial paso 1 (`/api/admin/configuracion/escuela`) y Perfil (`/api/profile/institutional-info`) | Dos endpoints distintos sobre la misma tabla |
| D-07 | Configuración de pagos y fiscal | Pestañas Pagos y Fiscal de Configuración (relleno), Configuración de Pagos (real), Fiscal y Contable | Las dos pestañas de relleno duplican pantallas reales |
| D-08 | Conciliación automática | Caja: dos botones; `POST /api/caja/ejecutar-conciliacion` y `POST /api/conciliacion/auto-match/:campusId` | Código copiado; ambos exigen roles por nombre `caja` y `auxiliar_caja` que no existen (verificado); las sugerencias de score 70 a 89 no se muestran en ninguna pantalla |
| D-09 | Bandeja de excepciones bancarias | Excepciones, tablero de administración, insignia del menú y alerta del tablero | El contador sale en cuatro presentaciones; `FamilyCreditCard` y `StripeReviewCard` se usan en dos vistas |
| D-10 | Cobro de efectivo | Caja, Planes de Pago ("Marcar pagada"), y Cuentas por Cobrar que remite a Pagos (que ya no cobra) | Misma función de servidor; el portal del tutor usa otro camino |
| D-11 | Recibo o comprobante | Pagos y Caja generan HTML en el cliente | El de Pagos usa RFC y folio inventados con "Validado por SAT" |
| D-12 | Conciliación mostrada | Pestaña de Pagos (cifras fijas), Caja y Excepciones | Tres lugares, dos fuentes |
| D-13 | Reportes de cartera | Cuentas por Cobrar (pestaña Reportes simulada), Antigüedad de Saldos, Reporte de cobranza, Riesgo, Consejo, Financieros, tablero, Centro de Comandos | Seis pantallas con cifras de cartera; ver sección 5 |
| D-14 | Definición de moroso | Cargos "morosos", estado MOROSO de Cuentas por Cobrar, semáforo de Riesgo | Tres reglas |
| D-15 | Tablero y reportes de admisiones | Dashboard de Admisiones y Reportes de Admisiones | Mismo endpoint (`/api/reportes/admisiones`) y datos |
| D-16 | Filtros, resumen y exportación de listas | Estudiantes y Familias | Copia casi literal, incluidos los mismos defectos |
| D-17 | Responsable de pago | `TutoresPanel` de Estudiantes y `FamilyEditor` de Familias; ambos escriben `student_guardian` | Dos formularios, un dato |
| D-18 | Alta de usuarios y permisos | Usuarios (`POST /api/users` y diálogo de permisos) y `StaffCandidatesPanel` | Los dos escriben `custom_permissions` con catálogos de permisos distintos |
| D-19 | Contraseña y 2FA propias | Usuarios (restablecer), Perfil, `InitialPasswordChange`, `RequiredTwoFactor` | Mismos endpoints de 2FA en Perfil y `RequiredTwoFactor` |
| D-20 | Saldo a favor de la familia | Familias, tablero, Excepciones, Créditos y Reembolsos, portal del tutor | `FamilyCreditCard` en dos vistas; lectura propia en el portal |
| D-21 | Auditoría | Dos manejadores de `GET /api/audit-log` (`misc.ts:1597` y `audit-log.ts:24`, verificado) | El de `misc.ts` gana y el otro queda sin efecto |
| D-22 | Comandos del contador | Centro de Comandos frente a menú lateral y tablero (mismos cuatro KPI con otra fórmula); dos manejadores del endpoint | El cliente solo consume el alias con ceros fijos |
| D-23 | Estado del PAC y pendientes fiscales | Tres tarjetas del PAC en tres pestañas; tres definiciones de "pendiente" fiscal | Dos endpoints casi idénticos para las estadísticas CFDI y SAT |
| D-24 | Recargos | Recargo fijo de 5 % al emitir (`guardian.ts`), reglas configurables en Configuración de Pagos y botón que aplica recargos | Tres mecanismos |
| D-25 | Notificaciones | Pestaña de Aprobaciones frente al módulo Notificaciones; recordatorios de Cuentas por Cobrar frente al módulo de correos | Los recordatorios no envían nada por sí mismos [NO VERIFICADO el vínculo exacto] |
| D-26 | Filtros Ciclo, Nivel y Período del encabezado | Visibles en casi todas las páginas | Solo el tablero de administración los consume; los reportes repiten sus propios filtros con catálogos de nivel distintos |
| D-27 | Sesión y acceso | `localStorage` escrito desde 4 sitios; paso TOTP en `login.tsx` y `sso-callback.tsx`; `GET /api/auth/sso/config` desde 5 puntos; tres duraciones de token para el tutor según la entrada (24 h, 4 h, configurable) | |
| D-28 | Pago del tutor | `CardElement` con `/api/guardian/pagar` y `PaymentElement` con `/api/guardian/spei-intent` | Dos caminos de tarjeta; el segundo dice "confirmando tu transferencia" aunque admite tarjeta |
| D-29 | Asistente flotante | `AssistantWidget` repite pago manual, resolución de excepciones, becas y exportaciones | Presente en todas las vistas del personal |
| D-30 | Selector de alumno | `StudentCombobox` (Cargos y Caja) frente a Familias, que pide IDs numéricos a mano | |
| D-31 | Lista de alumnos | `GET /api/admin/students` usado por Cargos, Asignación de Precios, Becas, Estudiantes y Planes de Pago | Se pide completa en cinco pantallas |

## 5. Cifras que no coinciden entre pantallas

Hay métricas con el mismo nombre y definiciones distintas (G5). No se midió cuánto difieren con datos reales: [NO VERIFICADO con datos].

| Métrica | Dónde aparece | Hallazgo |
|---|---|---|
| Tasa de cobro | Tablero, Consejo, Financieros, Centro de Comandos | Cuatro fórmulas distintas con el mismo nombre; existe `tasaCobro` en `cifras.ts` pero solo la usan tablero y consejo |
| Facturado | Tablero, Consejo, Financieros | Tres criterios de ventana y de exclusión de cargos cancelados |
| Cartera pendiente y vencida | Tablero, Consejo, Financieros, Antigüedad, Riesgo | Tablero, consejo y riesgo usan `portfolio.ts`; Financieros usa SQL bruto sin restar pagos parciales; Antigüedad tiene otro SQL propio |
| Alumnos activos | Tablero, Consejo, Dashboard de Admisiones | El de admisiones dice "activos" y cuenta todos los estatus |
| Alumnos en riesgo | Tablero (60 días), Riesgo (score), Consejo NI-03 y NI-05 | Tres reglas; NI-03 dice coincidir con Riesgo pero su consulta es distinta |
| Becas activas | Dashboard y Reportes de Admisiones, Consejo | Tres criterios |
| Inscripciones cobradas | Dashboard y Reportes de Admisiones | Aplicaciones de pago por ciclo frente a pagos del mes |
| Distribución por nivel | Tablero, Consejo, Admisiones | Tres fórmulas y el dashboard de admisiones cuenta "1° Secundaria" también como primaria |

Esta es la primera razón para reducir pantallas: mientras seis pantallas calculan cartera por separado, dos de ellas pueden mostrar números distintos para la misma pregunta.

## 6. Código muerto, maquetas e inalcanzable

**Archivos enteros sin alcance:** `pages/checkout.tsx`, `components/payment-modal.tsx`, `lib/auth.ts` (`authService`, usa además otra clave de `localStorage`), `hooks/use-migration-status.tsx` (verificado: nadie lo importa), `pages/demo-aprobaciones.tsx` (alcanzable pero simulado).

**Bloques grandes dentro de vistas vivas:**
- `familias.tsx`: unas 1,050 líneas (pestaña `individual` y rama `editingFamily`) que no se pueden mostrar.
- `becas.tsx`: ~110 líneas de datos de ejemplo.
- `caja-conciliacion.tsx`: ~290 líneas son CSS y HTML del recibo.
- `reportes.tsx`: todo salvo el sondeo de conceptos y 3 enlaces.
- `fiscal-contable.tsx`: `ReportesSAT`, mutaciones sin botón.

**Maquetas que parecen funciones:** Reportes; pestaña Reportes de Cuentas por Cobrar; KPIs y gráficas de Pagos; 4 de 6 pestañas de Configuración; 7 de 9 plantillas de Importación; Documentos, Ahorro y Auditar de Becas; "Cobranza por nivel" del Consejo; tareas del Centro de Comandos; envío de correos de Notificaciones; "Exportar lista" y "Enviar email" de Usuarios.

**Rutas de servidor sin consumidor en el cliente** (según búsqueda en `client/src`): `POST /api/admin/cargos/extraordinario`, `POST /api/approvals/request` (verificado), `POST /api/approvals/check-required`, `GET /api/approvals/logs/:id`, `GET /api/receivables`, `GET /api/planes-pago/:campusId`, `POST /api/planes-pago/cuotas/:cuotaId/pagar` (responde 410), `POST /api/admin/students` y `PATCH /api/admin/students/:id` (responden 410), `GET /api/students`, `GET /api/riesgo/semaforo/:campusId`, `GET /api/conciliacion/revision-supervisor`, `PUT /api/fiscal/config-automatica`, `/api/migration/*`, `/api/validation/report`, el manejador `GET /api/dashboard/comandos/:campusId`.

**Nota:** el endpoint `POST /api/seed-admissions-data` se retiró antes de este documento y no aparece aquí.

## 7. Desajustes entre menú, permisos y servidor

Cada punto es un hallazgo de lectura; los marcados "verificado" los comprobé directamente.

- Roles `caja` y `auxiliar_caja` en listas de roles de `conciliacion.ts:970, 1634, 1863` (verificado) y `auth.ts`: no existen en `UserRole`; en la práctica solo pasan los roles administrativos y `contador_general` recibe 403 aunque ve la pantalla.
- En las pantallas de cobranza (Cargos, Planes de Pago, Cuentas por Cobrar) los botones de escritura no se ocultan por permiso: `contador_general` y `auxiliar_contable` ven botones que devuelven 403. [Revisado en esas pantallas; el resto no se auditó con este criterio]
- Cuentas por Cobrar escribe solo con `RECEIVABLES.PROCESS` (administrador general y de campus).
- El menú de Notificaciones usa `SYSTEM.READ` y el servidor exige `RECEIVABLES.READ` y `RECEIVABLES.PROCESS`.
- `administrador_general` no tiene `SETTINGS.READ`, pero las lecturas de fechas, periodos y recargos lo exigen [NO VERIFICADO en ejecución].
- `GET /api/institutional-info`, `GET /api/assistant/issue-reports` y `POST /api/assistant/health-check` no piden permiso de módulo.
- Varios endpoints filtran solo por el `campus_id` del token y no por `tenant_id` dentro de la consulta: `/api/accounts-receivable`, `/api/payments`, `/api/planes-pago`, `/api/calendario/eventos`, `/api/admin/cargos/morosos`, `/api/admin/cargos/estadisticas`, `/api/approvals/pending`. La defensa por escuela depende de que el `campus_id` del token sea correcto. Es una revisión aparte, no se corrigió.
- Historial filtra por escuela, no por campus.
- `super_admin` y el campus: Excepciones exige `user.campus_id` y Caja usa `user.campus_id`; si el token del superadmin no trae campus, esas pantallas fallan [NO VERIFICADO].

Hallazgos de seguridad y robustez que aparecieron durante la lectura (no se corrigió nada; conviene tratarlos en una revisión propia):
- `POST /api/guardian/spei-intent` no tiene limitador propio; el de pagos solo cubre `/api/guardian/pagar`, y la validación financiera tampoco lista `spei-intent` (verificado en `server/routes.ts:96` y `financial-request-validation.ts:15`).
- Cualquier 403 que recibe un tutor lo desconecta, incluso en sesiones SSO (`client/src/lib/queryClient.ts:13-25`) [no reproducido].
- `GET /api/auth/magic/:token` consume un uso en un GET.
- `GET /api/search` solo exige sesión.
- `GET /api/import/template/:category/:templateId` solo exige sesión.
- `POST /api/admin/magic-link` y su historial verifican escuela pero no campus.
- `POST /api/profile/credential-notifications/:id/seen` actualiza por id sin comprobar al propietario.
- `credential-notifications.tsx` usa `localStorage 'token'` en vez de `'auth_token'`.
- `/demo-setup` se sirve sin sesión y trae una contraseña de demostración fija en el cliente; el servidor bloquea la acción en producción por `APP_ENV`.
- `GET /api/payments` entrega todos los pagos al asistente; el filtro "solo inscripciones" es solo de cliente.
- `admisiones` puede consultar `/api/reportes/financiero` por URL directa.
- Las credenciales institucionales se guardan con bcrypt en una columna llamada `password_encrypted`: no se pueden recuperar.
- Documentación desactualizada: `docs/PORTAL-PADRES-RUTAS.md` cita `parent-portal.tsx` y `mobile-header.tsx`, que ya no existen; el inventario QA H-D03 sobre `campus_id` en la liga ya no es cierto.

## 8. Propuesta de estructura (para decisión)

Criterio: una pantalla por tarea del usuario, con las funciones relacionadas como pestañas, y una sola fuente por cifra. Hoy hay 40 archivos de vista y 27 opciones de menú; esta propuesta las reduce a unas 10 secciones sin perder funciones reales. Nada de esto está decidido.

| Sección propuesta | Reúne | Retira o absorbe |
|---|---|---|
| Inicio | Un tablero por rol | Dashboard de administración y de admisiones se quedan como variantes del mismo tablero; Centro de Comandos se vuelve un bloque del tablero del contador |
| Personas | Estudiantes (con tutores y responsable de pago), Familias (con saldo a favor), Usuarios (personal) | Un solo componente de lista con filtros, resumen y exportación; se eliminan las ~1,050 líneas muertas de Familias |
| Cobranza | Cargos (un solo formulario de emisión con tres orígenes: concepto, catálogo, extraordinario), Cuentas por Cobrar (cartera, seguimiento, planes de pago y calendario como pestañas) | Pestaña Reportes simulada; "Desde catálogo" de Asignación de Precios; pantalla Planes de Pago y Calendario como entradas de menú separadas |
| Caja y banco | Caja (efectivo y transferencias), Conciliación (importar, automática, excepciones), Pagos (historial de solo lectura) | Excepciones como pestaña de Conciliación; un solo botón de conciliación automática; KPIs y recibo simulados de Pagos |
| Fiscal | Fiscal y Contable con Calendario Fiscal | Pestañas de relleno y `ReportesSAT` |
| Catálogo y precios | Catálogo de Productos, Conceptos (hoy en Configuración de Pagos), Asignación de Precios, Becas | Una sola fuente de precios y un solo lugar para "aplicar a alumnos" |
| Reportes | Un índice de reportes por permiso, "Resumen financiero" (Consejo, Financieros y tablero) y "Cartera" (Antigüedad, Riesgo y top deudores) | Reportes como pantalla propia; cuatro definiciones de tasa de cobro; los filtros inertes del encabezado |
| Admisiones | Dashboard y Reportes de Admisiones en una sola pantalla | |
| Configuración | Escuela (Configuración e Inicial), Pagos y recargos, Importación (una sola, con las plantillas reales), Seguridad | 4 pestañas de relleno; 3 de las 4 pantallas de importación |
| Sistema | Aprobaciones, Historial de auditoría, Notificaciones | Demo Aprobaciones, Demo Setup en producción, `/migracion` |

Orden sugerido si decides avanzar (de menor a mayor riesgo):
1. **Retirar lo muerto y lo simulado** que no tiene consumidores: `checkout`, `payment-modal`, `lib/auth.ts`, `use-migration-status`, las rutas de `/migracion`, los bloques muertos de Familias, los mock de Becas, los endpoints 410 y 501. Sin cambio de comportamiento visible, con pruebas.
2. **Unificar una sola fuente por cifra** (tasa de cobro, facturado, cartera vencida, activos, becas activas) antes de fusionar pantallas.
3. **Corregir los defectos que hoy engañan al usuario**: filtro "Usuario" de Historial, los ceros fijos del Centro de Comandos, "Iniciar cobranza", OXXO en el portal, las tarjetas "Transferencias" y "Total del día", los botones sin permiso, los menús que llevan a 403.
4. **Fusionar pantallas** de a una sección, con la sección Cobranza y la de Caja y banco primero, que concentran el dinero.
5. **Alinear permisos** menú, cliente y servidor en la misma pasada.

Decisiones que necesito de ti antes de implementar (respóndelas por número):
1. ¿Se conserva Pagos como pantalla propia (historial de solo lectura) o pasa a ser una pestaña de Caja?
2. ¿Planes de Pago y Calendario Fiscal salen del menú y se vuelven pestañas, o se quedan como están?
3. ¿Qué hacemos con Notificaciones, que no envía nada hoy: se conecta el envío o se oculta hasta que exista?
4. ¿Se conserva el Centro de Comandos del contador o se absorbe en el tablero del contador?
5. ¿Una sola importación para alumnos, familias, becas y plantillas, con las dos plantillas que el servidor soporta hoy, o se implementan las otras siete?
6. ¿OXXO en el portal de padres: se habilita o se retira de la pantalla?
7. ¿Se retira `demo-setup` y `demo-aprobaciones` de producción o solo se esconden?

## 9. Lo que no se verificó

- Nada se ejecutó: ni la aplicación, ni las pruebas, ni un navegador. Los estados son de lectura de código. Las capturas que anexarás son el siguiente paso para comprobarlo.
- Los valores de `SSO_ONLY` y `EMERGENCY_LOGIN_ENABLED` en producción.
- Qué roles reales existen en los datos (por ejemplo `caja` o `auxiliar_caja`).
- Si el token del superadmin trae `campus_id` y `tenant_id`.
- Cuánto difieren numéricamente las cifras de la sección 5.
- El JSX mal anidado de Configuración de Pagos, los 403 por rol y el cálculo del ahorro de Becas.
- Si algún proceso marca `charges.estado = 'vencido'` (de eso depende el filtro "Vencidos" de Cargos).
- Qué responde producción a una ruta de API inexistente.
- El contenido completo de `sidebar.tsx` más allá de la lista de opciones, `lib/sso-session.ts`, el adaptador de facturación y `applyMonthlySurcharges`.

## 10. Cotejo con capturas del frontend y de la sesión de superadmin

A llenar al recibir las capturas. Una fila por pantalla capturada.

| Vista | Rol de la sesión | Lo que dice este documento | Lo que muestra la captura | Coincide | Acción |
|---|---|---|---|---|---|
| | | | | | |

## Anexo A. Endpoints que usa más de un archivo del cliente

Generado buscando literales `/api/...` en `client/src/pages` y `client/src/components`. Solo detecta rutas escritas como texto: las construidas dinámicamente pueden no aparecer. De 186 rutas distintas, 35 las usa más de un archivo. Sirve como pista de funciones repetidas, no como prueba.

| Endpoint (normalizado) | Nº | Archivos cliente que lo usan |
|---|---|---|
| `/api/admin/students` | 5 | asignacion-precios, becas, cargos, estudiantes, planes-pago |
| `/api/conciliacion/excepciones` | 5 | admin-dashboard, credit-refunds-panel, excepciones-conciliacion, family-credit-card, stripe-review-card |
| `/api/admin/charges` | 4 | asignacion-precios, cargos, cargos-paneles, data-read-boundary |
| `/api/admin/cargos/resumen` | 3 | cargos, cargos-paneles, data-read-boundary |
| `/api/concepts` | 3 | cargos, configuracion-pagos-completa, reportes |
| `/api/products` | 3 | asignacion-precios, cargos-paneles, catalogo-productos |
| `/api/reportes/admisiones` | 3 | dashboard-admisiones, data-read-boundary, reportes-admisiones |
| `/api/scholarships` | 3 | becas, dashboard-admisiones, data-read-boundary |
| `/api/admin/dashboard` | 2 | centro-comandos, data-read-boundary |
| `/api/admin/families` | 2 | familias, family-editor |
| `/api/admin/families/:x` | 2 | familias, family-editor |
| `/api/admin/families/:x/status` | 2 | familias, family-editor |
| `/api/admin/magic-link/history` | 2 | data-read-boundary, estudiantes |
| `/api/approvals/my-requests` | 2 | aprobaciones, demo-aprobaciones |
| `/api/approvals/notifications` | 2 | aprobaciones, demo-aprobaciones |
| `/api/approvals/pending` | 2 | aprobaciones, demo-aprobaciones |
| `/api/auth/2fa/confirm` | 2 | profile, required-two-factor |
| `/api/auth/2fa/setup` | 2 | profile, required-two-factor |
| `/api/auth/sso/config` | 2 | back-to-dashboard-button, sso-callback |
| `/api/caja` | 2 | caja-conciliacion, data-read-boundary |
| `/api/caja/estadisticas-conciliacion` | 2 | caja-conciliacion, data-read-boundary |
| `/api/caja/movimientos-banco` | 2 | caja-conciliacion, data-read-boundary |
| `/api/charges/generate` | 2 | cargos, cargos-paneles |
| `/api/conciliacion/excepciones/:x/resolver` | 2 | admin-dashboard, excepciones-conciliacion |
| `/api/crm/prospects` | 2 | dashboard-admisiones, data-read-boundary |
| `/api/dashboard/comandos` | 2 | centro-comandos, data-read-boundary |
| `/api/families` | 2 | credit-refunds-panel, family-credit-card |
| `/api/fiscal` | 2 | data-read-boundary, fiscal-contable |
| `/api/fiscal/estadisticas-cfdi` | 2 | data-read-boundary, fiscal-contable |
| `/api/import/data/becas/asignaciones` | 2 | becas, configuracion-inicial |
| `/api/import/data/familias/tutores` | 2 | configuracion-inicial, familias |
| `/api/import/template/:x/:x` | 2 | configuracion-inicial, importacion-datos |
| `/api/payments` | 2 | dashboard-admisiones, pagos |
| `/api/planes-pago` | 2 | data-read-boundary, planes-pago |
| `/api/profile/password` | 2 | initial-password-change, profile |

## Anexo B. Detalle por vista

Salida de la lectura de cada grupo de vistas, con la plantilla de ruta, menú, permiso, estructura, funciones (con endpoint, estado y evidencia), solapes y observaciones. Las observaciones para reestructurar son propuestas de quien leyó cada archivo; la propuesta consolidada está en la sección 8.

### G1 - Datos de personas (Estudiantes, Familias, Usuarios, Perfil)

Alcance: lectura de código únicamente (cliente y servidor). No se ejecutó nada ni se consultó ninguna base de datos. Todas las rutas se confirmaron con Grep en `server/routes/*.ts`. Los ejemplos son ficticios.

Convenciones de estado: **funciona** (conectado a endpoint real), **parcial**, **placeholder** (botón o campo sin efecto), **simulado** (datos fijos o respuesta fingida), **muerto** (código inalcanzable o sin llamador).

Hechos transversales (aplican a las cuatro vistas):

- Ruteo en `client/src/App.tsx`. Para `super_admin` hay un bloque propio con layout completo (App.tsx:91-143); el resto de los roles de personal pasa por otro bloque envuelto en `OnboardingGuard` (App.tsx:150-209). Los tutores (`guardian`) nunca llegan a esas rutas: `App.tsx:87-89` devuelve `PortalPadres3Clics` antes del `Switch`.
- Antes de cualquier ruta, el personal pasa por dos compuertas globales: `InitialPasswordChange` si `requires_password_change` (App.tsx:83) y `RequiredTwoFactor` si `requires_twofa_setup` (App.tsx:84).
- Menú lateral: `client/src/components/layout/sidebar.tsx`. Cada elemento se muestra si `hasPermission(userRole, módulo, acción)` es verdadero (sidebar.tsx:333-342), salvo el rol `admisiones`, que usa una lista fija (sidebar.tsx:297-335).
- Ninguna de las tres páginas de gestión (`estudiantes.tsx`, `familias.tsx`, `usuarios-unificado.tsx`) consulta permisos en el cliente: grep de `hasPermission` solo da el import de `usuarios-unificado.tsx:16` (usado para `canEditUser`). Todos los botones de acción se muestran a cualquier rol que vea la página; la restricción real la hace el servidor con 403. Ver observaciones por vista.
- Para `super_admin` de plataforma (sin `tenant_id` ni `campus_id`, ver `server/lib/user-authorization.ts:10-12`), los endpoints de listas (`/api/admin/students`, `/api/families/:campusId`, `/api/users`) exigen campus y devuelven 400 o error de carga (admin.ts:408-412, misc.ts:1415, users.ts:238-242). Es decir, las pantallas están en el menú del superadmin (`hasPermission` devuelve true, permissions.ts:416) pero con una sesión de plataforma pura no cargan datos. Esto se deduce del código; el comportamiento con un superadmin con campus asignado es [NO VERIFICADO].

---

#### Estudiantes (`client/src/pages/estudiantes.tsx`, 1722 líneas)

- **Ruta(s)**: `/estudiantes` (App.tsx:168 para personal; App.tsx:104 para `super_admin`). Sin alias ni redirecciones. Se puede abrir con `?studentId=<id>` (deep link, lo usa `AssistantWidget.tsx:859`).
- **En menú lateral**: sí, "Estudiantes", sección "Académico" (sidebar.tsx:51-59, encabezado sidebar.tsx:473-475). Lo ven los roles con `STUDENTS.READ`: super_admin (permissions.ts:111), administrador_general (156), administrador_campus (219), contador_general (273), auxiliar_contable (303), admisiones (327), asistente (360). Admisiones lo ve además por su lista fija (sidebar.tsx:303).
- **Permiso de acceso real**: cliente, módulo `students` acción `read` (sidebar.tsx:57-58); la página no revalida. Servidor: `GET /api/admin/students` exige `STUDENTS.READ` y filtra por `campus_id` y `tenant_id` del JWT (admin.ts:405, 426-429). Cada acción interna tiene su propio permiso (ver tabla).
- **Propósito**: consultar y filtrar los alumnos del campus (los alta y edita el Dashboard, EduPay solo los consulta), ver su expediente mínimo, administrar a qué tutor se le cobra y exportar/importar listas.
- **Estructura de la pantalla** (orden de arriba abajo):
  1. Encabezado con 4 botones: "Importar masivo", "Exportar Excel", "Exportar CSV", "Plantilla" (estudiantes.tsx:1015-1050).
  2. Tarjeta de filtros: buscador (nombre/apellidos/CURP), botón "Ver/Ocultar resumen", botón "Más filtros", fila de "Filtros rápidos" (Todos, Solo activos, Nuevos ingresos, Pendientes documentos, selector de estatus), Ciclo/Período, Nivel/Grado/Grupo/Estatus/CP, y filtros avanzados plegables (Edad, Sexo, Originario, Nacionalidad, Idioma natal, Habla dialecto, Necesidades, Repetidor, "Limpiar filtros") (estudiantes.tsx:1054-1425).
  3. Tarjeta "Resumen estadístico" con exportación a CSV y a PDF (solo si hay búsqueda activa y está visible) (1428-1502).
  4. Lista de tarjetas de alumno con botón "Ver" (1540-1594). La lista permanece vacía ("Busca un estudiante") hasta que haya texto o filtro (1510-1524, 903-919).
  5. Diálogo del alumno con 2 pestañas: "Datos del alumno" y "Tutores y pago" (abre en "tutores", 1617-1649). Dentro, el subcomponente `TutoresPanel` (42-391) con dos diálogos más: "Liga de pago generada" (296-334) e "Historial de ligas" (337-388).
  6. Diálogo "Confirmar importación" (1663-1720) y `<input type=file>` oculto (1654-1660).
- **Funcionalidades**:

| Función | Dónde | Endpoint | Esc./Lect. | Estado | Evidencia |
|---|---|---|---|---|---|
| Listar alumnos del campus | Carga de la página | GET `/api/admin/students` (STUDENTS.READ; campus y tenant del JWT) | Lectura | Funciona | cliente 432-444; servidor admin.ts:402-434 |
| Abrir expediente por deep link | `?studentId=` en la URL | GET `/api/admin/students?studentId=N` (mismo guard; 403 si el alumno no es del campus) | Lectura | Funciona | cliente 446-487; servidor admin.ts:414-424 |
| Buscar y filtrar (texto, ciclo, período, nivel, grado, grupo, estatus, CP, edad, sexo, originario, nacionalidad, idioma, dialecto, necesidades, repetidor) | Tarjeta de filtros | Ninguno (filtra en memoria el arreglo recibido) | Lectura | Parcial: varios filtros dependen de campos que la API no devuelve (ver abajo) | 921-976 |
| Filtros rápidos (Todos / Activos / Nuevos ingresos / Pendientes) | Fila "Filtros rápidos" | Ninguno | Lectura | Funciona como atajos de filtro; "Nuevos ingresos" usa el ciclo actual calculado | 836-872, 1088-1127 |
| Resumen estadístico en pantalla | Tarjeta "Resumen estadístico" | Ninguno (cálculo cliente) | Lectura | Funciona sobre los datos filtrados; los rubros que dependen de columnas inexistentes salen vacíos o "Sin dato" | 544-566, 1428-1502 |
| Exportar resumen a CSV ("Excel") | Tarjeta resumen, "Exportar Excel" | Ninguno (Blob CSV cliente; el toast dice "Excel exportado") | Lectura | Funciona; etiqueta engañosa (es CSV) | 568-594, 1461 |
| Exportar resumen a PDF | Tarjeta resumen, "Exportar PDF" | Ninguno (abre ventana y `window.print()`) | Lectura | Funciona (impresión del navegador); inserta valores sin escapar en HTML | 596-621, 1464 |
| Exportar lista completa a Excel | Encabezado, "Exportar Excel" | POST `/api/reportes/estudiantes/exportar` (REPORTS.EXPORT; filtra `campus_id`; máx. 2000 filas) | Lectura | Funciona, pero ignora los filtros de pantalla: el cuerpo solo manda `formato: 'excel'` | 624-651; servidor reportes-estudiantes.ts:211-246, 139-145 |
| Exportar lista a CSV | Encabezado, "Exportar CSV" | Mismo POST anterior (el parámetro `_format` se ignora) | Lectura | Parcial: el botón dice CSV y descarga .xlsx; duplicado exacto del anterior | 624, 1035-1041 |
| Descargar plantilla de importación | Encabezado, "Plantilla" | Ninguno (CSV generado en el cliente) | Lectura | Simulado/inconsistente: encabezado de 35 columnas (padre/madre/estudiante, líneas 673-711) pero las filas de ejemplo tienen 20 valores (713-757); el servidor de importación no usa ese formato (lee Nombre Completo, CURP, Grado, Grupo, Estatus; admin.ts:819-833) | 670-778 |
| Importar alumnos masivo | "Importar masivo" y diálogo de confirmación | POST `/api/admin/students/import` (STUDENTS.IMPORT; tenant/campus del JWT; deduplica por CURP o nombre; audita; sin vista previa) | Escritura | Funciona; contradice el mensaje de la propia página de que los alumnos se dan de alta en el Dashboard; el diálogo describe 5 columnas, otro formato distinto a la plantilla | cliente 490-535, 1663-1720; servidor admin.ts:769-1010 |
| Ver datos del alumno | Diálogo, pestaña "Datos del alumno" | Ninguno (usa el objeto de la lista) | Lectura | Funciona con solo 6 campos (CURP, correo, nacimiento, sangre, turno, estatus) | 1624-1640 |
| Listar tutores de un alumno | Pestaña "Tutores y pago" | GET `/api/admin/students/:id/guardians` (FAMILIES.READ; valida alumno por tenant y campus) | Lectura | Funciona | cliente 98-106; servidor admin.ts:703-749 |
| Cambiar responsable de pago | Interruptor por tutor | PUT `/api/admin/students/:id/tutores/:gid` (FAMILIES.UPDATE; transacción; bloquea dejar sin responsable (422); advierte si hay otro al 100 %; escribe `audit_log`) | Escritura | Funciona | cliente 108-137, 243-256; servidor admin.ts:757-766, guardian-responsibility.ts:11-80 |
| Generar liga mágica de pago por tutor | Botón "Liga" por tutor | POST `/api/admin/magic-link` (detrás de `ssoOnlyGate`; lista de roles fija; verifica tutor por tenant, no por campus) | Escritura | Funciona si `SSO_ONLY` está apagado; con `SSO_ONLY=true` responde 403 `LOGIN_DISABLED` y el botón sigue visible | cliente 53-75, 265-279; servidor auth.ts:238-269, sso-only.ts:42-48 |
| Historial de ligas del tutor | Botón de reloj por tutor | GET `/api/admin/magic-link/history/:guardianId` (misma lista de roles y misma compuerta `SSO_ONLY`; filtra por tenant) | Lectura | Funciona bajo las mismas condiciones | cliente 77-88, 280-288; servidor auth.ts:427-466 |
| Copiar liga | Diálogo "Liga de pago generada" | Ninguno (portapapeles) | Lectura | Funciona | 90-95, 315-324 |

- **Campos que la API de la lista no devuelve** (verificación contra el esquema): la consulta solo selecciona columnas de la tabla `students` (admin.ts:426-428; `student-input.ts:5-8`), y esa tabla no tiene `saldo_pendiente`, `responsable`, `telefono`, `ciclo_escolar`, `codigo_postal`/`cp`, `extranjero` ni `idioma` (shared/schema.ts:134-181). Consecuencias en la pantalla: la tarjeta de alumno muestra siempre "Saldo pendiente $0" (estudiantes.tsx:1567-1569) y "Responsable:  • " vacío (1559-1561); el filtro "Código Postal" queda vacío (892-900); la lista de ciclos se completa con el valor fijo `'2024-2025'` (878). El CURP solo se pinta si el alumno tiene grupo (1557).
- **Componentes compartidos que usa**: ninguno de `components/` (el `TutoresPanel` está dentro del mismo archivo y se exporta como `export function TutoresPanel`, pero ningún otro archivo lo importa: grep `TutoresPanel` solo da estudiantes.tsx:42 y :1644). Usa utilidades compartidas `@shared/option-match`, `@shared/date-only`, `@/hooks/use-academic-filter`.
- **Solapes detectados**:
  - Importación de alumnos: este diálogo usa POST `/api/admin/students/import`; la pantalla de importación (`importacion-datos.tsx`) y el asistente inicial (`configuracion-inicial.tsx:328`) usan POST `/api/import/data/estudiantes/estudiantes`, que sí tiene vista previa (`dry_run`) y permiso `STUDENTS.IMPORT` (payments.ts:462-500). Dos importadores distintos para lo mismo.
  - Plantilla: existe una plantilla real en el servidor (`GET /api/import/template/:category/:templateId`, payments.ts:222) que `familias.tsx` sí usa; `estudiantes.tsx` fabrica la suya en el cliente.
  - Resumen estadístico + exportación a CSV/PDF + filtros rápidos + filtros Ciclo/Período/Nivel/Grado/Grupo/Estatus/CP: copia casi literal en `familias.tsx` (ver esa sección: 731-811, 1000-1165).
  - Cambio de responsable de pago: lo hace `TutoresPanel` (PUT `/api/admin/students/:id/tutores/:gid`); `FamilyEditor` (familias) envía `es_responsable_pago` y `porcentaje_responsabilidad` dentro del PATCH de familia (family-editor.tsx:64-71) pero sin controles para cambiarlos al editar. Misma escritura sobre `student_guardian`, dos vías.
  - Ligas mágicas: solo viven aquí; no hay otra vista que las genere. Contradice la decisión registrada de no usar enlaces mágicos con `SSO_ONLY` (el servidor los bloquea con esa bandera; el cliente no oculta el botón).
  - Lista de alumnos del campus (`GET /api/admin/students`): la consumen también `cargos.tsx:92`, `asignacion-precios.tsx:69`, `becas.tsx:276` y `planes-pago.tsx:76` (otros grupos).
- **Observaciones para reestructurar** (propuesta):
  - Quitar o corregir las columnas "Responsable", teléfono y "Saldo pendiente" de la tarjeta, o hacer que el endpoint las devuelva (saldo calculado por familia como en `/api/families`); hoy son datos que nunca llegan.
  - Un solo "Exportar" que respete los filtros activos, y retirar el botón "Exportar CSV" duplicado (o implementarlo de verdad).
  - Unificar la importación en un solo lugar (Importación de datos) con vista previa; retirar el diálogo propio y la plantilla local, o al menos alinear plantilla, diálogo y servidor.
  - Mover las ligas mágicas (generar e historial) fuera del expediente del alumno, o retirarlas si `SSO_ONLY` va a quedar encendido. La gestión de tutores y de responsable de pago podría vivir en la vista de Familias (la familia ya agrupa alumnos y tutores) y dejar aquí solo lectura.
  - Extraer el patrón filtro + resumen + exportación a un componente compartido con Familias.
  - Código muerto a eliminar: estados `gruposPersonalizados`, `editandoGrupos`, `nuevoGrupo`, `editandoGrupoIndex`, `nombreGrupoEditando` (418-422), `activeTab` (425), `importProgress` (427); imports sin uso `Textarea`, `Edit`, `Trash2`, `UserX`, `Phone`, `Mail`, `MapPin` (15, 18). El filtro "Sexo" no tiene opción "Todos" (1280-1287); el estatus tiene dos selectores sobre el mismo estado con listas distintas (1129-1142 y 1230-1242).
  - Falta control por permiso en el cliente: el botón "Importar masivo" se muestra a roles sin `STUDENTS.IMPORT` (contador, auxiliar, asistente) y el interruptor de responsable de pago a roles sin `FAMILIES.UPDATE`; solo reciben 403 al intentar.

---

#### Gestión de Familias (`client/src/pages/familias.tsx`, 2921 líneas)

- **Ruta(s)**: `/familias` (App.tsx:169 personal; App.tsx:105 `super_admin`). Sin alias. No tiene deep link.
- **En menú lateral**: sí, "Familias", sección "Académico" (sidebar.tsx:60-68). Roles con `FAMILIES.READ`: super_admin (permissions.ts:115), administrador_general (161), administrador_campus (223), contador_general (274), auxiliar_contable (304), asistente (362). **Admisiones**: el menú se lo muestra por su lista fija (sidebar.tsx:304), pero su rol no tiene `FAMILIES.READ` (permissions.ts:330-332 solo tiene CREATE, UPDATE e IMPORT), así que al entrar el servidor responde 403 (misc.ts:1412-1414) y la página muestra "Error al cargar familias" (familias.tsx:833-842).
- **Permiso de acceso real**: cliente, módulo `families` acción `read`. Servidor: `GET /api/families/:campusId` exige `FAMILIES.READ`, rechaza tokens de tutor, exige que `campusId` sea el del usuario y que el campus pertenezca al tenant (misc.ts:1408-1423). Crear: `FAMILIES.CREATE`; editar, archivar y resolver celular: `FAMILIES.UPDATE` más rol administrativo (ver tabla).
- **Propósito**: administrar las familias del campus (agrupación de alumnos y tutores, responsable de pago, domicilio y contacto de emergencia del tutor), con saldos y archivado.
- **Estructura de la pantalla**:
  1. Encabezado "Gestión de Familias" con botón "Agregar Familia" y un rótulo fijo "Sistema Activo" (855-880).
  2. Cinco tarjetas KPI: Total familias, Familias activas, Saldo total pendiente, Promedio hijos, Con hermanos (clic filtra) (883-964).
  3. Tarjeta de filtros: buscador, "Ver resumen", "Más filtros", filtros rápidos (Todas, Solo activos, Nuevos ingresos, Pendientes documentos, Con hermanos, selector de estatus), Ciclo/Período, Nivel/Grado/Grupo/Estatus/CP y avanzados (Estado civil del tutor, Hermanos, "Limpiar") (967-1236).
  4. Tarjeta "Resumen estadístico" con exportación CSV y PDF (1239-1320).
  5. Lista "Familias" (tarjetas con tutores, domicilio, RFC, alumnos vinculados, saldo y saldo a favor) con 5 botones por familia: Ver, Editar, Vincular estudiantes, Archivar o Reactivar (1323-1487).
  6. Fuera de cualquier tarjeta, al final: botones "Importar familias CSV" y "Ver archivadas/Ver activas" (1495-1498).
  7. Diálogos: `FamilyEditor` (alta/edición), `FamilyArchiveDialog`, diálogo de importación (1499-2706), "Vincular Estudiantes" (2709-2748), "Información Familiar" (2751-2918).
- **Funcionalidades**:

| Función | Dónde | Endpoint | Esc./Lect. | Estado | Evidencia |
|---|---|---|---|---|---|
| Listar familias con saldos, alumnos y tutores | Carga de la página | GET `/api/families/:campusId?status=all` (FAMILIES.READ; tenant, campus y `status` válido) | Lectura | Funciona (N+1: por cada familia hace consultas de balance, alumnos y tutores) | cliente 156-181; servidor misc.ts:1400-1477 |
| KPIs (total, activas, saldo, promedio, hermanos) | Tarjetas superiores | Ninguno (cálculo cliente sobre la lista completa) | Lectura | Funciona; el saldo viene de `getFamilyBalance` real | 814-820, 883-964 |
| Buscar y filtrar | Tarjeta de filtros | Ninguno | Lectura | Parcial (ver observaciones: RFC, estados, ciclo, estado civil) | 661-728 |
| Resumen estadístico y exportación CSV/PDF | Tarjeta resumen | Ninguno (CSV Blob, PDF por `window.print()`) | Lectura | Funciona sobre datos filtrados; rubro "Estado civil" casi siempre "No especificado" (la API de tutores no devuelve estado civil) | 731-811, 1239-1320 |
| Agregar familia | "Agregar Familia" | POST `/api/admin/families` vía `FamilyEditor` (FAMILIES.CREATE; exige `student_ids`; `manageFamily` valida tenant/campus; número de familia lo asigna el servidor) | Escritura | Funciona; los alumnos se vinculan tecleando IDs numéricos | family-editor.tsx:59-79; servidor admin.ts:2063-2096 |
| Editar familia y tutores | Lápiz por familia, o "Editar Información" en el diálogo de vista | PATCH `/api/admin/families/:id` (FAMILIES.UPDATE y rol super_admin/administrador_general/administrador_campus) | Escritura | Funciona; los datos personales de tutores vinculados al Dashboard van bloqueados | cliente 434-509, 1450-1452; family-editor.tsx:73; servidor admin.ts:2104-2124 |
| Resolver conflicto de celular con el Dashboard | Aviso ámbar dentro del editor | POST `/api/admin/families/guardians/:gid/celular-dashboard` (mismos permisos y rol; filtra tenant y campus) | Escritura | Funciona | family-editor.tsx:49-55, 98-104; servidor admin.ts:2131-2156 |
| Archivar familia (con motivo y doble confirmación) | Botón rojo por familia | PATCH `/api/admin/families/:id/status` `{status:'archivada', motivo, confirmacion}` (FAMILIES.UPDATE + rol admin; revoca accesos de tutores sin otra familia activa; bloquea si hay saldo) | Escritura | Funciona | family-editor.tsx:131-167; servidor admin.ts:2163-2188 |
| Reactivar familia | Botón verde en familias archivadas | Mismo PATCH con `{status:'activo'}` | Escritura | Funciona | cliente 580-605, 1459-1468 |
| Ver archivadas / Ver activas | Botón suelto al pie | Ninguno (cambia el filtro de estatus) | Lectura | Funciona, pero mal ubicado (fuera de las tarjetas) | 1496-1498 |
| Ver información de la familia | Ojo por familia | Ninguno (objeto en memoria) | Lectura | Parcial: muestra secciones con campos que la API no trae (ocupación, empresa, razón social, RFC, uso CFDI, método y forma de pago, dirección fiscal, usuario/contraseña, IDs de referencia) | 512-515, 2751-2918 |
| Vincular estudiantes a la familia | Botón de enlace por familia | Ninguno | Lectura | **Simulado**: lista fija de 6 alumnos ficticios (184-191) y botones "Vincular" sin `onClick` (2731-2734) | 1453-1458, 2709-2748 |
| Descargar plantilla de importación de familias | Diálogo de importación | GET `/api/import/template/familias/tutores` (solo `authenticateToken`, sin permiso de módulo) | Lectura | Funciona | cliente 332-351; servidor payments.ts:222, 374-392 |
| Importar familias CSV: vista previa | Diálogo, "Vista previa" | POST `/api/import/data/familias/tutores?dry_run=true` (FAMILIES.CREATE; transacción con rollback final) | Lectura (no escribe) | Funciona | cliente 368-391; servidor payments.ts:462-520, 1032-1075 |
| Importar familias CSV: confirmar | Diálogo, "Confirmar importación" | POST `/api/import/data/familias/tutores` | Escritura | Funciona; después recarga la lista del servidor | cliente 399-432 |
| Formulario individual de familia con pestañas (Datos Generales, Contacto y Dirección, Facturación, Información Adicional, Credenciales del Portal) | Diálogo de importación | `saveIndividualFamily` llamaría POST/PATCH `/api/admin/families` | Escritura | **Muerto** (ver abajo) | 1515-2043, 2190-2704, 522-578 |

- **Código muerto / inalcanzable detectado** (confirmado leyendo el JSX):
  - El diálogo de importación monta `<Tabs value="excel">` con una sola pestaña (1510-1513). La pestaña de contenido `individual` (1515-2043, unas 530 líneas) no puede mostrarse porque el valor controlado es fijo en `excel`. El propio comentario lo admite: "Sus pestañas individuales ya no se montan" (1493-1494).
  - La rama `editingFamily ? (formulario completo)` del mismo diálogo (2190-2704, unas 515 líneas) requiere `showImportDialog` verdadero y `editingFamily` no nulo a la vez; el único botón que abre el diálogo hace `setEditingFamily(null)` primero (1495), y la edición real usa `FamilyEditor`.
  - En consecuencia son código muerto, además de `saveIndividualFamily` (522-578), `formData` y `resetForm` (50-100, 263-322), `datosFiscales` y sus funciones (102-115, 218-255), `TutorContactFields` (200-216), `combineNames`, `normalizeMexicanPhone`, `handleInputChange` y buena parte de `loadFamilyForEdit` (434-485, solo sirve para llenar `formData`). Aproximadamente 1,100 de las 2,921 líneas (cerca del 38 %).
  - El botón "Cancelar" del diálogo de importación vivo llama `setShowAddModal(false)` y no `setShowImportDialog(false)` (2158), por lo que no cierra el diálogo.
- **Hallazgos de datos/estados** (funcionan mal aunque se vean conectados):
  - "RFC": el placeholder del buscador dice "email o RFC" (976) y el filtro compara `familia.rfc` (669), pero `normalizeFamilia` fija `rfc: ""` (139) y `razon_social: f.nombre` (138). El RFC de los tutores (`g.rfc`, misc.ts:1454) llega en `tutores` pero no se mapea. Buscar por RFC nunca encuentra nada; la tarjeta muestra "RFC:  • <nombre de familia>".
  - Estatus: el servidor solo conoce `activo` y `archivada` (admin.ts:2166; misc.ts:1427). Los selectores de estatus de la página ofrecen además baja, suspendido, egresado, becado, pendiente e inactivo (1055-1062, 1144-1149) y el atajo "Pendientes documentos" filtra por `pendiente` (641, 1032-1039): siempre vacío. "Archivada" solo se alcanza con el botón al pie (1496).
  - "Nuevos ingresos" (1022-1030) llama al atajo `todos`, equivalente a "Todas las familias" (no filtra nada).
  - Filtro por ciclo escolar: compara `s.ciclo_escolar` de cada alumno vinculado (691) pero la consulta de alumnos de `/api/families` solo devuelve `id, nombre_completo, nivel_escolar, grado, grupo` (misc.ts:1444-1449); el filtro de ciclo no puede coincidir. El "Período" usa `created_at` de la familia (697).
  - Filtro "Estado civil": busca `estado_civil` que la API no entrega (708); no puede coincidir.
  - Datos del tutor "padre" y "madre": la pantalla asume dos tutores (padre y otro) (124-125); la API entrega la lista completa en `tutores`, el resto de tutores no se muestra en la tarjeta ni en el resumen.
- **Componentes compartidos que usa**: `FamilyEditor` y `FamilyArchiveDialog` (`components/family-editor.tsx`); `generateCiclosList` de `use-academic-filter`; `@shared/option-match`. No usa `FamilyCreditCard` aunque muestra "A tu favor" por familia (1442-1444); ese componente solo lo usan `admin-dashboard.tsx:589` y `excepciones-conciliacion.tsx:248`.
- **Solapes detectados**:
  - Plantilla, vista previa e importación de familias: los mismos endpoints (`/api/import/template/familias/tutores`, `/api/import/data/familias/tutores`) los usan `importacion-datos.tsx:382` y `configuracion-inicial.tsx:342` (otros grupos). Tres pantallas para importar familias.
  - Resumen estadístico, exportación CSV/PDF y bloque de filtros: casi idéntico a Estudiantes (estudiantes.tsx:544-621, 836-976, 1054-1425).
  - Datos del tutor: `FamilyEditor` edita datos de tutor (`guardians`), y `TutoresPanel` (Estudiantes) los muestra en solo lectura; la relación responsable-de-pago se escribe desde ambos lados (ver Estudiantes).
  - Lista de alumnos de la familia: duplica información de Estudiantes (nombre, grado, grupo) sin enlace a su expediente; no hay navegación a `/estudiantes?studentId=`.
  - Saldo a favor por familia: el dato se calcula aquí (`saldo_a_favor_centavos`), pero asignarlo/aplicarlo se hace en Excepciones de conciliación con `FamilyCreditCard`.
  - `GET /api/admin/guardians/:campusId` (admin.ts:452-464) lista tutores por campus y ninguna de las cuatro vistas lo llama: [NO VERIFICADO] si lo usa otra pantalla.
- **Observaciones para reestructurar** (propuesta):
  - Eliminar de golpe las ~1,100 líneas muertas (formularios individuales, `formData`, `datosFiscales`, etc.) y dejar la página en: lista, filtros, resumen y diálogos reales. Reduce el archivo a poco más de la mitad.
  - Hacer funcional o retirar el diálogo "Vincular Estudiantes" (hoy es datos fijos con botones sin acción). Si se conserva, reusar `StudentCombobox` (ya usado en `cargos.tsx` y `caja-conciliacion.tsx`) en vez de pedir IDs numéricos a mano en `FamilyEditor` (family-editor.tsx:91-94).
  - Corregir filtros que nunca coinciden (RFC, estatus inexistentes, ciclo, estado civil) o quitarlos; mapear `rfc` de los tutores si se quiere mantener la búsqueda.
  - Mover "Importar familias CSV" y "Ver archivadas" a la barra de herramientas; mover la importación a una sola pantalla de Importación.
  - Aprovechar que la familia ya agrupa alumnos y tutores para alojar aquí la edición de responsable de pago (hoy en Estudiantes) y un enlace al expediente de cada alumno.
  - Ocultar o desactivar en el cliente los botones Editar/Archivar/Reactivar para roles sin `FAMILIES.UPDATE` o sin rol administrativo (contador_general, auxiliar_contable y asistente ven todos los botones; PATCH exige además `administrador_*`, admin.ts:2106-2112).
  - Ajustar el menú de Admisiones: ve "Familias" pero el servidor le niega la lectura (decidir si se le agrega `FAMILIES.READ` o se quita del menú).

---

#### Gestión de Usuarios (`client/src/pages/usuarios-unificado.tsx`, 1074 líneas)

- **Ruta(s)**: `/usuarios` (App.tsx:170 personal; App.tsx:103 `super_admin`). Sin alias.
- **En menú lateral**: sí, "Gestión de Usuarios", sección "Administrativo" (sidebar.tsx:70-78; encabezado sidebar.tsx:571-573). Roles con `USERS.READ`: super_admin (permissions.ts:129), administrador_general (175), administrador_campus (240). Admisiones no la ve (su lista fija no la incluye, sidebar.tsx:301-308).
- **Permiso de acceso real**: cliente, módulo `users` acción `read` (sidebar.tsx:76-77). Servidor: `GET /api/users` exige `USERS.READ` y filtra por `campus_id` del JWT (users.ts:234-244). Alta: `USERS.CREATE` + `canEditUser` por rol (users.ts:256, 269-279); edición y reset: `USERS.UPDATE` + jerarquía (user-authorization.ts:55-61); borrado: `USERS.DELETE` + jerarquía (users.ts:467-477). El panel de personal del Dashboard solo existe para `super_admin` (usuarios-unificado.tsx:442; `requireSuperAdmin`, staff-candidates.ts:24).
- **Propósito**: alta, edición, desactivación, borrado y regeneración de credenciales del personal del campus; asignación de permisos personalizados; reinicio de 2FA y (solo superadmin) asignación de acceso al personal propuesto por el Dashboard.
- **Estructura de la pantalla**:
  1. Encabezado y botón "Nuevo Usuario" (430-439).
  2. Si es super_admin: tarjeta "Personal del Dashboard" (`StaffCandidatesPanel`, 441-442).
  3. Tarjeta "Filtros y búsqueda": buscador, filtro por rol, botón "Exportar Lista" (445-491).
  4. Lista "Usuarios del Sistema" con botones por fila: Restablecer 2FA, Regenerar credenciales, Permisos, Editar, Eliminar, o rótulo "Solo lectura" (494-593).
  5. Diálogos: Crear (596-703), Editar (706-790), Gestión de permisos con pestañas "Permisos por defecto" y "Permisos personalizados" (793-883), Confirmar eliminación (886-924) y Credenciales generadas (927-1072).
- **Funcionalidades**:

| Función | Dónde | Endpoint | Esc./Lect. | Estado | Evidencia |
|---|---|---|---|---|---|
| Listar usuarios del campus | Carga | GET `/api/users` (USERS.READ; campus del JWT) | Lectura | Funciona; el campus que se muestra es el texto fijo "Campus Principal" | cliente 50-70 (campus fijo en 59); servidor users.ts:230-249 |
| Buscar por nombre/correo y filtrar por rol | Tarjeta de filtros | Ninguno | Lectura | Funciona; además oculta del lado cliente a usuarios que el actor no puede ver por jerarquía | 113-124 |
| Exportar lista | "Exportar Lista" | Ninguno | - | **Placeholder**: el botón no tiene `onClick` | 483-488 |
| Crear usuario | "Nuevo Usuario" y diálogo | POST `/api/users` (USERS.CREATE; jerarquía; correo único (409); contraseña de al menos 12 caracteres; `campus_id` y `tenant_id` del actor) | Escritura | Funciona con defectos (ver abajo) | cliente 145-168, 277-302, 596-703; servidor users.ts:252-327 |
| Editar usuario (nombre, correo, teléfono, rol, activo) | Lápiz por fila | PUT `/api/users/:id` (permiso módulo + jerarquía + alcance de sesión; `userUpdateData` solo admite name, email, telefono, foto_url, role, is_active, custom_permissions) | Escritura | Funciona; el campo "Campus" del formulario se ignora | cliente 170-194, 305-318, 759-766; servidor users.ts:330-381, user-authorization.ts:70-80 |
| Eliminar usuario | Papelera y diálogo de confirmación | DELETE `/api/admin/users/:id` (USERS.DELETE + jerarquía; audita) | Escritura | Funciona | cliente 899-919; servidor users.ts:456-505 |
| Regenerar credenciales (reset de contraseña) | Llave por fila | POST `/api/admin/users/:id/reset-password` (USERS.UPDATE + jerarquía; contraseña de 16 caracteres con CSPRNG en el servidor; devuelve texto plano una sola vez; audita sin la contraseña) | Escritura | Funciona | cliente 251-274; servidor users.ts:515-592 |
| Mostrar y copiar credenciales | Diálogo "Credenciales generadas" | Ninguno (portapapeles) | Lectura | Funciona | 927-1072 |
| "Enviar email" con las credenciales | Diálogo de credenciales | Ninguno | **Simulado**: solo lanza un toast "Credenciales enviadas por email" sin enviar nada | 1046-1061 |
| Ver permisos por defecto del rol | Escudo, pestaña "Permisos por defecto" | Ninguno (catálogo `shared/user-roles.ts`) | Lectura | Funciona con un catálogo distinto al del servidor (ver observaciones) | 356-363, 802-821 |
| Guardar permisos personalizados | Escudo, pestaña "Permisos personalizados" | PUT `/api/users/:id` `{custom_permissions}` (techo: solo se otorgan permisos que el actor ya tiene, Q-04) | Escritura | Funciona | cliente 224-246, 374-408, 823-880; servidor user-authorization.ts:28-39 |
| Restablecer 2FA de otro usuario | Botón "Restablecer 2FA" (solo administrador_general, no a sí mismo) | POST `/api/admin/users/:id/2fa/reset-preview` y `/2fa/reset` (doble confirmación con token de 5 min; solo `administrador_general` sobre rol inferior; revalida con `FOR UPDATE`) | Escritura | Funciona | components/two-factor-reset-button.tsx:12-31; servidor two-factor.ts:67-110 |
| Listar personal propuesto por el Dashboard (solo super_admin) | `StaffCandidatesPanel` | GET `/api/super-admin/staff-candidates` (`requireSuperAdmin`) | Lectura | Funciona | staff-candidates-panel.tsx:47-48; servidor staff-candidates.ts:24-38 |
| Asignar acceso, rol, campus y permisos extra | Panel, "Asignar acceso" | POST `/api/super-admin/staff-candidates/:id/assign` | Escritura | Funciona; el acceso es solo por el Dashboard | staff-candidates-panel.tsx:52-66; servidor staff-candidates.ts:40-59 |
| Quitar acceso | Panel, "Quitar acceso" | POST `/api/super-admin/staff-candidates/:id/revoke` (desactiva y cierra sesiones) | Escritura | Funciona | staff-candidates-panel.tsx:68-72; servidor staff-candidates.ts:61-76 |

- **Defectos y código muerto detectados**:
  - Flujo de alta: `handleCreateUser` abre el diálogo "Credenciales generadas" **antes** de que responda el POST (usuarios-unificado.tsx:289-301). Si el servidor rechaza (correo repetido 409, contraseña inválida 400, jerarquía 403), el usuario ve credenciales de una cuenta que no se creó. La contraseña se genera con `Math.random` en el cliente (127-134) y se envía en el campo `password_hash` en claro (285); el servidor la valida y la hashea.
  - La ayuda del campo de contraseña personalizada dice "mínimo 8 caracteres" (676, 679) pero el servidor exige 12 (password-policy.ts:7-14; users.ts:285).
  - "Usuario generado" (`generateUsername`, 137-142, 685) no se guarda en ningún lado: `userData` no lo incluye (280-287) y el modelo no lo usa. Solo es informativo.
  - Con la decisión de acceso solo por Dashboard (SSO_ONLY), crear usuarios con contraseña local ("Nuevo Usuario", "Regenerar credenciales") contradice el flujo de `StaffCandidatesPanel`; con `SSO_ONLY=true` esas contraseñas no sirven para entrar (sso-only.ts:3-8), salvo el acceso de emergencia del superadmin. El valor de `SSO_ONLY` en producción es [NO VERIFICADO] desde el código.
  - Código muerto: `deleteUserMutation` (196-218) y `handleDeleteUser` (321-324) nunca se invocan; la eliminación real usa una llamada en línea a `/api/admin/users/:id` (899-919). Por eso existen dos rutas DELETE en el servidor (`/api/users/:id`, users.ts:384-453, y `/api/admin/users/:id`, users.ts:456-505) y la primera no la usa esta vista. Imports sin uso (solo aparecen en la línea de import): `getEditableRoles`, `ROLE_HIERARCHY` (17), `hasPermission` (16), `DialogTrigger`, `Eye`, `User`, `Settings`, `UserCheck`, `UserX`; `loadingUsers` se declara y no se usa para mostrar carga (50).
  - El texto de pie de las credenciales incluye una URL fija (`https://edupay.institutojfr.edu.mx/login`, 1028-1033) y la copia al portapapeles las contraseñas; el dominio y la ruta están escritos a mano.
  - La lista de roles del filtro y del selector omite `super_admin` y usa `USER_ROLES` de `shared/user-roles.ts` (6 roles) (474-479; user-roles.ts:2-9). Los roles `caja` y `auxiliar_caja` que acepta el servidor para ligas mágicas (auth.ts:246-247) no existen en `ROLE_PERMISSIONS` (permissions.ts, 7 roles).
- **Componentes compartidos que usa**: `TwoFactorResetButton`, `StaffCandidatesPanel`. `@shared/user-roles` (catálogo "sistema A") y `@shared/permissions` (catálogo real del servidor).
- **Solapes detectados**:
  - Asignación de rol y permisos adicionales: `StaffCandidatesPanel` (superadmin, POST assign con `custom_permissions` tomados del catálogo `PERMISSIONS` de `user-roles.ts`, staff-candidates-panel.tsx:100-105) y el diálogo de permisos de esta vista (catálogo propio `BACKEND_PERMISSION_LIST`, 374-408) escriben el mismo campo `custom_permissions` con dos catálogos distintos.
  - Alta de usuario: `POST /api/users` (aquí) y `assign` del panel crean ambos un usuario de EduPay; dos caminos con reglas distintas (contraseña local frente a acceso solo por Dashboard).
  - Cambio de contraseña: `reset-password` (aquí, de otro usuario), `PUT /api/profile/password` (Perfil y la compuerta `InitialPasswordChange`, propio).
  - Reinicio de 2FA: aquí (de otro usuario). Activación de 2FA propia: Perfil y `RequiredTwoFactor` (ver Perfil).
  - Edición de nombre, correo y teléfono de un usuario: PUT `/api/users/:id` aquí; PUT `/api/profile` en Perfil (mismos campos, para uno mismo).
  - Los usuarios que se crean aquí no pueden entrar a EduPay hasta que el superadmin los vincule con el Dashboard si `SSO_ONLY=true`: [NO VERIFICADO] si hay un vínculo automático.
- **Observaciones para reestructurar** (propuesta):
  - Una sola vista de "Personal y accesos" que junte la lista de usuarios, el panel del Dashboard y los permisos, con un catálogo único de permisos (el del servidor).
  - Corregir el orden del alta: mostrar credenciales en el `onSuccess`, nunca antes; pedir que el servidor genere la contraseña (como ya hace `reset-password`) y retirar la generada en el cliente.
  - Quitar "Exportar Lista" y "Enviar email" (placeholder y simulado) o implementarlos.
  - Retirar el campo "Campus" de los formularios (el servidor lo ignora) o mostrarlo como solo lectura con el nombre real del campus (hoy es el texto fijo "Campus Principal").
  - Eliminar el código muerto de borrado y consolidar las dos rutas DELETE del servidor.
  - Decidir el destino de "Nuevo Usuario" y "Regenerar credenciales" si el acceso va a ser solo por Dashboard.

---

#### Mi Perfil (`client/src/pages/profile.tsx`, 1408 líneas)

- **Ruta(s)**: `/profile` (App.tsx:192 personal; App.tsx:120 `super_admin`) y alias `/perfil` solo en el bloque de `super_admin` (App.tsx:119). Para personal que no es superadmin, `/perfil` cae en `NotFound` (App.tsx:203). Está exenta del `OnboardingGuard` (OnboardingGuard.tsx:31-32). Se llega por el botón del avatar en el encabezado (`header.tsx:117`).
- **En menú lateral**: no. No hay elemento "Perfil" en `sidebar.tsx`; solo se abre desde el avatar del encabezado.
- **Permiso de acceso real**: cliente, ninguno (solo sesión de personal). Servidor: todos los endpoints usan `authenticateToken` y operan sobre el propio usuario (`req.user.id`); crear/editar/borrar información institucional exige `SETTINGS.CONFIGURE` (guardian.ts:1101-1105, 1190-1194). Las credenciales institucionales filtran por `user_id` y `campus_id` (guardian.ts:941-958).
- **Propósito**: el usuario de personal edita sus datos, cambia su contraseña, ve su estado de 2FA y, si es administrador, guarda credenciales institucionales con vencimiento y el RFC/CCT por sección educativa.
- **Estructura de la pantalla**: encabezado con avatar y cámara (582-617); pestañas (619-639): "Información Personal" (siempre), "Cambiar Contraseña" (no tutor), "Seguridad" (7 roles de personal), "Información Institucional" y "Notificaciones" (solo super_admin, administrador_general y administrador_campus). La pestaña "Información Institucional" contiene dos tarjetas (credenciales; RFC y CCT por sección) y dos diálogos (981-1385).
- **Funcionalidades**:

| Función | Dónde | Endpoint | Esc./Lect. | Estado | Evidencia |
|---|---|---|---|---|---|
| Cargar perfil | Carga | GET `/api/profile` (usuario de la sesión; sin contraseña ni secreto 2FA; incluye `has_twofa`) | Lectura | Funciona | cliente 90-96; servidor users.ts:32-47 |
| Editar nombre, correo y teléfono | "Información Personal" | PUT `/api/profile` (valida alcance de sesión y correo único) | Escritura | Funciona | cliente 171-198; servidor users.ts:50-92 |
| Cambiar foto | Botón de cámara | PUT `/api/profile/photo` (multipart; se guarda como data URL base64 en `users.foto_url`) | Escritura | Funciona; la imagen viaja guardada en la base como texto (client límite 5 MB, 536-544) | cliente 225-260, 522-556; servidor system.ts:134-168 |
| Cambiar contraseña propia | "Cambiar Contraseña" | PUT `/api/profile/password` | Escritura | Parcial: el formulario valida mínimo 6 caracteres (31) y el servidor exige 12 (users.ts:120-122); el usuario solo ve el error del servidor | cliente 201-222, 737-877; servidor users.ts:95-138 |
| Ver estado de 2FA | Pestaña "Seguridad" | Dato `has_twofa` de GET `/api/profile` | Lectura | Funciona | 894-910 |
| Activar 2FA (QR y código) | Pestaña "Seguridad" | POST `/api/auth/2fa/setup` y POST `/api/auth/2fa/confirm` | Escritura | Parcial: `confirm2faMutation.onSuccess` descarta la respuesta (294-301), que trae los 10 códigos de respaldo y un token nuevo (two-factor.ts:57-58). Quien active 2FA aquí nunca ve sus códigos de respaldo | cliente 263-303, 913-973; servidor two-factor.ts:40-62 |
| Desactivar 2FA | - | DELETE `/api/auth/2fa` siempre responde 403 (obligatoria) | - | No hay botón; el paso `"disabling"` (profile.tsx:74-78) no se usa. Código muerto menor | servidor two-factor.ts:64-66 |
| Listar credenciales institucionales | Pestaña institucional (admins) | GET `/api/profile/institutional-credentials` (por usuario y campus) | Lectura | Funciona | cliente 99-102, 1004-1072; servidor guardian.ts:941-965 |
| Crear/editar/eliminar credencial institucional | Diálogo de credencial | POST/PUT/DELETE `/api/profile/institutional-credentials[/:id]` (sin permiso de módulo; solo sesión) | Escritura | Parcial: la contraseña se guarda con bcrypt (guardian.ts:975-977), es decir, no es recuperable; en la práctica la función solo sirve para registrar usuario y fecha de vencimiento | cliente 307-360, 1153-1283; servidor guardian.ts:968-1082 |
| Listar RFC/CCT por sección | Tarjeta "RFC y CCT por Sección Educativa" | GET `/api/profile/institutional-info` (filtra campus; sin permiso de lectura) | Lectura | Funciona | cliente 105-108; servidor guardian.ts:1085-1098 |
| Crear/editar/eliminar RFC/CCT por sección | Diálogo de información | POST/PUT/DELETE `/api/profile/institutional-info[/:id]` (SETTINGS.CONFIGURE) | Escritura | Funciona | cliente 363-416, 1286-1384; servidor guardian.ts:1101-1210 |
| Ver notificaciones de vencimiento y contador | Pestaña "Notificaciones" y distintivo en la pestaña | GET `/api/profile/credential-notifications` y GET `/api/profile/notification-stats` (cada 30 s) | Lectura | Funciona | credential-notifications.tsx:62-72, 191-199; servidor guardian.ts:1227-1252 |
| Descartar una notificación | "X" en la tarjeta | POST `/api/profile/credential-notifications/:id/seen` | Escritura | Parcial/defecto: el cliente manda `Authorization: Bearer ${localStorage.getItem('token')}` (credential-notifications.tsx:78) pero el token se guarda como `auth_token` (use-auth.tsx:50, 127), por lo que la petición va sin sesión válida; la tarjeta desaparece solo por el estado local (`dismissed`). El servidor además actualiza por `credentialId` sin comprobar que sea del usuario (notification-system.ts:70-80) | credential-notifications.tsx:74-91; servidor guardian.ts:1255-1265 |
| Rama de tutor (perfil, contraseña de tutor) | Variables `isGuardian`, `profileEndpoint`, `passwordEndpoint` | GET/PUT `/api/guardian/profile`; PUT `/api/guardian/profile/password` (esta última responde 410) | - | **Muerto**: un tutor nunca llega a esta ruta (App.tsx:87-89). La rama sobrevive en 80-82, 155-157, 173-177, 560-562 | users.ts:141-227 |

- **Componentes compartidos que usa**: `CredentialNotifications` y `CredentialNotificationsBadge` (`components/credential-notifications.tsx`, único consumidor). No usa `InitialPasswordChange` ni `RequiredTwoFactor`, pero duplica su función (ver solapes).
- **Solapes detectados**:
  - Activación de 2FA: este mismo flujo existe en `RequiredTwoFactor` (App.tsx:84), con los mismos endpoints y además mostrando los códigos de respaldo (required-two-factor.tsx:25-40, 46-55). Como la 2FA es obligatoria y esa compuerta intercepta antes de entrar a cualquier ruta, la pestaña solo es alcanzable si `requires_twofa_setup` es falso y `has_twofa` falso a la vez [NO VERIFICADO: no se reprodujo qué cuentas cumplen eso].
  - Cambio de contraseña: mismo `PUT /api/profile/password` que `InitialPasswordChange` (initial-password-change.tsx:22-25).
  - Información institucional: el RFC y datos fiscales del plantel se editan también en Configuración (`configuracion.tsx:149`, POST `/api/institutional-info`, users.ts:609). Aquí es otra tabla (RFC y CCT por sección, `institutional_info`) pero el mismo concepto (datos fiscales del plantel).
  - Datos personales: nombre, correo y teléfono del usuario se pueden cambiar aquí (PUT `/api/profile`) y por un administrador en Usuarios (PUT `/api/users/:id`).
- **Observaciones para reestructurar** (propuesta):
  - Separar "Mi cuenta" (datos personales, contraseña, 2FA) de "Datos institucionales" (credenciales con vencimiento, RFC/CCT, notificaciones): lo institucional es del campus, no del usuario, y estaría mejor junto a Configuración.
  - Alinear la validación de contraseña con la política del servidor (12 caracteres, 72 bytes) y reutilizar un solo formulario con `InitialPasswordChange`.
  - Reutilizar el flujo de `RequiredTwoFactor` (con códigos de respaldo) o mostrar solo el estado de 2FA aquí.
  - Quitar la rama de tutor y el paso "disabling".
  - Corregir la clave del token en `credential-notifications.tsx:78` (usar `apiRequest`).
  - Evaluar si guardar el hash de la contraseña de una credencial externa tiene sentido: no se puede mostrar ni usar después.

---

#### Componentes revisados en este grupo

| Componente (líneas) | Quién lo usa | Qué hace | Estado |
|---|---|---|---|
| `family-editor.tsx` (167) | `familias.tsx:13, 1489-1492` | `FamilyEditor` (alta/edición con tutores, campos de domicilio y contacto de emergencia, bloqueo de campos que maneja el Dashboard) y `FamilyArchiveDialog` (motivo y doble confirmación) | Funciona; alta pide IDs de alumno a mano |
| `family-credit-card.tsx` (75) | `admin-dashboard.tsx:589`, `excepciones-conciliacion.tsx:248` | Asignar saldo a favor huérfano a una familia o aplicarlo a un cargo (`/api/admin/family-credits/*`) | No lo usa ninguna vista de este grupo |
| `staff-candidates-panel.tsx` (193) | `usuarios-unificado.tsx:20, 442` | Asignar o quitar acceso al personal del Dashboard (solo superadmin) | Funciona |
| `credential-notifications.tsx` (200) | `profile.tsx:19, 636, 1401` | Alertas de vencimiento de credenciales institucionales | Parcial (token con clave equivocada al descartar) |
| `two-factor-reset-button.tsx` (50) | `usuarios-unificado.tsx:19, 539` | Reinicio de 2FA con doble confirmación | Funciona |
| `student-combobox.tsx` (94) | `cargos.tsx:18`, `caja-conciliacion.tsx:12` | Selector de alumno con búsqueda sin acentos | No lo usa ninguna vista de este grupo (candidato para el vínculo alumno-familia) |
| `initial-password-change.tsx` (48) | `App.tsx:83` (compuerta global) | Cambio de contraseña temporal | Funciona; duplica la pestaña de contraseña de Perfil |
| `required-two-factor.tsx` (59) | `App.tsx:84` (compuerta global) | Registro obligatorio de 2FA con códigos de respaldo | Funciona; duplica la pestaña "Seguridad" de Perfil |

---

#### Resumen del grupo

##### Funciones duplicadas dentro del grupo
1. **Filtros + resumen estadístico + exportación CSV/PDF**: Estudiantes (estudiantes.tsx:544-621, 836-976, 1054-1502) y Familias (familias.tsx:629-811, 967-1320) son copia casi literal, incluidos los mismos defectos (estatus con listas distintas en dos selectores del mismo estado, atajo "Nuevos ingresos", "Pendientes documentos").
2. **Responsable de pago**: se escribe en `student_guardian` desde `TutoresPanel` (PUT `/api/admin/students/:id/tutores/:gid`) y desde el PATCH de familia (FamilyEditor envía `es_responsable_pago` y `porcentaje_responsabilidad`).
3. **Datos del tutor**: lectura en Estudiantes (pestaña "Tutores y pago") y edición en Familias (FamilyEditor); alumnos de la familia listados en Familias sin enlace al expediente de Estudiantes.
4. **Alta/permisos de usuarios**: `POST /api/users` + diálogo de permisos (Usuarios) frente a `StaffCandidatesPanel` (superadmin): ambos crean usuario y escriben `custom_permissions`, con catálogos de permisos distintos (`BACKEND_PERMISSION_LIST` en usuarios-unificado.tsx:374-408 frente a `PERMISSIONS` de `user-roles.ts` en staff-candidates-panel.tsx:100-105).
5. **Contraseña**: `reset-password` (Usuarios), `PUT /api/profile/password` (Perfil y `InitialPasswordChange`).
6. **2FA propia**: pestaña "Seguridad" de Perfil frente a `RequiredTwoFactor` (mismos endpoints `/api/auth/2fa/setup` y `/confirm`).
7. **Datos personales de usuario**: PUT `/api/profile` (Perfil) y PUT `/api/users/:id` (Usuarios).
8. **Exportación de alumnos**: dos botones (Excel y CSV) llaman el mismo POST y descargan .xlsx (estudiantes.tsx:1028-1041).
9. **DELETE de usuario**: dos rutas en el servidor (`/api/users/:id`, `/api/admin/users/:id`); la vista usa solo la segunda.

##### Duplicadas con otros grupos
- Importar alumnos: `POST /api/admin/students/import` (Estudiantes) frente a `POST /api/import/data/estudiantes/estudiantes` (`importacion-datos.tsx:382`, `configuracion-inicial.tsx:328`).
- Importar familias: mismo endpoint `/api/import/data/familias/tutores` en Familias, `importacion-datos.tsx` y `configuracion-inicial.tsx:342`; la plantilla de familias viene del servidor, la de estudiantes se fabrica en el cliente.
- Datos fiscales del plantel: RFC/CCT por sección (Perfil, `/api/profile/institutional-info`) frente a Configuración (`/api/institutional-info`, `configuracion.tsx:149`).
- Saldo a favor de familia: se muestra en Familias y se resuelve en Excepciones de conciliación y Admin Dashboard con `FamilyCreditCard`.
- Lista de alumnos: `GET /api/admin/students` se reutiliza en Cargos, Asignación de precios, Becas y Planes de pago.
- Selector de alumno: `StudentCombobox` existe y se usa en Cargos y Caja, pero Familias pide IDs numéricos a mano.

##### Código muerto hallado
- `familias.tsx`: pestaña `individual` y rama `editingFamily` del diálogo de importación (1515-2043 y 2190-2704, cerca de 1,050 líneas), más `saveIndividualFamily`, `formData`, `resetForm`, `datosFiscales` y funciones, `TutorContactFields`, `loadFamilyForEdit` en su parte de `formData`. Cerca del 38 % del archivo.
- `familias.tsx`: diálogo "Vincular Estudiantes" con datos fijos (184-191, 2709-2748), botones sin acción.
- `estudiantes.tsx`: estados `gruposPersonalizados`, `editandoGrupos`, `nuevoGrupo`, `editandoGrupoIndex`, `nombreGrupoEditando`, `activeTab`, `importProgress`; imports sin uso (`Textarea`, `Edit`, `Trash2`, `UserX`, `Phone`, `Mail`, `MapPin`).
- `usuarios-unificado.tsx`: `deleteUserMutation` y `handleDeleteUser`; botón "Exportar Lista" sin acción; "Enviar email" simulado; imports sin uso (`getEditableRoles`, `ROLE_HIERARCHY`, `hasPermission`, `DialogTrigger`, `Eye`, `User`, `Settings`, `UserCheck`, `UserX`).
- `profile.tsx`: rama de tutor completa (`isGuardian`), paso `"disabling"` de 2FA.
- Servidor sin llamador en este grupo: `POST /api/admin/students` y `PATCH /api/admin/students/:id` (responden 410, admin.ts:689-696), `GET /api/admin/students/:campusId` y `GET /api/students` (admin.ts:437-484), `DELETE /api/users/:id`.

##### Tamaño aproximado de cada vista
| Vista | Líneas | Líneas útiles (estimación) |
|---|---|---|
| Estudiantes | 1,722 | ~1,650 (el `TutoresPanel` ocupa 350) |
| Familias | 2,921 | ~1,800 (≈1,100 muertas) |
| Usuarios | 1,074 | ~1,040 |
| Perfil | 1,408 | ~1,350 |
| Componentes del grupo (8 archivos) | 886 | - |
| **Total** | **8,011** | - |

##### Defectos de seguridad y consistencia a revisar (no se corrigió nada)
- `POST /api/admin/magic-link` y su historial verifican tenant pero no campus (auth.ts:255-258, 436-443); el resto de operaciones de tutores sí filtra por campus. Lista de roles fija con `caja`/`auxiliar_caja`, que no existen como roles (auth.ts:246-247).
- `POST /api/profile/credential-notifications/:id/seen` actualiza por id sin comprobar propietario (notification-system.ts:70-80; guardian.ts:1255-1265).
- `GET /api/import/template/:category/:templateId` solo exige sesión, sin permiso de módulo (payments.ts:222).
- Credenciales institucionales: hash bcrypt de una contraseña externa (guardian.ts:975-977), inútil para reutilizarla; nombre de la columna `password_encrypted` sugiere cifrado.
- Las rutas `/api/profile/institutional-credentials` no verifican `tenant_id` (solo `user_id` y `campus_id`); como el campus es único por escuela, no hay fuga entre escuelas desde el código leído, pero queda como [NO VERIFICADO] a nivel de datos.

##### No verificado
- Valor de `SSO_ONLY` y `EMERGENCY_LOGIN_ENABLED` en producción (variables de entorno): determina si ligas mágicas y credenciales locales funcionan.
- Comportamiento real de un superadmin con campus asignado en `/estudiantes`, `/familias` y `/usuarios` (solo se razonó desde el código para el superadmin de plataforma).
- Si `GET /api/admin/guardians/:campusId` y `getStudentInCurrentScope` (devuelve el expediente en el deep link) tienen otros consumidores o columnas distintas a las de la lista.
- Qué cuentas pueden ver la pestaña "Seguridad" de Perfil con 2FA sin activar, dado que `RequiredTwoFactor` la intercepta.
- Que `users.last_login_at` exista como columna (el cliente lo lee en usuarios-unificado.tsx:60; `serializeUser` solo elimina campos sensibles, shared.ts:271-274).
- Contenido de `getStudentInCurrentScope`, `dashboardManagedGuardianIds` y la lógica interna de `manageFamily` más allá de sus guardas de entrada.

### G2 - Cargos, cobro y seguimiento de deuda

Alcance: 7 vistas (`client/src/pages/`) y los componentes que importan. Análisis de solo lectura sobre la rama `puente-firebase` (cb9d9d4). No se ejecutó código, pruebas, servidor ni consultas a base de datos; todo lo que dice "funciona" significa "el código está conectado a un endpoint real que existe", no "se probó en navegador".

Convenciones de estado: **funciona** (conectado a endpoint real), **parcial** (conectado pero con defecto de comportamiento), **simulado** (datos fijos o resultado inventado en el cliente), **placeholder** (solo visual), **muerto** (inalcanzable o sin consumidor).

Rutas y ruteo (App.tsx): super_admin tiene su propio bloque de rutas (`client/src/App.tsx:92-143`); el resto del personal usa otro bloque (`App.tsx:150-210`). Ninguna ruta tiene guarda de rol en el cliente; la protección real es el menú (por permiso) y el servidor. Un rol puede abrir cualquier ruta escribiendo la URL.

Permisos relevantes (de `shared/permissions.ts`, el menú usa `hasPermission` con el rol base y no considera `custom_permissions`: `client/src/components/layout/sidebar.tsx:341`; el servidor sí las considera vía `hasPermissionForUser`, `server/routes/shared.ts:318-330`):

| Permiso | Roles que lo tienen (permissions.ts) |
|---|---|
| CHARGES.READ | super_admin (siempre), administrador_general (:165), administrador_campus (:226), contador_general (:275), auxiliar_contable (:305), admisiones (:333), asistente (:364) |
| CHARGES.CREATE | super_admin, administrador_general (:164), administrador_campus (:225) |
| CHARGES.UPDATE | super_admin, administrador_general (:166), administrador_campus (:227) |
| PAYMENTS.READ | super_admin, AG (:168), AC (:228), CG (:276), auxiliar_contable (:306), asistente (:365). Admisiones NO lo tiene |
| PAYMENTS.PROCESS | super_admin, AG (:169), AC (:229), CG (:277) |
| RECEIVABLES.READ | super_admin, AG (:187), AC (:230), CG (:278), auxiliar_contable (:307) |
| RECEIVABLES.PROCESS | super_admin, AG (:188), AC (:231). CG y auxiliar_contable NO |
| FISCAL.READ | super_admin, AG (:192), AC (:250), CG (:283), auxiliar_contable (:309) |
| CALENDAR.READ | todos los roles de la lista (AG :199, AC :252, CG :286, auxiliar :310, admisiones :342, asistente :372) |
| CALENDAR.CREATE | super_admin, AG (:200), AC (:253), CG (:287) |
| SYSTEM.APPROVE | super_admin y administrador_general (:196). AC no |
| REPORTS.EXPORT | super_admin, AG (:179), AC (:244), CG (:280), admisiones (:337). Auxiliar y asistente no |
| CONCEPTS.READ | super_admin, AG (:189), AC (:232). CG, auxiliar, asistente no |

(AG = administrador_general, AC = administrador_campus, CG = contador_general.)

---

#### Gestión de Cargos (`client/src/pages/cargos.tsx`, 760 líneas)

- **Ruta(s)**: `/cargos` (super_admin `App.tsx:106`; resto `App.tsx:171`). `/emision-cargos` redirige a `/cargos` en ambos bloques (`App.tsx:126`, `App.tsx:196`). No hay alias adicional.
- **En menú lateral**: sí. Etiqueta "Cargos", sección "Financiero" (`sidebar.tsx:79-87`, sección en `:504`). Lo ven los roles con CHARGES.READ: super_admin, AG, AC, CG, auxiliar_contable, asistente. Admisiones usa un menú restringido que no incluye `/cargos` (`sidebar.tsx:297-331`).
- **Permiso de acceso real**: cliente CHARGES.READ (solo menú; la página no valida permisos, `cargos.tsx` no importa `hasPermission`). Servidor: cada endpoint exige su propio permiso (ver tabla). Los botones de escritura se muestran a todos los roles que ven la pantalla aunque el servidor responda 403 (CG, auxiliar y asistente solo tienen CHARGES.READ).
- **Propósito**: lista de cargos del campus con KPIs de cartera y centro de emisión de cargos (por concepto, colegiaturas del mes, desde catálogo, extraordinarios) y de recargos por mora.
- **Estructura de la pantalla**:
  1. Banner de sincronización con el Dashboard (`SyncStatusBanner`, `cargos.tsx:303`).
  2. Encabezado con tres botones: "Generar Cargos" (abre modal), "Cargo Extraordinario" (abre otro modal), "Exportar" (menú Excel/CSV) (`:310-328`).
  3. Cinco tarjetas KPI: Total cargos, Pendientes, Vencidos, Pagados, Monto pendiente (`:332-348`).
  4. Aviso de truncamiento si hay más cargos que filas cargadas (`:350-354`).
  5. Pestañas (`:357-565`): "Lista de cargos", "Generar", "Cargos extraordinarios", "Recargos y mora".
     - Lista: buscador y filtro de estado + tarjetas por cargo (`:366-423`).
     - Generar: tres bloques apilados: `GeneracionMensual`, `GeneracionDesdeCatalogo` y la tarjeta "Generar por concepto" (`:426-493`).
     - Extraordinarios: formulario (`:496-559`).
     - Recargos y mora: `RecargosYMora` (`:562-564`).
  6. Modal "Generar Cargos" en dos pasos formulario -> previsualización (`:570-706`).
  7. Modal "Cargo extraordinario" rápido (`:711-757`).
- **Funcionalidades**:

| Función | Dónde | Endpoint | Escritura/Lectura | Estado | Evidencia |
|---|---|---|---|---|---|
| Listar cargos del campus | Pestaña Lista | GET `/api/admin/charges` (lee `X-Total-Count`) | Lectura | funciona. Servidor filtra por campus y escuela del token, `limit` 1 a 5000 (2000 por omisión), exige CHARGES.READ | cliente `cargos.tsx:104-112`; servidor `server/routes/misc.ts:1352-1388` (permiso `:1355`, filtro `:1380`) |
| KPIs de cartera (pendiente, vencido, abiertos) | Tarjetas KPI | GET `/api/admin/cargos/resumen` | Lectura | funciona. CHARGES.READ, filtra por `campus_id` del token (consulta `portfolioTotalsSql`, sin `tenant_id` explícito) | `cargos.tsx:95-102`, `:279-286`; `server/routes/charges.ts:321-339`; `server/lib/portfolio.ts:41-57` |
| KPI "Pagados" y "Total" | Tarjetas KPI | (de la lista cargada) | Lectura | parcial. "Pagados" cuenta solo las filas cargadas; "Total" usa `X-Total-Count` | `cargos.tsx:279-286` |
| Nombre de concepto | Lista, selector de concepto | GET `/api/concepts` | Lectura | parcial. El servidor ya devuelve `concepto_nombre` pero el cliente lo ignora y lo resuelve con `/api/concepts`, que exige CONCEPTS.READ; para CG, auxiliar y asistente la respuesta es 403 y el cliente la trata como lista vacía, así que ven "Concepto <id>" | `cargos.tsx:84-90`, `:247-248`, `:260`; `misc.ts:1369-1371` (devuelve `concepto_nombre`); `server/routes/guardian.ts:1310-1314` (CONCEPTS.READ) |
| Buscar y filtrar la lista | Pestaña Lista | (solo cliente) | Lectura | funciona. El filtro "Vencidos" compara `estado === "vencido"`; [NO VERIFICADO] que algún proceso del servidor escriba `estado='vencido'` (la máquina de estados lo permite, `server/state-machines.ts:56-58`, pero no se halló ningún UPDATE que lo asigne). No existe filtro "parcial" | `cargos.tsx:273-277`, `:376-384` |
| Aviso "se muestran N de M" | Bajo KPIs | (cabecera `X-Total-Count`) | Lectura | funciona | `cargos.tsx:350-354` |
| Etiqueta AUTOMÁTICA/MANUAL | Cada tarjeta de la lista | (solo cliente) | Lectura | parcial. Se decide por `ciclo_escolar` no nulo; todo lo creado por `/api/charges/generate` guarda ciclo, así que casi todo sale "AUTOMÁTICA" | `cargos.tsx:269`; `guardian.ts:868` |
| Exportar Excel | Botón Exportar > Excel | POST `/api/reportes/cobranza/exportar` (`formato: "excel"`, `estado`) | Lectura | funciona. Exige REPORTS.EXPORT: auxiliar y asistente ven el botón y reciben 403. Ignora el texto de búsqueda | `cargos.tsx:166-193`, `:324`; `server/routes/reportes-cobranza.ts:238-262` |
| Exportar CSV | Botón Exportar > CSV | misma llamada | Lectura | parcial/engañoso. La opción CSV llama `mutate("csv")` pero el parámetro se descarta y siempre pide `formato: "excel"` y baja `.xlsx` | `cargos.tsx:168`, `:325`, `:185` |
| Previsualizar generación por concepto | Modal paso 2 y botón "Previsualizar y generar" | POST `/api/charges/generate` con `dry_run: true` | Lectura (sin escritura) | funciona. CHARGES.CREATE | `cargos.tsx:118-135`, `:212-218`; `guardian.ts:622-626`, `:648` |
| Generar cargos por concepto/nivel (con becas y recargo 5%) | Modal "Generar Cargos"; también tarjeta "Generar por concepto" | POST `/api/charges/generate` (`dry_run: false`) | Escritura | funciona. Campus y escuela del token; 409 `SYNC_STALE` si los datos del Dashboard están desactualizados; el recargo es 5% fijo en servidor | `cargos.tsx:138-160`, `:220-222`; `guardian.ts:653-656`, `:843-845` |
| Vencimiento capturado vs. configurado | Mismos formularios | (misma llamada) | Escritura | parcial. Para conceptos mensual, cuatrimestral, semestral o anual el servidor resuelve el vencimiento de su configuración y descarta la fecha que el usuario capturó (que la UI marca obligatoria) | `guardian.ts:765-775`; `server/lib/due-date-resolver.ts:58-64`; `cargos.tsx:213-216` |
| Cargo extraordinario (pestaña) con alumno puntual opcional | Pestaña Extraordinarios | POST `/api/charges/generate` (`tipo_generacion: "extraordinaria"`, `monto_manual`, `student_id` opcional) | Escritura | funciona. Crea un concepto ad hoc tipo `extra` si no existe; no pide motivo ni deja registro de auditoría | `cargos.tsx:224-244`, `:496-559`; `guardian.ts:696-713`, `:747-751` |
| Cargo extraordinario (modal rápido) | Botón de encabezado | misma llamada | Escritura | parcial. Usa el mismo estado `extForm` pero el modal no tiene el selector de alumno puntual; solo nivel | `cargos.tsx:711-757` (sin `StudentCombobox`), `:72-79` |
| Selector de alumno con buscador | Pestaña Extraordinarios | GET `/api/admin/students` | Lectura | funciona. STUDENTS.READ, filtra `campus_id` y `tenant_id` | `cargos.tsx:92`, `:515-524`; `server/routes/admin.ts:402-432` |
| Estadísticas de colegiaturas del mes | `GeneracionMensual` | GET `/api/admin/cargos/estadisticas` | Lectura | parcial. El periodo del selector no llega al servidor (el cliente usa solo `queryKey[0]` como URL y el servidor ni siquiera lo usa para calcular); `monto_estimado` = alumnos activos x el primer concepto con monto positivo, sin considerar niveles | `cargos-paneles.tsx:23`; `client/src/lib/queryClient.ts:75-81` (`queryKey[0]`); `charges.ts:93-115` (`:104-109`) |
| Generar colegiaturas del mes | `GeneracionMensual` | POST `/api/admin/cargos/generar-mensual` | Escritura | funciona. CHARGES.CREATE, campus del token, idempotente por periodo, 422 si falta monto o vencimiento | `cargos-paneles.tsx:25-37`; `charges.ts:118-228` |
| Cargos desde catálogo de productos | `GeneracionDesdeCatalogo` | GET `/api/products` y POST `/api/charges/generate` con `product_id` | Escritura | funciona. PRODUCTS.READ para listar; precio por nivel del catálogo; no usa el endpoint propio `desde-catalogo` | `cargos-paneles.tsx:72`, `:85-98`; `misc.ts:1819-1836`; `guardian.ts:676-688`, `:802-813` |
| Lista de morosos | `RecargosYMora` | GET `/api/admin/cargos/morosos` | Lectura | funciona. CHARGES.READ, filtra `s.campus_id` | `cargos-paneles.tsx:171-174`, `:202-219`; `charges.ts:342-368` |
| Aplicar recargos por mora | `RecargosYMora` | POST `/api/admin/cargos/aplicar-recargos` | Escritura | funciona. PAYMENTS.PROCESS (no CHARGES.*); campus y escuela del token. El botón se muestra a todos | `cargos-paneles.tsx:176-185`, `:197`; `charges.ts:371-394` |
| Banner de sincronización | Parte superior | GET `/api/admin/sync-status` | Lectura | funciona. CHARGES.READ, por escuela | `sync-status-banner.tsx:13-20`; `server/routes/bridge-notify.ts:179-191` |

- **Componentes compartidos que usa**: `cargos-paneles.tsx` (GeneracionMensual, GeneracionDesdeCatalogo, RecargosYMora), `student-combobox.tsx` (también en `caja-conciliacion.tsx:12`), `sync-status-banner.tsx` (solo aquí), `data-read-boundary` envuelve toda la app (`/api/admin/charges` y `/api/admin/cargos/resumen` están en su lista, `data-read-boundary.tsx:6-15`: si fallan, la pantalla se reemplaza por un aviso).
- **Solapes detectados**:
  - Tres formularios distintos emiten cargos con la misma API `POST /api/charges/generate`: modal "Generar Cargos", tarjeta "Generar por concepto" y panel "Desde catálogo" (`cargos.tsx:120`, `cargos-paneles.tsx:87`). La tarjeta "Generar por concepto" duplica campo por campo el paso 1 del modal y comparte el mismo estado `generateForm` (`cargos.tsx:429-492` vs `:582-639`); su botón solo abre el modal (`:486`).
  - Dos formularios de cargo extraordinario (pestaña y modal) comparten estado y llamada (`cargos.tsx:496-559` vs `:711-757`).
  - "Desde catálogo" existe también en Asignación de Precios con otro endpoint: `POST /api/admin/cargos/desde-catalogo` (`client/src/pages/asignacion-precios.tsx:83`; servidor `charges.ts:397-565`). Misma función, dos rutas de servidor con lógica duplicada.
  - `POST /api/admin/cargos/extraordinario` (`charges.ts:231-318`, exige fecha futura y motivo, registra auditoría) no tiene ningún consumidor en `client/src`; la UI usa `/api/charges/generate`, que no pide motivo ni audita (`guardian.ts:622-935`).
  - Morosos (`/api/admin/cargos/morosos`) se parece a los estados MOROSO/VENCIDO de Cuentas por Cobrar y al semáforo de Riesgo; son tres definiciones de "moroso" (ver Resumen).
  - Exportar cargos duplica el reporte de cobranza del módulo de Reportes (`reportes-cobranza.ts:238`).
- **Observaciones para reestructurar** (propuesta):
  - Dejar un solo formulario de emisión por concepto (el modal con vista previa) y quitar la tarjeta duplicada de la pestaña Generar; unificar los dos extraordinarios en uno solo con selector de alumno.
  - Decidir cuál endpoint de emisión desde catálogo se conserva (`/api/charges/generate` con `product_id` o `/api/admin/cargos/desde-catalogo`) y que Cargos y Asignación de Precios usen el mismo.
  - Mostrar los botones de escritura solo con CHARGES.CREATE / PAYMENTS.PROCESS; hoy un auxiliar contable ve botones que siempre dan 403.
  - Usar `concepto_nombre` y `concepto_tipo` que ya devuelve el servidor y retirar la consulta a `/api/concepts` de esta pantalla.
  - "Recargos y mora" es una gestión de cobranza más que una emisión; es candidata a vivir junto con Cuentas por Cobrar. Aclarar el recargo fijo de 5% frente a las reglas configurables de recargo.
  - Quitar la opción CSV o implementarla; retirar `apiRequest` y otros imports sin uso (`cargos.tsx:17`).

---

#### Gestión de Pagos (`client/src/pages/pagos.tsx`, 946 líneas)

- **Ruta(s)**: `/pagos` (super_admin `App.tsx:107`; resto `App.tsx:172`). Sin alias ni redirección.
- **En menú lateral**: sí. "Pagos", sección "Financiero" (`sidebar.tsx:88-96`), para PAYMENTS.READ: super_admin, AG, AC, CG, auxiliar, asistente. Para admisiones el menú restringido incluye `/pagos` con la etiqueta "Pagos de Inscripciones" y otro icono (`sidebar.tsx:301-319`), aunque admisiones no tiene PAYMENTS.READ.
- **Permiso de acceso real**: cliente PAYMENTS.READ (solo menú). Servidor: GET `/api/payments` exige PAYMENTS.READ (`server/routes/admin.ts:487-503`). Consecuencia: admisiones ve la entrada de menú, pero el servidor responde 403; la pantalla no lee `paymentsError` y muestra "No se encontraron pagos" (`pagos.tsx:40-45`, `:762-770`). [Deducido por lectura de permisos y código; no probado en navegador.]
- **Propósito**: consulta de pagos recibidos del campus. Desde la fase 6 ya no captura pagos; remite a Caja para cobrar en efectivo (`docs/FASE-6-CARGOS-Y-PAGOS.md:68-70`, confirmado: no hay mutaciones en el archivo).
- **Estructura de la pantalla**:
  1. Guarda: si el token no trae `campus_id`, muestra un error y botón "Cerrar sesión" (`:47-75`).
  2. Encabezado con enlace "Cobrar en Caja" (oculto si `userRole === 'contador'`, rol que no existe) (`:526-564`).
  3. Cuatro tarjetas KPI con cifras fijas (`:567-627`).
  4. Pestañas "Lista de pagos" y "Conciliación" (`:630-646`); "Conciliación" se oculta a admisiones.
  5. Lista: filtros (fechas, método, estado), dos gráficas de pastel, aviso de rol, lista de pagos con botones ver/descargar (`:648-818`).
  6. Conciliación: tres números fijos y un botón a Caja y Conciliación (`:823-856`).
  7. Diálogo "Detalles del Pago" (`:860-942`).
- **Funcionalidades**:

| Función | Dónde | Endpoint | Escritura/Lectura | Estado | Evidencia |
|---|---|---|---|---|---|
| Listar pagos del campus | Pestaña Lista | GET `/api/payments` | Lectura | funciona. PAYMENTS.READ; filtra por `campus_id` del token vía alumnos; sin filtro `tenant_id` explícito, sin paginación; la unión interna con `concepts` excluye pagos de cargos sin concepto | `pagos.tsx:40-45`, `:99-118`; `admin.ts:487-503`; `server/storage.ts:826-846` |
| Filtro por fecha, método y estado | Lista | (cliente) | Lectura | parcial. Opciones de método fijas (Tarjeta, Efectivo, SPEI, PayPal, OXXO); un pago con método `transferencia` (permitido por Caja y `pagar-manual`, `FASE-6:61`) no coincide con ninguna opción y su insignia cae a "Efectivo" por el valor por omisión | `pagos.tsx:121-144`, `:146-164`, `:680-692` |
| Filtro por rol (admisiones y asistente solo inscripciones) | Lista | (cliente) | Lectura | funciona (solo visual; no es seguridad: el servidor devuelve todos los pagos del campus a quien tenga PAYMENTS.READ) | `pagos.tsx:77-79`, `:748-759`; `client/src/lib/payment-visibility.ts:14-31` |
| Detalle de un pago | Botón ojo | (cliente) | Lectura | parcial. Muestra siempre "Origen: Portal Padres" (valor fijo para todos los pagos, incluidos los de Caja) | `pagos.tsx:114`, `:860-942` |
| Descargar comprobante/recibo | Botón descarga y diálogo | (cliente, abre ventana de impresión) | Lectura | simulado. Genera un "RECIBO FISCAL ELECTRÓNICO... TIMBRADO" con folio y número aleatorios, RFC fijo, "Ciclo 2024-2025" fijo, datos SAT fijos y "Validado por SAT"; no corresponde a un CFDI ni a un recibo emitido por Caja | `pagos.tsx:177-499` (folio `:179-181`, RFC `:374`, ciclo `:398`, SAT `:431-441`, "Validado por SAT" `:450`) |
| KPIs "Total del día", "Pagos completados", "Tasa de éxito", "Pendientes" | Tarjetas | ninguno | Lectura | simulado: cifras escritas en el código ($15,750, 24, 94.2%, 3) | `pagos.tsx:573-574`, `:588-589`, `:603-604`, `:618-619` |
| Gráficas "Por método" y "Por estado" | Lista | ninguno | Lectura | simulado: datos fijos (8, 6, 4, 2 y 12, 5, 2, 1), no se alimentan de la lista | `pagos.tsx:82-94`, `:729-742` |
| Pestaña "Conciliación" | Pestaña | ninguno (enlace a `/caja-conciliacion`) | Lectura | simulado: "15 conciliados, 3 pendientes, 1 diferencia" fijos | `pagos.tsx:833-842`, `:846-850` |
| "Cobrar en Caja" | Encabezado | navegación a `/caja-conciliacion` | n/a | funciona (enlace) | `pagos.tsx:550-555` |
| Guarda de sesión sin campus | Pantalla completa | ninguno (limpia `localStorage`) | n/a | funciona | `pagos.tsx:47-75` |

- **Componentes compartidos que usa**: `PieChartComponent`, `lib/payment-visibility.ts`, `useInstitution` (logo y nombre). Importa `apiRequest`, `queryClient`, `Eye` y otros sin usarlos.
- **Solapes detectados**:
  - El recibo fiscal HTML duplica la función de recibo de Caja (`client/src/pages/caja-conciliacion.tsx:226-513`, `generateFiscalReceiptHTML`), con plantilla distinta y también generada en el cliente.
  - La pestaña "Conciliación" y el enlace a Caja duplican la entrada "Caja y Conciliación" del menú (`sidebar.tsx:107-115`) y la pantalla de excepciones (`:116-125`).
  - Los pagos en efectivo del día ya se listan en Caja: GET `/api/caja/pagos-efectivo` (`server/routes/conciliacion.ts:826`, usado en `caja-conciliacion.tsx:92`).
  - `docs/FASE-6-CARGOS-Y-PAGOS.md:68-70` dice que se conserva "la descarga de recibos de pagos existentes"; en el código es la descarga simulada descrita arriba, no un recibo real.
- **Observaciones para reestructurar** (propuesta):
  - Esta pantalla es solo un historial. Candidata a fusionarse con Caja (pestaña "Historial de pagos") o a convertirse en la lista única de pagos con datos reales.
  - Retirar KPIs, gráficas y pestaña Conciliación con cifras fijas o sustituirlos por agregados del servidor.
  - Retirar el comprobante simulado o reemplazarlo por el recibo real emitido por Caja o el CFDI de Fiscal.
  - Corregir el menú de admisiones (no tiene PAYMENTS.READ) o darle un permiso de inscripciones; hoy la pantalla le aparece vacía.
  - Hacer que el filtro por rol sea del servidor, no del cliente.

---

#### Cuentas por Cobrar (`client/src/pages/cuentas-por-cobrar.tsx`, 2073 líneas)

- **Ruta(s)**: `/cuentas-por-cobrar` (super_admin `App.tsx:108`; resto `App.tsx:173`). Sin alias.
- **En menú lateral**: sí. "Cuentas por Cobrar", sección "Financiero" (`sidebar.tsx:97-105`), para RECEIVABLES.READ: super_admin, AG, AC, CG, auxiliar.
- **Permiso de acceso real**: lectura RECEIVABLES.READ (`admin.ts:506-509`, `receivables.ts:124`); escritura de seguimiento RECEIVABLES.PROCESS (solo AG, AC, super_admin; `receivables.ts:155-161`). CG y auxiliar ven todos los botones y reciben 403 al guardar.
- **Propósito**: ver la cartera por cargo con estado de cobranza y registrar acciones de seguimiento (recordatorios, promesas, notas, escalaciones). La pestaña de reportes es solo una maqueta.
- **Estructura de la pantalla**:
  1. Encabezado con logo y título (`:682-700`).
  2. Tres tarjetas: Total por cobrar, Promesas activas, Cuentas morosas (`:703-733`).
  3. Tres botones "Generar Reporte TXT / Excel (CSV) / PDF" (`:736-759`).
  4. Pestañas, con "Reportes" como pestaña inicial (`:761-766`): Lista de cuentas (filtros + tabla), Seguimiento (3 contadores, 4 herramientas, actividades recientes, seguimiento prioritario) y Reportes (6 tarjetas) (`:768-1194`).
  5. Once diálogos: vista previa de reporte, iniciar cobranza, enviar recordatorios, registrar promesa, reporte de gestión, detalle de cuenta, detalle de actividad, programar seguimiento, agregar nota, escalar caso (`:1197-2071`).
- **Funcionalidades**:

| Función | Dónde | Endpoint | Escritura/Lectura | Estado | Evidencia |
|---|---|---|---|---|---|
| Lista de cuentas (todos los cargos del campus con saldo calculado) | Pestaña Lista | GET `/api/accounts-receivable` | Lectura | parcial. RECEIVABLES.READ, filtra solo `campus_id` (sin `tenant_id` ni límite). Devuelve TODOS los cargos, incluidos pagados, cancelados y reestructurados, no solo cuentas pendientes; el título de la tabla y el mensaje vacío dicen "pendientes" | cliente `cuentas-por-cobrar.tsx:133-135`, `:906-933`; servidor `admin.ts:506-522`; `storage.ts:534-630` (`WHERE s.campus_id = $1` en `:561`, estados en `:583-597`) |
| Filtros de búsqueda | Pestaña Lista | (cliente) | Lectura | parcial. Solo funcionan "Estudiante/Familia" y "Concepto"; "Fecha inicio", "Fecha fin" y "Formato" se capturan pero no se usan. El filtro de concepto compara nombre exacto ("Colegiatura", "Inscripción"...) y los conceptos de colegiatura llevan el nivel en el nombre ("Colegiatura Mensual Primaria", `server/lib/monthly-concept.ts:9`), así que no los encuentra | `:141-169` (usa solo `:143-166`), `:778-873`; `monthly-concept.ts:9-11` |
| Tarjetas de métricas | Encabezado | (de la lista y de actividades) | Lectura | funciona. "Total por cobrar" suma saldos; "Promesas activas" y recordatorios salen de `/api/receivables/activities` | `:247-254`, `:703-733` |
| Detalle de cuenta | Botón ojo | (cliente) | Lectura | funciona (muestra contacto del responsable de pago y últimas 3 actividades) | `:229-232`, `:1595-1748` |
| Seguimiento prioritario (top 10 por días vencidos) | Pestaña Seguimiento | (de la lista) | Lectura | funciona. Las columnas "Último contacto" y "Próxima acción" se buscan en las actividades cargadas (tope 200) | `:240-246`, `:1077-1139`; `receivables.ts:145` |
| Actividades de cobranza recientes | Pestaña Seguimiento | GET `/api/receivables/activities` | Lectura | funciona. RECEIVABLES.READ, filtra `tenant_id` y `campus_id`, tope 200 | `:136-138`, `:1032-1075`; `receivables.ts:123-153` |
| Detalle de actividad | Botón ojo | (cliente) | Lectura | funciona | `:1750-1862` |
| Iniciar cobranza | Seguimiento > "Iniciar Cobranza" | POST `/api/receivables/collections` | Escritura | placeholder en la práctica. Guarda un registro "Proceso de cobranza iniciado" y no dispara ninguna acción. Además la lista de cuentas seleccionables filtra `estado_cobranza === "Vencido"` (con mayúscula inicial) y el servidor devuelve `"VENCIDO"`, así que la lista queda vacía y el botón no puede usarse | `:458-468`, `:1299`; `receivables.ts:305-336`; `storage.ts:590-592` |
| Enviar recordatorios | Seguimiento > "Enviar Recordatorios", y botones de contacto | POST `/api/receivables/reminders` | Escritura | parcial. Solo guarda una actividad `recordatorio` en estado "programado"; no se halló ningún código que envíe correo, SMS o WhatsApp (`collection_activities` solo se referencia en `receivables.ts` y `shared/schema.ts`). El diálogo dice "se enviarán automáticamente". El primer selector "Cuenta" escribe en `seguimientoData` y no se usa al enviar | `:474-486`, `:1344-1413` (selector `:1355-1358`); `receivables.ts:242-275`; grep de `collection_activities` |
| Registrar promesa de pago | Seguimiento > "Registrar Promesa" | POST `/api/receivables/promises` | Escritura | funciona. Guarda la promesa. El diálogo tiene dos selectores de cuenta; el primero ("Cuenta") escribe en `notaData` y no se usa. El texto promete "seguimiento automático" que no existe | `:492-511`, `:1416-1501` (`:1427-1430`); `receivables.ts:216-240` |
| Programar seguimiento | Detalle de cuenta ("Llamar") y detalle de actividad | POST `/api/receivables/follow-ups` | Escritura | funciona. Guarda actividad programada; no crea recordatorio ni evento de calendario | `:514-539`, `:1865-1932`; `receivables.ts:163-189` |
| Agregar nota | Detalle de actividad | POST `/api/receivables/notes` | Escritura | funciona | `:541-564`, `:1935-1992`; `receivables.ts:191-214` |
| Escalar caso | Detalle de actividad | POST `/api/receivables/escalations` | Escritura | parcial. Guarda la escalación; el "supervisor" sale de una lista fija de tres nombres escritos en el código, no de usuarios reales, y no notifica a nadie | `:566-591`, `:2023-2033`; `receivables.ts:277-303` |
| Reporte de gestión | Seguimiento > "Reporte de Gestión" | ninguno | n/a | simulado: solo muestra un aviso "Generando reporte" y cierra el diálogo; el selector de cuenta del diálogo no se usa | `:597-603`, `:1504-1593` |
| Botones "Generar Reporte TXT/CSV/PDF" | Encabezado | ninguno | n/a | simulado: dos avisos con `setTimeout`; no descarga nada ("Archivo descargado correctamente" es falso) | `:305-317`, `:736-759` |
| Seis "Reportes de cobranza disponibles" (descargar y vista previa) | Pestaña Reportes (la inicial) | ninguno | Lectura | simulado. Nombres, tamaños y fechas (enero 2025) fijos; el contenido sale de `datosEjemplo` con nombres y cifras inventados; la descarga entrega CSV o HTML con esos datos de muestra | `:175-218`, `:320-380`, `:626-678`, `:1142-1194` |
| Botón "$" (registrar pago) en seguimiento prioritario | Tabla de seguimiento | navegación a `/pagos` | n/a | parcial. Lleva a Pagos, que ahora es de solo lectura; el cobro se hace en Caja | `:610-613`, `:1124-1130`; `FASE-6:68-70` |
| Botón teléfono (contactar familia) | Tabla de seguimiento | abre diálogo de recordatorios | n/a | funciona (misma limitación de recordatorios) | `:605-608`, `:1117-1123` |

- **Componentes compartidos que usa**: solo UI genérica (Dialog, Tabs, Calendar de date-fns), `useInstitution`. No importa componentes de dominio.
- **Solapes detectados**:
  - "Antigüedad de Saldos" y "Cartera Vencida" de la pestaña Reportes (datos fijos) duplican el reporte real `Antigüedad de Saldos` (`/reporte-antiguedad-saldos`, GET `/api/reportes/antiguedad-saldos`, `server/routes/reportes-antiguedad-saldos.ts:235`) y el reporte de cobranza (`/api/reportes/cobranza`, `reportes-cobranza.ts:195`).
  - "Seguimiento de Promesas", "Eficiencia de Cobranza" y "Análisis de Morosidad" no tienen contraparte real; las dos últimas se acercan a Reporte de Riesgo (`/reporte-riesgo`, `/api/reportes/riesgo`, `reportes-riesgo.ts:170`) y al Reporte Consejo.
  - Estado "MOROSO" (más de 30 días, `storage.ts:589-590`), "morosos" de Cargos (cualquier saldo vencido, `charges.ts:356`) y el semáforo de riesgo (`/api/riesgo/semaforo`, `misc.ts:927`) miden morosidad de tres maneras.
  - `GET /api/receivables` (`misc.ts:995-1011`, solo cargos "pendiente", tope 500) es otra lectura de cuentas por cobrar sin consumidor en `client/src` (solo aparece en la lista de `data-read-boundary.tsx:11`).
  - Cobro: el atajo a Pagos/Caja duplica la función de Caja.
- **Observaciones para reestructurar** (propuesta):
  - Dejar dos pestañas con datos reales: "Cartera" (lista filtrada a cargos con saldo, con filtros funcionales) y "Seguimiento". Quitar la pestaña Reportes y los tres botones TXT/CSV/PDF, y enlazar a los reportes reales (Antigüedad de saldos, Cobranza, Riesgo).
  - Arreglar la inconsistencia "Vencido"/"VENCIDO" o, mejor, reemplazar el diálogo "Iniciar cobranza" por selección directa desde la lista.
  - Decidir qué significa "enviar recordatorio": integrarlo al módulo de Notificaciones (`/notificaciones`) para que realmente envíe, o renombrarlo "Registrar contacto".
  - Que el responsable de escalación salga de usuarios reales del campus.
  - Servidor: filtrar `getAccountsReceivableByCampus` a cargos abiertos y por escuela.
  - Mover aquí la pestaña "Recargos y mora" de Cargos y "Planes de Pago" como pestañas de una sola pantalla de cobranza.

---

#### Planes de Pago (`client/src/pages/planes-pago.tsx`, 821 líneas)

- **Ruta(s)**: `/planes-pago` (super_admin `App.tsx:127`; resto `App.tsx:197`).
- **En menú lateral**: sí. "Planes de Pago", sección "Contabilidad y riesgo" (categoría `contador`, `sidebar.tsx:257-265`, sección en `:541`), para RECEIVABLES.READ: super_admin, AG, AC, CG, auxiliar.
- **Permiso de acceso real**: lectura RECEIVABLES.READ (`misc.ts:897-900`). Escritura: crear y reestructurar exige CHARGES.CREATE (`misc.ts:71-74`, `:160-165`); cancelar exige CHARGES.UPDATE (`misc.ts:442-447`); "Marcar pagada" exige PAYMENTS.PROCESS (`charges.ts:569-573`); emitir token de autorización solo AG y super_admin (`admin.ts:1294-1301`). CG y auxiliar ven todos los botones con 403 al usarlos.
- **Propósito**: convenios de pago en parcialidades: reestructurar adeudos existentes (Modo A) o acordar un plan a futuro a partir de un concepto (Modo B), pagar sus cuotas y cancelar con condonación controlada.
- **Estructura de la pantalla**: encabezado con dos botones/diálogos "Reestructurar adeudo" y "Nuevo convenio" (`:273-512`); cuatro tarjetas de resumen (`:517-534`); lista de convenios con barra de avance y cuotas expandibles (`:537-709`); diálogo "Cancelar reestructuración" (`:711-784`); diálogo "Autorizar condonación repetida" (`:786-818`).
- **Funcionalidades**:

| Función | Dónde | Endpoint | Escritura/Lectura | Estado | Evidencia |
|---|---|---|---|---|---|
| Listar convenios con sus cuotas | Cuerpo | GET `/api/planes-pago` | Lectura | funciona. RECEIVABLES.READ; filtra `payment_plans.campus_id` del token (sin `tenant_id` en la consulta, una consulta por plan para sus cuotas) | `planes-pago.tsx:71-73`; `misc.ts:897-924` |
| Tarjetas de resumen | Encabezado | (de la lista) | Lectura | funciona | `planes-pago.tsx:238-243`, `:517-534` |
| Nuevo convenio a futuro (Modo B) | Botón "Nuevo convenio" | POST `/api/planes-pago` con `concept_id` | Escritura | funciona. Crea el plan y N cargos nuevos de cuota por el monto del concepto; no se liga a un cargo existente del alumno (riesgo de duplicar un adeudo que ya esté cobrado) | `planes-pago.tsx:93-102`, `:376-512`; `misc.ts:359-426` |
| Reestructurar adeudo (Modo A) | Botón "Reestructurar adeudo" | GET `/api/planes-pago/opciones-reestructuracion` y POST `/api/planes-pago` con `charge_ids` | Escritura | funciona. Bloquea los cargos, calcula saldo real, los pasa a `reestructurado` y crea cuotas; filtra escuela y campus | `planes-pago.tsx:86-90`, `:104-113`, `:273-375`; `misc.ts:71-127`, `:202-357` |
| Ver cuotas del convenio | Flecha de cada convenio | (de la lista) | Lectura | funciona | `planes-pago.tsx:630-703` |
| Marcar cuota pagada | Botón "Marcar pagada" | POST `/api/admin/charges/:id/pagar-manual` (`metodo: "efectivo"` fijo) | Escritura | funciona. Cobra el saldo completo en efectivo; usa el cobro común de efectivo (`registrarCobroEfectivo`); exige corte de caja abierto | `planes-pago.tsx:116-124`, `:683-692`; `charges.ts:569-640` |
| Cancelar reestructuración (condonar o reinstalar saldo) | Botón solo en convenios `reestructuracion` activos | PATCH `/api/planes-pago/:id/cancelar` | Escritura | funciona. Motivo mínimo 10 caracteres; condonar exige justificación; filtra escuela y campus; 409 si hay condonación en 90 días | `planes-pago.tsx:153-186`, `:215-223`, `:601-617`, `:711-784`; `misc.ts:442-` (`:454-496`, `:498-587`) |
| Autorizar condonación repetida | Diálogo de override | POST `/api/admin/alertas/condonaciones/:planId/override-token` y luego PATCH cancelar con `override_token` | Escritura | funciona solo para AG y super_admin; para otros roles muestra el aviso de que debe solicitarlo | `planes-pago.tsx:168-185`, `:188-213`, `:786-818`; `admin.ts:1294-1340`; `misc.ts:544-609` |
| Cancelar convenio "futuro" (Modo B) | (no existe botón) | PATCH existe en servidor | n/a | muerto en la UI: el botón de cancelar solo aparece si `tipo_origen === "reestructuracion"`, el servidor sí admite cancelar cualquier plan | `planes-pago.tsx:601`; `misc.ts:482-496` |
| Endpoint de pago de cuota anterior | (sin UI) | POST `/api/planes-pago/cuotas/:cuotaId/pagar` | n/a | muerto: responde 410 | `misc.ts:435-439` |
| Catálogos auxiliares | Diálogos | GET `/api/admin/students`, GET `/api/admin/concepts/:campusId` | Lectura | funciona. Conceptos exigen CONCEPTS.READ y acceso al campus; CG no los puede cargar. El campus sale de `user.campus_id || 1` | `planes-pago.tsx:35`, `:75-84`; `charges.ts:40-53` |

- **Componentes compartidos que usa**: solo UI genérica. Importa `pesosToCentavos` y límites de cuotas desde `../../../server/lib/financial-input` (código de servidor dentro del bundle del cliente) (`planes-pago.tsx:17`). La consulta `/api/planes-pago` está en la lista de `data-read-boundary` (`data-read-boundary.tsx:11`).
- **Solapes detectados**:
  - Cobro manual de una cuota duplica Caja en la práctica (mismo `registrarCobroEfectivo`, `FASE-6:47-55`), pero sin captura de recibo, cambio ni método (siempre efectivo).
  - Dos rutas de servidor idénticas para listar planes: `GET /api/planes-pago/:campusId` (`misc.ts:130-157`) y `GET /api/planes-pago` (`misc.ts:897-924`); la UI solo usa la segunda.
  - Reestructurar un adeudo es parecido a cancelar/condonar en Becas/Aprobaciones: ambos tienen flujo de condonación con aprobación; las condonaciones de plan usan un token propio (AG) y no el flujo de Aprobaciones (`/api/approvals`).
  - La lista de alumnos con adeudo la repite Caja (`/api/payments/manual-options`) y Cuentas por Cobrar.
- **Observaciones para reestructurar** (propuesta):
  - Pertenece al mismo flujo que Cuentas por Cobrar: un convenio nace de un adeudo. Candidata a pestaña "Convenios" dentro de una pantalla de cobranza.
  - Ocultar los botones sin permiso; permitir cancelar convenios Modo B desde la UI o quitar la ruta del servidor.
  - Reemplazar el selector de alumno por `StudentCombobox` (la nota de FASE-6 lo deja pendiente, `FASE-6:103-104`).
  - Confirmar con producto si el Modo B (plan sin adeudo previo) debe seguir existiendo.

---

#### Calendario Financiero (`client/src/pages/calendario-financiero.tsx`, 281 líneas)

- **Ruta(s)**: `/calendario-financiero` (super_admin `App.tsx:128`; resto `App.tsx:198`).
- **En menú lateral**: sí, con otro nombre: "Calendario Fiscal", sección "Contabilidad y riesgo" (`sidebar.tsx:266-274`). El permiso del menú es FISCAL.READ (super_admin, AG, AC, CG, auxiliar). La página usa CALENDAR.*, de modo que asistente y admisiones tienen CALENDAR.READ y pueden abrirla por URL sin verla en el menú.
- **Permiso de acceso real**: lectura CALENDAR.READ (`misc.ts:827-830`); crear y completar CALENDAR.CREATE (`misc.ts:841-846`, `:867-872`; AG, AC, CG, super_admin). El auxiliar ve "Agregar evento" y recibe 403.
- **Propósito**: agenda manual de fechas clave del campus (vencimientos, cierres fiscales, consejo, pagos a proveedores).
- **Estructura de la pantalla**: encabezado con botón y diálogo "Agregar evento" (`:97-163`); calendario mensual con navegación (`:167-217`); panel lateral "Próximos 30 días" (`:221-263`); leyenda de tipos (`:266-276`).
- **Funcionalidades**:

| Función | Dónde | Endpoint | Escritura/Lectura | Estado | Evidencia |
|---|---|---|---|---|---|
| Ver eventos en cuadrícula mensual | Calendario | GET `/api/calendario/eventos` | Lectura | funciona. Filtra `financial_events.campus_id` del token y valida campus-escuela; sin filtro `tenant_id` en la consulta | `calendario-financiero.tsx:52-54`, `:80-84`; `misc.ts:827-839` |
| Navegar entre meses | Flechas | (cliente) | Lectura | funciona | `:72-73`, `:171-174` |
| Crear evento | Botón "Agregar evento" o clic en un día (precarga la fecha) | POST `/api/calendario/eventos` | Escritura | funciona. Valida título y fecha; campus y escuela del token (el `campus_id` que envía el cliente se ignora) | `:56-65`, `:105-162`, `:190-196`; `misc.ts:841-865` |
| Marcar evento completado | Icono verde en "Próximos 30 días" | POST `/api/calendario/eventos/:id/completar` | Escritura | funciona. Filtra campus y escuela; 404 si no existe. Solo se puede completar desde el panel lateral | `:67-70`, `:254-257`; `misc.ts:867-889` |
| Próximos 30 días | Panel lateral | (cliente) | Lectura | funciona (hasta 8 eventos) | `:86-93`, `:225-263` |
| Editar o eliminar evento | (no existe) | (no existe) | n/a | no programado: no hay endpoint ni botón | `misc.ts:811-889` (solo GET, POST, completar) |
| Eventos automáticos (vencimientos de cargos, cierres SAT) | (no existe) | (no existe) | n/a | no programado: `financial_events` solo se escribe desde el POST manual | grep de `financial_events` en `server/` |

- **Componentes compartidos que usa**: solo UI genérica.
- **Solapes detectados**: no repite endpoints de otras vistas del grupo. Conceptualmente se cruza con la configuración de fechas de vencimiento (`/configuracion-pagos-completa`) y con la bandeja de acciones de seguimiento (módulo WORKFLOW, `/api/acciones`, `server/routes/acciones.ts:32`). [NO VERIFICADO] si el Centro de Comandos (`centro-comandos.tsx`) también muestra este calendario; el archivo contiene la palabra "calendario" pero no se leyó.
- **Observaciones para reestructurar** (propuesta):
  - Unificar el nombre ("Calendario Fiscal" en menú, "Calendario Financiero" en pantalla) y alinear el permiso del menú (FISCAL.READ) con el de la API (CALENDAR.READ).
  - Es una agenda aislada: sería más útil si mostrara vencimientos de cargos y fechas fiscales generadas por el sistema; hoy es una libreta manual. Candidata a vivir dentro de Fiscal y Contable o del Centro de Comandos.
  - Añadir editar y eliminar, o aceptar que es de solo alta.
  - Ocultar "Agregar evento" a roles sin CALENDAR.CREATE.

---

#### Sistema de Aprobaciones (`client/src/pages/aprobaciones.tsx`, 1036 líneas)

- **Ruta(s)**: `/aprobaciones` (super_admin `App.tsx:115`; resto `App.tsx:188`).
- **En menú lateral**: sí. "Aprobaciones", sección "Sistema" (`sidebar.tsx:219-227`, sección en `:602`), para SYSTEM.APPROVE: solo super_admin y AG. Los demás roles que podrían "hacer solicitudes" (AC, CG...) no tienen entrada de menú, pero pueden abrir la URL.
- **Permiso de acceso real**: ninguna de las lecturas del servidor usa un permiso: `/api/approvals/pending` devuelve lista vacía salvo AG y super_admin (`storage.ts:1076-1083`); `my-requests` filtra por usuario (`storage.ts:1165-1172`); `history` filtra por escuela y por usuario según rol (`notifications.ts:337-352`); la decisión exige que quien decide sea AG o super_admin de la misma escuela (`notifications.ts:508-545`, `storage.ts:1350-1366`).
- **Propósito**: bandeja del administrador para aprobar o rechazar solicitudes de cambios críticos (becas, precios, recargos, fechas, conceptos, cargos, pagos) hechas por otros roles.
- **Estructura de la pantalla**: encabezado; cuatro pestañas "Pendientes de Aprobación" (con contador), "Mis Solicitudes", "Historial Completo" (con búsqueda) y "Notificaciones" (con contador de no leídas) (`:346-806`); diálogo "Observaciones de la Solicitud" (`:808-956`); diálogo de decisión con notas (`:958-1034`).
- **Funcionalidades**:

| Función | Dónde | Endpoint | Escritura/Lectura | Estado | Evidencia |
|---|---|---|---|---|---|
| Solicitudes pendientes (actualiza cada 10 s) | Pestaña Pendientes | GET `/api/approvals/pending` | Lectura | funciona. Filtra `campus_id` del aprobador (super_admin ve todo), sin `tenant_id` | `aprobaciones.tsx:120-123`, `:376-511`; `storage.ts:1076-1117` |
| Aprobar o rechazar | Botones y diálogo | POST `/api/approvals/decision` | Escritura | funciona. Valida escuela, rol aprobador, que siga pendiente y ejecuta el cambio solicitado (10 tipos de acción); si falla, reabre la solicitud. El rechazo exige nota | `aprobaciones.tsx:144-172`, `:193-201`, `:1011-1013`; `notifications.ts:508-614`, `:699-` (casos `:727-850`) |
| Ver observaciones | Botón "Ver Observaciones" | (cliente) | Lectura | funciona. Muestra CURP del alumno si viene en `student_info` | `aprobaciones.tsx:808-956` (CURP `:866`) |
| Mis solicitudes | Pestaña | GET `/api/approvals/my-requests` | Lectura | funciona (filtra por usuario) | `:126-129`, `:513-563`; `notifications.ts:326-334` |
| Historial completo y búsqueda | Pestaña | GET `/api/approvals/history` | Lectura | funciona. super_admin ve todo; AG, su escuela; otros, solo las suyas; la búsqueda es de cliente. El historial no se refresca tras decidir (la mutación no invalida esa consulta, solo se refresca por el sondeo) | `:138-141`, `:295-331`, `:565-743`; `notifications.ts:337-352`; invalidaciones `:157-159` |
| Notificaciones y marcar leída (sondeo 5 s) | Pestaña | GET `/api/approvals/notifications`, POST `/api/approvals/notifications/:id/read` | Lectura/Escritura | funciona. Por destinatario | `:132-135`, `:175-185`, `:745-805`; `notifications.ts:644-673` |
| Crear solicitud de aprobación | (no existe en el cliente) | POST `/api/approvals/request` | Escritura | muerto en la UI: ninguna pantalla de `client/src` llama a `/api/approvals/request` ni a `check-required`; el servidor sí crea (`notifications.ts:422-505`) | grep de `api/approvals` en `client/src` (solo `aprobaciones.tsx` y `demo-aprobaciones.tsx`) |
| Logs de una solicitud | (sin UI) | GET `/api/approvals/logs/:approvalId` | Lectura | muerto en la UI | `notifications.ts:617-641` |

- **Componentes compartidos que usa**: solo UI genérica.
- **Solapes detectados**:
  - `demo-aprobaciones.tsx` consulta los mismos tres endpoints (`pending`, `my-requests`, `notifications`).
  - "Notificaciones" de esta pantalla es una bandeja propia, aparte del módulo `/notificaciones` y de las notificaciones de `Historial`.
  - El historial duplica en parte la auditoría (`/historial`, MODULES.SECURITY).
  - La condonación de planes de pago usa un flujo de autorización distinto (token de override, `planes-pago.tsx:188-213`) en lugar de este sistema de aprobaciones.
- **Observaciones para reestructurar** (propuesta):
  - El flujo de "solicitar" no tiene origen en el cliente: nada genera solicitudes salvo llamadas directas a la API. Hay que decidir si cada pantalla (becas, conceptos, cargos, pagos) debe invocar `/api/approvals/request` o si el sistema se retira; hoy es una bandeja que no recibe nada desde la UI.
  - Simplificar a dos pestañas (Pendientes e Historial) y llevar "Mis solicitudes" y notificaciones a la bandeja de notificaciones general.
  - Mostrar la entrada de menú también a quienes hacen solicitudes (o mover "Mis solicitudes" a su perfil).

---

#### Demo Aprobaciones (`client/src/pages/demo-aprobaciones.tsx`, 484 líneas)

- **Ruta(s)**: `/demo-aprobaciones` solo en el bloque del personal que no es super_admin (`App.tsx:189`). Super_admin no la tiene: cae en el comodín y ve el dashboard administrador (`App.tsx:135`).
- **En menú lateral**: no (no hay entrada en `sidebar.tsx`).
- **Permiso de acceso real**: ninguno en el cliente. Los tres endpoints que consulta son los de Aprobaciones.
- **Propósito**: maqueta de demostración del sistema de aprobaciones.
- **Estructura de la pantalla**: título "Demo Completo"; cuatro tarjetas (pendientes, mis solicitudes, notificaciones, "Usuarios Activos" fijo en 4); botones "Actualizar datos" y "Crear solicitud demo"; tres pestañas de solo lectura (`:225-482`).
- **Funcionalidades**:

| Función | Dónde | Endpoint | Escritura/Lectura | Estado | Evidencia |
|---|---|---|---|---|---|
| Cargar pendientes, mis solicitudes y notificaciones | Al abrir y "Actualizar datos" | GET `/api/approvals/pending`, `/my-requests`, `/notifications` con `fetch` sin encabezado `Authorization` | Lectura | parcial/probablemente roto: el servidor solo autentica con `Authorization: Bearer` (`server/routes/shared.ts:136-138`) y esta página no lo envía, de modo que la respuesta sería 401 con un objeto `{message}` que se guarda como si fuera lista (`.map` fallaría). [Deducido por lectura; no ejecutado] | `demo-aprobaciones.tsx:62-88`, `:75-77` |
| Aprobar/Rechazar | Botones en pendientes | ninguno | n/a | simulado: solo un aviso de éxito y recarga | `:176-187` |
| "Crear Solicitud Demo" | Botón | ninguno | n/a | simulado: elige un tipo al azar y muestra un aviso; no crea nada | `:190-211` |
| Tarjeta "Usuarios Activos" | Encabezado | ninguno | n/a | simulado: valor fijo 4 | `:278` |

- **Componentes compartidos que usa**: solo UI genérica.
- **Solapes detectados**: duplica Aprobaciones (misma lectura y misma presentación) pero sin decisiones reales.
- **Observaciones para reestructurar** (propuesta): código muerto para producción. Candidata a retirar junto con su ruta (`App.tsx:42`, `:189`); su única utilidad sería una guía de usuario, que no requiere llamadas a la API.

---

#### Componentes revisados (solo en lo que afecta al grupo)

- `client/src/components/cargos-paneles.tsx` (222 líneas): tres paneles de la pestaña Generar y Recargos de Cargos (detallados en la vista Cargos). Solo los importa `cargos.tsx:20`.
- `client/src/components/student-combobox.tsx` (94 líneas): selector de alumno con buscador sin acentos; lo usan Cargos (`:18`) y Caja (`caja-conciliacion.tsx:12`). Planes de Pago, Becas y Asignación de Precios siguen con `<Select>` simple (`FASE-6:103-104`).
- `client/src/components/credit-refunds-panel.tsx` (147 líneas), `stripe-review-card.tsx` (91 líneas) y `family-credit-card.tsx` (75 líneas): no los importa ninguna de las 7 vistas. Se usan en `excepciones-conciliacion.tsx:3-5` (los tres) y `admin-dashboard.tsx:2-3` (stripe y family). Endpoints: GET/POST `/api/admin/credit-refunds/*` (PAYMENTS.READ / PAYMENTS.PROCESS, `credit-refunds.ts:36-63`), POST `/api/conciliacion/excepciones/stripe/:id/resolver` (`stripe-review.ts:9`), POST `/api/admin/family-credits/*` (`family-credits.ts:10`). Pertenecen al grupo de Caja y conciliación, no al de cargos y cobro.
- `client/src/components/payment-modal.tsx` (28 líneas): código muerto. Ningún archivo lo importa (grep de `payment-modal` y `PaymentModal` en `client/src` solo devuelve el propio archivo). Envuelve `pages/checkout.tsx`, que tampoco tiene ruta en `App.tsx`.
- `client/src/components/sync-status-banner.tsx`: solo lo usa Cargos.

---

#### Resumen del grupo

**Totales aproximados**: 7 vistas documentadas, 74 funciones (Cargos 18, Pagos 10, Cuentas por Cobrar 18, Planes de Pago 10, Calendario 7, Aprobaciones 7, Demo 4), de las cuales unas 17 son simuladas o solo con datos fijos y 8 están sin consumidor o inalcanzables.

**Tamaño de cada vista (líneas)**: Cuentas por Cobrar 2073, Aprobaciones 1036, Pagos 946, Planes de Pago 821, Cargos 760 (más 222 de `cargos-paneles`), Demo Aprobaciones 484, Calendario 281.

**Funciones duplicadas dentro del grupo**
1. Emisión por concepto: modal "Generar Cargos" y tarjeta "Generar por concepto" de la pestaña Generar, mismo estado y misma llamada (`cargos.tsx:429-492` vs `:582-639`).
2. Cargo extraordinario: pestaña y modal de Cargos con el mismo estado (`cargos.tsx:496-559` vs `:711-757`).
3. Cobro manual de efectivo: Planes de Pago ("Marcar pagada", `planes-pago.tsx:116-124`) y Caja usan la misma función de servidor; Cuentas por Cobrar manda a Pagos, que ya no cobra.
4. Aprobaciones y Demo Aprobaciones leen los mismos tres endpoints.
5. Dos rutas de servidor para listar planes (`/api/planes-pago` y `/api/planes-pago/:campusId`).
6. Tres definiciones de moroso: Cargos > morosos, estado MOROSO de Cuentas por Cobrar y semáforo de Riesgo.
7. Lectura de cartera duplicada: `/api/accounts-receivable` (todos los cargos con saldo), `/api/receivables` (sin consumidor), `/api/admin/charges` y `/api/admin/cargos/resumen`.

**Funciones duplicadas con otros grupos**
- Desde catálogo: Cargos (`/api/charges/generate` con `product_id`) y Asignación de Precios (`/api/admin/cargos/desde-catalogo`).
- Reportes simulados de Cuentas por Cobrar ("Antigüedad de Saldos", "Cartera Vencida", "Análisis de Morosidad", "Reporte Ejecutivo") frente a Antigüedad de Saldos (`/api/reportes/antiguedad-saldos`), Reporte de Cobranza (`/api/reportes/cobranza`), Riesgo (`/api/reportes/riesgo`) y Consejo.
- Exportar de Cargos y el reporte de cobranza de Reportes (misma API `/api/reportes/cobranza/exportar`).
- Pagos vs Caja: recibo fiscal HTML generado en el cliente en ambas (`pagos.tsx:177-499` y `caja-conciliacion.tsx:226-513`), pestaña "Conciliación" de Pagos frente a Caja y Conciliación y a Excepciones bancarias, y pagos en efectivo del día (`/api/caja/pagos-efectivo`).
- Recargos: recargo fijo 5% al emitir (`guardian.ts:843-845`) frente a reglas configurables de recargo (Configuración de Pagos) y al botón de aplicar recargos (`surcharge-accrual.ts`).
- Notificaciones: la pestaña Notificaciones de Aprobaciones frente al módulo `/notificaciones`; los recordatorios de Cuentas por Cobrar frente al envío de correos (`email-notifications.ts`). [NO VERIFICADO] la relación exacta con el módulo de notificaciones; solo se comprobó que los recordatorios no envían nada por sí mismos.
- Calendario: se cruza con fechas de vencimiento (Configuración de Pagos) y con la bandeja `/api/acciones`.

**Código muerto o inalcanzable hallado**
- `client/src/components/payment-modal.tsx` (nadie lo importa) y `client/src/pages/checkout.tsx` sin ruta.
- `demo-aprobaciones.tsx` completo (sin menú, sin ruta para super_admin, aparentemente sin autenticación en sus llamadas).
- Pagos: KPIs, gráficas y pestaña Conciliación con cifras fijas; comprobante fiscal simulado; rama `userRole !== 'contador'` (rol inexistente); `origen` fijo "Portal Padres".
- Cuentas por Cobrar: pestaña Reportes y botones TXT/CSV/PDF simulados; "Reporte de Gestión" simulado; filtros de fecha y "Formato" sin efecto; diálogo "Iniciar cobranza" con filtro `"Vencido"` que nunca coincide; tres selectores de cuenta mal conectados (`:1355-1358`, `:1427-1430`, `:1515-1518`).
- Endpoints del servidor sin consumidor en el cliente: `POST /api/admin/cargos/extraordinario`, `POST /api/approvals/request`, `POST /api/approvals/check-required`, `GET /api/approvals/logs/:id`, `GET /api/receivables`, `GET /api/planes-pago/:campusId`, `POST /api/planes-pago/cuotas/:cuotaId/pagar` (410), `POST /api/payments/manual` (según `FASE-6:54`).
- Cargos: opción "Exportar CSV" que exporta Excel; consulta a `/api/concepts` redundante.
- Calendario: sin edición ni eliminación; sin eventos automáticos.

**Hallazgos de coherencia entre menú, permisos y servidor** (relevantes para reordenar)
- Admisiones ve "Pagos de Inscripciones" en el menú pero no tiene PAYMENTS.READ (`sidebar.tsx:301-319`, `permissions.ts:325-343`).
- El menú del Calendario usa FISCAL.READ y la API CALENDAR.READ.
- Pantallas de escritura abiertas a roles de solo lectura (CG y auxiliar en Cargos, Planes de Pago y Seguimiento; auxiliar en Exportar).
- `/api/accounts-receivable`, `/api/payments`, `/api/planes-pago`, `/api/calendario/eventos`, `/api/admin/cargos/morosos`, `/api/admin/cargos/estadisticas` y `/api/approvals/pending` filtran por `campus_id` del token y no por `tenant_id` en la consulta (el campus pertenece a una escuela; la defensa por escuela depende de que el `campus_id` del JWT sea correcto). `/api/admin/charges`, `/api/admin/students`, `/api/receivables/*`, `/api/charges/generate` y `/api/approvals/decision` sí filtran o validan por escuela.

**No verificado**
- Nada se ejecutó en navegador ni contra base de datos: los estados "funciona" son por lectura de código.
- Que algún proceso (job, trigger) cambie `charges.estado` a `vencido` (afecta el filtro "Vencidos" de Cargos).
- Si `demo-aprobaciones.tsx` falla en tiempo de ejecución sin token (deducido).
- Que el Centro de Comandos muestre el calendario financiero.
- Que `METODOS_PAGO_MANUAL` incluya `transferencia` (lo dice `docs/FASE-6-CARGOS-Y-PAGOS.md:61`; no se abrió `server/lib/cash-payment.ts`).
- El comportamiento exacto de `applyMonthlySurcharges` (solo se leyó su cabecera).

### G3 - Caja, conciliación bancaria, fiscal y auditoría

Alcance: `caja-conciliacion.tsx`, `excepciones-conciliacion.tsx`, `fiscal-contable.tsx`, `centro-comandos.tsx`, `historial.tsx` (todas en `client/src/pages/`).
Método: lectura completa de cada archivo y de los handlers de servidor que consume. No se ejecutó código, pruebas, servidor ni base de datos; "funciona" significa "conectado a un endpoint real cuyo código se leyó", no "probado en ejecución".

Convenciones de ruta de archivo en las citas:
- `CC` = `client/src/pages/caja-conciliacion.tsx`; `EX` = `client/src/pages/excepciones-conciliacion.tsx`; `FC` = `client/src/pages/fiscal-contable.tsx`; `CO` = `client/src/pages/centro-comandos.tsx`; `HI` = `client/src/pages/historial.tsx`.
- `conc` = `server/routes/conciliacion.ts`; `fisc` = `server/routes/fiscal.ts`; `misc` = `server/routes/misc.ts`; `pay` = `server/routes/payments.ts`; `perm` = `shared/permissions.ts`; `side` = `client/src/components/layout/sidebar.tsx`; `app` = `client/src/App.tsx`.

Hechos transversales que aplican a las cinco vistas (verificados):
- No hay guarda de permiso por ruta en el cliente: `app:91-143` (super_admin) y `app:150-210` (resto) declaran `<Route>` sin envoltorio de permiso. El único filtro del cliente es el menú lateral (`side:333-342`, `hasPermission(userRole, module, action)`). Un rol sin permiso que escriba la URL carga la pantalla y recibe 403 de los endpoints. El rol `admisiones` usa un menú fijo de 6 rutas (`side:296-331`) que no incluye ninguna de estas cinco.
- `hasPermission` devuelve `true` siempre para `super_admin` (`perm:416`). El servidor usa `hasPermissionForUser` (`server/routes/shared.ts:318-330`), que además acepta `custom_permissions` por usuario.
- El `queryFn` por omisión del cliente solo usa `queryKey[0]` como URL (`client/src/lib/queryClient.ts:84`: `fetch(queryKey[0])`). Todo lo que se agrega al `queryKey` después del primer elemento (campusId, periodo) es solo llave de caché; no viaja al servidor.
- `DataReadBoundary` envuelve todas las rutas (`app:99`, `app:163`) y oculta el contenido con un aviso de error cuando fallan consultas de `/api/dashboard/comandos`, `/api/admin/dashboard`, `/api/caja/*`, `/api/fiscal*` (`client/src/components/data-read-boundary.tsx:6-17,36-50`).
- Permisos por rol relevantes (de `perm`): RECEIVABLES.READ lo tienen administrador_general (187), administrador_campus (230), contador_general (278), auxiliar_contable (307). FISCAL.READ: 192, 250, 283, 309. FISCAL.CONFIGURE: 193, 251, 284 (no auxiliar_contable). PAYMENTS.PROCESS: 169, 229, 277 (auxiliar_contable solo READ, 306). FINANCIAL.READ: 181, 249, 281 (no auxiliar_contable). SECURITY.READ: 198, 248, 285 (no auxiliar_contable). REPORTS.EXPORT: 179, 244, 280 (no auxiliar_contable). Rangos de rol: administrador_general 150-212, administrador_campus 213-267, contador_general 268-297, auxiliar_contable 298-321.

---

#### Caja y Conciliación (`client/src/pages/caja-conciliacion.tsx`, 1962 líneas)
- **Ruta(s)**: `/caja-conciliacion` en bloque super_admin (`app:117`) y en bloque general (`app:183`). Sin alias ni redirecciones. Enlazada desde `pagos.tsx:551` ("Cobrar en Caja"), `pagos.tsx:847` ("Ir a Caja y Conciliación") y desde `centro-comandos.tsx:101,143`.
- **En menú lateral**: sí. Etiqueta "Caja y Conciliación", sección "Financiero" (`side:107-115`). Visible con RECEIVABLES.READ: super_admin, administrador_general, administrador_campus, contador_general, auxiliar_contable. No para asistente ni admisiones.
- **Permiso de acceso real**: el menú pide RECEIVABLES.READ (`side:113-114`), pero los endpoints de la pantalla piden PAYMENTS.READ/PROCESS (tabla de funciones). Incongruencia: asistente tiene PAYMENTS.READ pero no RECEIVABLES.READ (no ve el menú; si escribe la URL puede leer movimientos y cierres). auxiliar_contable ve el menú y la pantalla, pero solo tiene PAYMENTS.READ: los botones de cobrar, registrar transferencia, importar y cerrar caja devolverán 403. Además dos endpoints (ejecutar-conciliación y auto-match) y el resolver de excepciones no usan permisos sino una lista de nombres de rol (ver abajo).
- **Propósito**: caja del día en un solo lugar: cobro en efectivo con recibo, captura manual de transferencias, importación de movimientos bancarios (CSV pegado y PDF/XML de BBVA/Santander), conciliación automática contra cargos pendientes y corte diario de caja.
- **Estructura de la pantalla** (`CC:1721-1960`):
  1. Encabezado "Caja y Conciliación" con indicador fijo "Sistema Activo" (`CC:1732-1750`; texto estático, no refleja ningún estado).
  2. Cuatro tarjetas KPI (`CC:1753-1825`): Efectivo del día, Transferencias, Por conciliar, Total del día.
  3. `Tabs` controlado por `activeTab` (`CC:75,1827`) con 5 pestañas (`CC:1830-1849`):
     - `efectivo` "Registro de Pagos Manual" -> componente interno `PagoEfectivo` (`CC:201-826`), montado vía envoltorio estable (`CC:832-834`).
     - `bancarios` "Control bancario" -> `PagosBancarios` (`CC:837-992`).
     - `conciliacion` "Conciliación automática" -> `ConciliacionAutomatica` (`CC:1488-1719`): 4 KPI, tarjeta de acciones, tarjeta de cierre de caja.
     - `spei-importar` "Importar SPEI" -> `ImportadorSPEI` (`CC:995-1199`): 3 KPI, pegado de CSV, vista previa, historial importado.
     - `archivo-bancario` "Estado de cuenta" -> `ImportadorEstadoCuenta` (`CC:1202-1485`): selector de banco, archivo, vista previa, confirmación en diálogo.
  4. Diálogo "Opciones de Recibo Fiscal" (`CC:1876-1960`) con iframe de vista previa y 4 acciones.
- **Funcionalidades**:

| Función | Dónde (pestaña/botón) | Endpoint (método y ruta) | Escritura o lectura | Estado | Evidencia archivo:línea |
|---|---|---|---|---|---|
| KPI "Efectivo del día" | Tarjeta del encabezado | GET `/api/caja/pagos-efectivo?fecha=hoy` (suma en cliente) | Lectura | Funciona. Filtra tenant y campus del JWT, solo `metodo='efectivo'` y `estado='exitoso'` | CC:91-94,99-102,1753-1771; conc:826-860 (permiso PAYMENTS.READ en 827-829; WHERE tenant+campus en 836-852) |
| KPI "Transferencias" y "Por conciliar" | Tarjetas del encabezado | GET `/api/caja/estadisticas-conciliacion` | Lectura | Funciona, pero la cifra es acumulada de toda la historia del campus (sin filtro de fecha) y se etiqueta junto a "Efectivo del día". Ver Observaciones | CC:95-98,103,1773-1807; conc:940-962 (sin fecha, sin tenant; solo `campus_id=$1`) |
| KPI "Total del día" | Tarjeta del encabezado | (suma en cliente: efectivo de hoy + monto total bancario histórico) | Lectura | Parcial / engañoso: mezcla un valor del día con uno histórico | CC:1809-1824 con CC:99-103 |
| Cargar alumnos y cargos pendientes para el combo | Pestaña Efectivo | GET `/api/payments/manual-options` | Lectura | Funciona. PAYMENTS.PROCESS; filtra campus y tenant | CC:203-206; pay:28-60 (guarda 31-33; WHERE 53-58 con `campus_id` y `tenant_id`) |
| Registrar cobro en efectivo (con pago parcial y cambio) | Pestaña Efectivo, botón "Registrar pago y emitir recibo" | POST `/api/caja/pago-efectivo` | Escritura | Funciona. PAYMENTS.PROCESS; campus y tenant del JWT; llave de idempotencia; bloqueo si el día ya está cerrado; auditoría `charge.status_changed` fuera de la transacción | CC:607-633,635-693,784-791; conc:654-823 (guarda 657-659; idempotencia 668-707; candado y corte 744-756; audit 774-796) |
| Pagos en efectivo del día (lista) | Pestaña Efectivo, tarjeta inferior | GET `/api/caja/pagos-efectivo?fecha=` | Lectura | Funciona (misma ruta del KPI de efectivo) | CC:207-210,795-823; conc:826-860 |
| Generar recibo/comprobante de pago | Se abre solo tras un cobro exitoso | Ninguno (HTML armado en el cliente) | Lectura (solo cliente) | Parcial. El folio es `REC-` + últimos 8 dígitos de `Date.now()` (no consecutivo, no se guarda en BD); el monto "en letra" por `convertirNumeroALetras` solo escribe dígitos y "MIL"/"MILLONES", no es una conversión real; el texto aclara que no sustituye un CFDI | CC:226-514 (folio 235-237; fiscal-info 483-487), CC:599-605 |
| Descargar recibo como PNG | Diálogo de recibo | Ninguno (`html2canvas` dinámico) | Lectura (cliente) | Funciona en cliente (no verificado en navegador) | CC:173-184,1892-1898 |
| Descargar HTML e imprimir | Diálogo de recibo | Ninguno | Lectura (cliente) | Funciona en cliente | CC:1900-1929 |
| "Enviar por Email" | Diálogo de recibo | Ninguno (`mailto:` sin destinatario ni adjunto) | Lectura (cliente) | Parcial: abre el cliente de correo con asunto y cuerpo genéricos; no adjunta ni envía el recibo | CC:185-189,1931-1938 |
| "Compartir por WhatsApp" | Diálogo de recibo | Ninguno (`wa.me/?text=`) | Lectura (cliente) | Parcial: solo texto "Recibo de pago - Edupay"; no incluye el recibo | CC:190-193,1940-1947 |
| Registrar transferencia manual | Pestaña Control bancario, botón "Registrar transferencia manual" | POST `/api/caja/transferencia-manual` | Escritura | Funciona. PAYMENTS.PROCESS; exige tenant en sesión; validación de monto/fecha/tipo; índice único anti-duplicado (409); crea acción de seguimiento y audit `BANK_TRANSACTION_MANUAL`. El cliente siempre manda `tipo:"credito"` y no envía CLABE ni nombre del ordenante | CC:849-883,940-956; conc:879-937 (guarda en 882-885; INSERT 895; 409 en 932) |
| Movimientos bancarios recientes | Pestaña Control bancario, tarjeta inferior | GET `/api/caja/movimientos-banco` | Lectura | Funciona. PAYMENTS.READ; `LIMIT 100`; filtra solo `campus_id` | CC:838-840,960-989; conc:864-876 |
| KPI de conciliación (monto, conciliados, pendientes, monto pendiente) | Pestaña Conciliación, 4 tarjetas | GET `/api/caja/estadisticas-conciliacion` | Lectura | Funciona (misma consulta que el encabezado; duplica 2 de las 4 cifras) | CC:1493-1495,1567-1607; conc:940-962 |
| Ejecutar conciliación automática | Pestaña Conciliación, botón "Ejecutar conciliación" | POST `/api/caja/ejecutar-conciliacion` | Escritura | Funciona en servidor (scoring monto 70 + CLABE 20 + nombre 15; score 100 y 90-99 se aplican solos; 70-89 solo se devuelven como sugerencia). El cliente ignora el resultado (ni conteos ni sugerencias) y su `invalidateQueries` usa la llave `["/api/caja"]` que no coincide por prefijo con ninguna llave de esta pantalla | CC:1501-1519,1625-1633; conc:965-1049 (guarda por NOMBRE de rol en 970-971; sugerencias 1031-1043); semántica de invalidación de TanStack Query, no ejecutada |
| Botón "Importar estado de cuenta" (de la pestaña Conciliación) | Pestaña Conciliación | Ninguno (cambia de pestaña) | Navegación | Parcial: navega a `spei-importar` (CSV), no a `archivo-bancario` (PDF/XML), a pesar de la etiqueta | CC:1634-1637 vs pestañas CC:1842-1849 |
| Consultar cierre de caja del día | Pestaña Conciliación, tarjeta "Cierre de caja diario" | GET `/api/caja/cierre-dia?fecha=` | Lectura | Funciona. PAYMENTS.READ; filtra campus y tenant | CC:1496-1499,1651-1660; conc:1089-1117 |
| Cerrar caja del día | Pestaña Conciliación, botón "Cerrar caja del día" | POST `/api/caja/cerrar-dia` | Escritura | Funciona. PAYMENTS.PROCESS; fecha no futura; un cierre único por día (restricción de BD); "ingresos bancarios" del cierre salen de `payments` con método distinto de efectivo, no de `bank_transactions` | CC:1521-1562,1700-1709; conc:1119-1262 (resumen de pagos 1166-1175, solo `s.campus_id`) |
| "Generar reporte" (cierre) | Pestaña Conciliación, junto al botón de cierre | Ninguno | Ninguna | Placeholder: botón sin `onClick` | CC:1710-1713 |
| Analizar CSV SPEI pegado | Pestaña Importar SPEI, "Analizar CSV" | Ninguno (parseo en cliente: separa por coma, sin soporte de comillas con comas) | Lectura (cliente) | Funciona con formato fijo `fecha,descripcion,monto,referencia,nombre,clabe` | CC:1044-1065,1107-1117 |
| Importar transacciones CSV seleccionadas | Pestaña Importar SPEI, "Importar N transacciones" | POST `/api/conciliacion/importar` | Escritura | Funciona. PAYMENTS.PROCESS; tenant requerido; dedup por referencia; transacción con SAVEPOINT por fila. El cliente no usa el modo `dry_run` que el endpoint sí admite | CC:1007-1023,1069-1072,1118-1122; conc:1309-1440 (guarda 1317-1323; dry_run 1330-1334) |
| Auto-conciliar pendientes | Pestaña Importar SPEI, botón "Auto-conciliar N pendientes" (solo si hay pendientes) | POST `/api/conciliacion/auto-match/:campusId` | Escritura | Funciona. Mismo algoritmo copiado que `ejecutar-conciliacion`. El `campusId` sale de `currentUser.campus_id \|\| 1`; el servidor valida tenant/campus con `checkCampusAccess` y la lista de roles | CC:996-997,1025-1042,1100-1105; conc:1627-1715 (roles 1634-1635; checkCampusAccess 1632) |
| KPI del banco + historial de transacciones importadas | Pestaña Importar SPEI | GET `/api/conciliacion/transacciones` (la llave lleva `campusId` pero no se envía) | Lectura | Funciona. PAYMENTS.READ; `LIMIT 200`; solo campus. Muestra hasta 50 filas. El estado `no_identificado` se pinta ("Sin match") pero ningún código de servidor lo asigna | CC:1003-1005,1074-1091,1165-1196; conc:1272-1282; grep `no_identificado` solo aparece en CC:1186-1187 |
| Analizar archivo de estado de cuenta (BBVA PDF / Santander XML) | Pestaña Estado de cuenta, "Analizar archivo" | POST `/api/conciliacion/importar-pdf?banco=&dry_run=true` (multipart, campo `pdf`) | Lectura (dry run, ROLLBACK) | Funciona. PAYMENTS.PROCESS; devuelve `preview_token` JWT atado a usuario, campus, tenant, banco y SHA-256 del archivo | CC:1226-1279,1436-1448; conc:1454-1520 (guarda 1470-1475; token emitido en 1558) |
| Confirmar importación del estado de cuenta | Pestaña Estado de cuenta, "Confirmar importación" y diálogo | POST `/api/conciliacion/importar-pdf?dry_run=false` (con `preview_token`) | Escritura | Funciona. Exige vista previa vigente del mismo archivo (409 si no) | CC:1281-1302,1372-1384,1459-1480; conc:1494-1515 (verificación del token), 1558 (emisión) |
| Compartir/seleccionar banco y formato | Pestaña Estado de cuenta | Ninguno | Cliente | Funciona: BBVA `.pdf`, Santander `.xml` | CC:1210-1212,1404-1425 |

- **Componentes compartidos que usa**: `StudentCombobox` (`CC:12,710`), `Dialog`, `Tabs`, `Card`, `Badge`, `useInstitution` (logo y nombre para el recibo), `html2canvas` (carga dinámica), utilidades `schoolDate`/`SCHOOL_TIME_ZONE` de `@shared/school-date`. Sin componentes propios de la app compartidos con otras vistas del grupo.
- **Solapes detectados**:
  - Ejecutar conciliación automática en dos botones y dos endpoints con código duplicado: `POST /api/caja/ejecutar-conciliacion` (`conc:965-1049`, pestaña Conciliación) y `POST /api/conciliacion/auto-match/:campusId` (`conc:1627-1715`, pestaña Importar SPEI). Mismo SELECT de pendientes, mismo `_cargarContextoScoring`, mismo ciclo y mismos umbrales.
  - Mismas cifras de `estadisticas-conciliacion` en tres lugares de la misma pantalla: encabezado (`CC:1753-1807`), pestaña Conciliación (`CC:1567-1607`), y una tercera fuente distinta en la pestaña Importar SPEI (KPI calculados en cliente desde `/api/conciliacion/transacciones`, tope 200 filas, `CC:1074-1091`). Esas tres pueden no coincidir.
  - Dos listados del mismo `SELECT * FROM bank_transactions WHERE campus_id=$1`: "Movimientos bancarios recientes" (`conc:864-876`, límite 100) y "Historial de transacciones importadas" (`conc:1272-1282`, límite 200).
  - Alta de movimientos bancarios por tres caminos distintos: manual (`/api/caja/transferencia-manual`), CSV pegado (`/api/conciliacion/importar`) y archivo del banco (`/api/conciliacion/importar-pdf`). Distinguir esas tres entradas en tres pestañas es defendible, pero comparten destino (`bank_transactions`) y tienen botones/KPI repetidos.
  - Los movimientos que la conciliación no resuelve se trabajan en `excepciones-conciliacion.tsx` (otra pantalla del mismo flujo): el ciclo importar, conciliar y resolver excepciones queda partido en dos rutas del menú.
  - Cobro en efectivo: `pagos.tsx:544` dice explícitamente "El cobro en efectivo se registra en Caja", por lo que no hay segundo formulario de cobro (sin duplicado funcional); solo un enlace.
  - Cierre de caja y cobro: no existe en otra vista del grupo; no hay duplicado.
- **Observaciones para reestructurar** (propuesta, no hecho):
  - Tres funciones de un mismo flujo viven en pestañas distintas: "Ejecutar conciliación" (Conciliación) y "Auto-conciliar" (Importar SPEI). Unificar en una sola acción y un solo endpoint; retirar el otro handler del servidor.
  - Las dos pestañas de importación (CSV y archivo del banco) podrían ser una sola "Importar movimientos bancarios" con selector de formato (CSV / BBVA PDF / Santander XML) y el mismo flujo vista previa y confirmación (hoy el CSV no tiene dry run en la interfaz).
  - La pestaña "Control bancario" combina captura manual con listado; el listado duplica el historial de la pestaña SPEI. Un único listado de movimientos con filtro de estado serviría a las dos.
  - Separar el cierre de caja (efectivo del día) de la conciliación bancaria: son procesos distintos (el cierre usa `payments`, la conciliación usa `bank_transactions`) que hoy comparten pestaña y KPI.
  - Corregir la cifra "Transferencias" y "Total del día" del encabezado: son acumulados históricos del campus, no del día (conc:940-962 no filtra fecha).
  - El botón "Generar reporte" no hace nada; quitarlo o conectarlo.
  - El botón "Importar estado de cuenta" debería llevar a la pestaña `archivo-bancario`.
  - Código muerto interno: `generatePDFFromHTML` y `shareReceipt` están definidos dos veces; las copias de dentro de `PagoEfectivo` (`CC:516-597`) no se usan (el diálogo usa las de `CC:150-198`, ver llamadas en `CC:1893,1932,1941`).
  - Defectos de servidor que afectan a esta pantalla: `ejecutar-conciliacion` y `auto-match` solo permiten los nombres de rol `administrador_general`, `administrador_campus`, `super_admin`, `caja`, `auxiliar_caja` (`conc:970,1634`). `caja` y `auxiliar_caja` no existen en el tipo `UserRole` (`perm:6`), y `contador_general` (que sí tiene PAYMENTS.PROCESS y ve la pantalla) recibe 403. [NO VERIFICADO] si existen usuarios con esos dos nombres de rol en datos.
  - Lecturas de caja (`movimientos-banco`, `estadisticas`, `transacciones`) filtran solo `campus_id` sin `tenant_id` explícito (conc:870,944-947,1279). El campus pertenece a un tenant, así que el riesgo depende de que `campus_id` del JWT sea correcto; conviene agregar `tenant_id` por consistencia con `cierre-dia` y `pagos-efectivo`.

---

#### Excepciones bancarias (`client/src/pages/excepciones-conciliacion.tsx`, 446 líneas)
- **Ruta(s)**: `/excepciones-conciliacion` en bloque super_admin (`app:134`) y general (`app:202`). Se enlaza desde `admin-dashboard.tsx:389,564,590,596,620,633`. Sin alias.
- **En menú lateral**: sí. "Excepciones bancarias", sección "Financiero", con insignia numérica de pendientes (`side:116-125`; conteo en `side:17-38` desde `GET /api/conciliacion/excepciones/count`). Visible con RECEIVABLES.READ (mismos 5 roles que Caja).
- **Permiso de acceso real**: servidor, listar y contar: PAYMENTS.READ y además RECEIVABLES.READ (excepto super_admin) (`conc:1765-1776`, `conc:1796-1807`). Resolver una transacción bancaria: lista de nombres de rol `administrador_general`, `administrador_campus`, `super_admin`, `caja`, `auxiliar_caja` (`conc:1863-1866`), no un permiso. Cliente: sin guarda (`EX:55-58`); el panel de devoluciones solo se pinta para `super_admin` y `administrador_general` (`EX:183`), que coincide con `canRefund` (`server/lib/credit-refund-policy.ts:6-8`).
- **Propósito**: bandeja de trabajo para lo que la conciliación no pudo cerrar: movimientos bancarios sin identificar, cobros Stripe por revisar, saldos a favor por aplicar o asignar y devoluciones con incidencia.
- **Estructura de la pantalla** (`EX:167-444`): encabezado con botón "Actualizar"; panel `CreditRefundsPanel` solo para super_admin/administrador_general (`EX:183`); 3 KPI (pendientes, monto sin identificar, días promedio, `EX:185-211`); tarjeta "Transacciones sin identificar" con buscador y lista heterogénea (cuatro tipos de tarjeta, `EX:247-291`); diálogo "Resolver excepción" (`EX:298-443`).
- **Funcionalidades**:

| Función | Dónde (pestaña/botón) | Endpoint (método y ruta) | Escritura o lectura | Estado | Evidencia archivo:línea |
|---|---|---|---|---|---|
| Listar excepciones y cargos disponibles | Carga de la pantalla / "Actualizar" | GET `/api/conciliacion/excepciones` | Lectura | Funciona. PAYMENTS.READ + RECEIVABLES.READ; filtra `campus_id` y `tenant_id`; mezcla 4 orígenes: movimiento bancario pendiente, Stripe por revisar, saldo a favor familiar y devolución con incidencia. `cargos_disponibles` trae TODOS los cargos pendientes del campus (no solo del alumno posible) | EX:73-83; conc:1796-1850 (consulta 1810-1818; cargos 1820-1832; mezcla 1834-1836) |
| KPI: pendientes, monto sin identificar, días promedio | Tarjetas superiores | (de la misma consulta) | Lectura | Funciona. El monto suma `monto_centavos` de todos los orígenes, incluidos saldos a favor y Stripe, no solo bancarios; la etiqueta "Monto sin identificar" es imprecisa | EX:96-101,185-211 |
| Búsqueda local | Campo "Buscar por referencia, nombre" | Ninguno (filtro en cliente) | Lectura | Funciona; solo mira descripcion, referencia y nombre_ordenante | EX:85-93,221-229 |
| Aplicar un movimiento a un cargo | Botón "Resolver" en tarjeta bancaria, acción "Aplicar a un cargo existente" | POST `/api/conciliacion/excepciones/:id/resolver` (`accion:"aplicar"`, `charge_id`) | Escritura | Funciona. Transacción con `FOR UPDATE`, valida que el monto del banco coincida con el neto del cargo (+-$1.00) o responde 422; crea pago, aplicación y cierra cargo; audit `resolver_excepcion_manual`. El botón no se bloquea si falta elegir cargo (el servidor responde 400) | EX:104-117,130-145,342-347,379-401,424-439; conc:1853-2090 (roles 1863-1866; 422 en 1921; audit 1969) |
| Descartar un movimiento (no escolar) | Mismo diálogo, acción "Descartar (no escolar)" con motivo obligatorio | POST `/api/conciliacion/excepciones/:id/resolver` (`accion:"descartar"`) | Escritura | Funciona. Marca `estado_conciliacion='ignorado'`; audit `descartar_excepcion` | EX:152-157,348-376; conc:2030-2085 (audit en 2057) |
| Resolver Stripe "resuelto fuera del sistema" / "registrar como saldo a favor" | Tarjeta `StripeReviewCard` (doble confirmación) | POST `/api/conciliacion/excepciones/stripe/:id/resolver` | Escritura | Funciona. PAYMENTS.PROCESS; filtra tenant y campus (vía cargo); audit `STRIPE_REVIEW_RESOLVED_MANUAL` | EX:254-255; `client/src/components/stripe-review-card.tsx:32-52,62-65`; `server/routes/stripe-review.ts:9-79` |
| Aplicar saldo a favor propuesto a un cargo | Tarjeta `FamilyCreditCard` (origen `family_credit`) | POST `/api/admin/family-credits/aplicar-propuesta` | Escritura | Funciona. PAYMENTS.PROCESS | EX:247-248; `family-credit-card.tsx:31-38,66-73`; `server/routes/family-credits.ts:9-33` |
| Asignar un saldo a favor huérfano a una familia | Tarjeta `FamilyCreditCard` (origen `orphan_credit`) | POST `/api/admin/family-credits/asignar-familia` | Escritura | Funciona. PAYMENTS.PROCESS, motivo obligatorio | `family-credit-card.tsx:34,55-65`; `family-credits.ts:15-21` |
| Devolución con incidencia (solo enlace) | Tarjeta de origen `credit_refund` | Ninguno (ancla `#devoluciones`) | Navegación | Parcial: el ancla apunta al panel de devoluciones, que solo se pinta para super_admin y administrador_general; para otro rol que vea una excepción así, el enlace no lleva a nada | EX:249-253,183; `credit-refunds-panel.tsx:94` |
| Panel de devoluciones de saldo a favor (listar créditos y devoluciones, opciones, preparar, confirmar con TOTP, reintentar) | `CreditRefundsPanel` arriba de los KPI | GET `/api/admin/credit-refunds`; GET `/api/admin/credit-refunds/:creditId/opciones`; POST `/api/admin/credit-refunds/preparar`, `/confirmar`, `/reintentar` | Lectura y escritura | Funciona. Rol limitado a administrador_general/super_admin y PAYMENTS.PROCESS; confirmar y reintentar exigen TOTP; filtra tenant y campus | EX:183; `credit-refunds-panel.tsx:20-29,47-50,58-92,111-116,119-145`; `server/routes/credit-refunds.ts:36-79`; `server/lib/credit-refund-policy.ts:6-8` |
| Insignia de conteo en el menú | Menú lateral | GET `/api/conciliacion/excepciones/count` | Lectura | Funciona. Se refresca por evento `exceptions-updated`, que lo emiten las tarjetas Stripe, saldo a favor y panel de devoluciones, pero NO el flujo de resolver/descartar movimientos bancarios de esta pantalla ni el descarte del dashboard | `side:17-38`; grep `exceptions-updated`: solo `credit-refunds-panel.tsx:87`, `family-credit-card.tsx:44`, `stripe-review-card.tsx:48`; `EX:118-124` no lo emite |

- **Componentes compartidos que usa**: `StripeReviewCard` (`client/src/components/stripe-review-card.tsx`), `FamilyCreditCard` (`family-credit-card.tsx`), `CreditRefundsPanel` (`credit-refunds-panel.tsx`). Las dos primeras también se renderizan dentro de `admin-dashboard.tsx:576-591`, y `useAuth`.
- **Solapes detectados**:
  - `admin-dashboard.tsx` repite la bandeja: consulta la misma ruta (`admin-dashboard.tsx:166-175`, `GET /api/conciliacion/excepciones`), lista hasta 8 excepciones (`admin-dashboard.tsx:~571-636`), y trae su propio diálogo de descarte que llama al mismo `POST /api/conciliacion/excepciones/:id/resolver` con `accion:"descartar"` (`admin-dashboard.tsx:179-205`). El botón "Aplicar" de ese widget solo navega a `/excepciones-conciliacion` (`admin-dashboard.tsx:~620`).
  - Contador de excepciones: insignia del menú (`side:25`), KPI de esta pantalla (`EX:189`), `excCount` del dashboard (`admin-dashboard.tsx:210`) y tarjeta de alertas del dashboard (`admin-dashboard.tsx:~389`): cuatro presentaciones del mismo dato.
  - Flujo con `caja-conciliacion.tsx`: `ejecutar-conciliacion`/`auto-match` dejan sin tocar los movimientos de score menor a 70 (y devuelven, sin que la interfaz los muestre, las sugerencias de 70 a 89); esta pantalla es donde terminan. No existe aquí una cola de "sugerencias" ni la cola de revisión de supervisor (`GET /api/conciliacion/revision-supervisor`, ver Resumen).
- **Observaciones para reestructurar** (propuesta):
  - Esta pantalla y la pestaña de conciliación de Caja son dos mitades de la misma tarea (conciliar y resolver lo pendiente). Reunirlas en una vista "Conciliación bancaria" con pestañas: Movimientos / Importar / Por resolver (excepciones) / Cierre de caja.
  - Mezcla tres clases de pendiente con dueños distintos (banco, Stripe, saldos a favor y devoluciones). Separar por pestañas o filtros por origen: hoy el KPI "Monto sin identificar" suma todo.
  - El widget de excepciones del dashboard duplica lógica y mutación: dejar solo el conteo y el enlace, y quitar el descarte duplicado.
  - Alinear permisos: mostrar "Resolver" solo a quien el servidor autoriza (hoy `contador_general` y `auxiliar_contable` ven el botón y reciben 403; `puede_resolver_stripe` se calcula con PAYMENTS.PROCESS, no con la misma regla que el resolver de movimientos, `conc:1843-1844` vs `conc:1863-1866`).
  - Defectos menores: `invalidateQueries(["/api/admin/dashboard/48"])` con el id de campus 48 escrito a mano (`EX:123`); importaciones sin usar (`Phone`, `Building2`, `EX:17-19`); falta emitir `exceptions-updated` tras resolver o descartar (insignia desactualizada).

---

#### Fiscal y Contable (`client/src/pages/fiscal-contable.tsx`, 836 líneas)
- **Ruta(s)**: `/fiscal-contable` en bloque super_admin (`app:118`) y general (`app:184`). Se enlaza desde `reportes.tsx:248` ("Reportes contables, en la pestaña Contadores Externos") y `centro-comandos.tsx:102,144`.
- **En menú lateral**: sí. "Fiscal y Contable", sección "Financiero" (`side:163-171`). Con FISCAL.READ: super_admin, administrador_general, administrador_campus, contador_general, auxiliar_contable.
- **Permiso de acceso real**: lecturas piden FISCAL.READ (`fisc:70,237,258,290,519,567`; estadísticas SAT en `fisc:656`); escrituras piden FISCAL.CONFIGURE (`fisc:110,316,346,383,549,599`). `auxiliar_contable` ve la pantalla pero no puede timbrar ni registrar CSD. La exportación del reporte contable pide REPORTS.EXPORT y además FISCAL.READ (`server/routes/reportes-contable.ts:115-126`): auxiliar_contable no tiene REPORTS.EXPORT.
- **Propósito**: facturación CFDI 4.0 en sandbox (estado del PAC, registro del CSD del campus, timbrado en lote de pagos sin factura) y exportación de un reporte contable mensual en Excel.
- **Estructura de la pantalla** (`FC:789-836`): encabezado y `Tabs` sin control (`defaultValue="gestion-cfdi"`, `FC:801`; `activeTab` en `FC:78` nunca se usa) con 6 pestañas: Gestión CFDI, Timbrado masivo, Facturación Automática, Integración PAC, Contadores Externos, Reportes SAT. Estado compartido `selectedPeriod` con valor inicial `"2025-01"` (`FC:77`).
- **Funcionalidades**:

| Función | Dónde (pestaña/botón) | Endpoint (método y ruta) | Escritura o lectura | Estado | Evidencia archivo:línea |
|---|---|---|---|---|---|
| Estadísticas CFDI (emitidos, pendientes, cancelados, monto) | Gestión CFDI, 4 tarjetas | GET `/api/fiscal/estadisticas-cfdi` | Lectura | Funciona. FISCAL.READ; filtra campus y tenant. El periodo del `queryKey` no viaja al servidor; las cifras son acumuladas. "Pendientes" = pagos sin factura de cualquier fecha | FC:82-84,114-146; fisc:288-312 |
| Estado de configuración PAC | Gestión CFDI, tarjeta azul | GET `/api/fiscal/estado-pac` | Lectura | Funciona. Lee `campus_invoicing_config`; timbres siempre `null` | FC:85-87,148-170; fisc:517-545 |
| "Facturas CFDI recientes" | Gestión CFDI | Ninguno | Placeholder | Solo estado vacío: "El historial de facturas aún no está conectado a esta vista" | FC:172-184 |
| Regenerar CFDI | Sin botón | POST `/api/fiscal/regenerar-cfdi/:id` | Escritura | Código muerto en cliente: la mutación existe y nadie la invoca. En servidor siempre responde 503 | FC:89-98; fisc:314-341 (503 en 337-338) |
| Cancelar CFDI | Sin botón | POST `/api/fiscal/cancelar-cfdi` | Escritura | Código muerto en cliente (mutación no invocada); servidor siempre 503 | FC:100-109; fisc:344-371 (503 en 364-365) |
| Estado de timbrado automático | Facturación Automática, tarjeta | GET `/api/fiscal/config-automatica` | Lectura | Funciona (solo lectura). No hay control en esta pantalla para activar/desactivar el timbrado automático, aunque existe `PUT /api/fiscal/config-automatica` | FC:190-229; fisc:565-594 (PUT en 597-632, sin consumidor en el cliente) |
| Estadísticas de facturación automática | Facturación Automática, 3 tarjetas | Ninguno | Placeholder | Tres tarjetas con "—" y rótulos "no disponible" | FC:231-256 |
| Registrar CSD en sandbox | Integración PAC, botón "Registrar CSD en sandbox" | POST `/api/fiscal/registrar-organizacion` (multipart: `.cer`, `.key`, contraseña, `proveedor`) | Escritura | Funciona. FISCAL.CONFIGURE; archivos en memoria; solo sandbox; audit en servidor. Proveedor y ambiente son selects deshabilitados con valor fijo | FC:262-310,356-384; fisc:374-515 (guarda 383-385) |
| Estado de la conexión PAC | Integración PAC, tarjeta inferior | GET `/api/fiscal/estado-pac` | Lectura | Funciona; "Timbres" siempre "No disponible en sandbox" | FC:263-265,388-423; fisc:517-545 |
| Listar pagos sin CFDI por mes | Timbrado masivo | GET `/api/fiscal/pendientes-cfdi?mes=YYYY-MM` | Lectura | Funciona. FISCAL.READ; campus y tenant; `LIMIT 500`. Incluye pagos de cualquier método (también efectivo) | FC:429-439,498-542; fisc:256-285 |
| Timbrar en lote los pagos seleccionados | Timbrado masivo, botón "Timbrar N CFDIs" | POST `/api/fiscal/timbrar-lote` | Escritura | Parcial/condicionado: funciona solo con campus configurado en sandbox (503 si no). Exige CURP y nivel educativo del alumno; RFC receptor por omisión genérico; régimen y forma de pago fijos en código | FC:441-462,481-489; fisc:108-232 (503 en 119-129; datos IEDU 164-169; valores fijos 171-185) |
| Exportar reporte contable a Excel | Contadores Externos, botón "Generar reporte para contador" | POST `/api/reportes/contable/exportar` | Lectura (descarga) | Funciona, con alcance menor al que insinúa la pantalla: devuelve ingresos y pagos por mes y número de CFDI; usa solo `periodo`. El selector "Tipo de reporte" (Completo / Solo ingresos / Solo CFDI / Conciliación) no se envía y no cambia nada | FC:549-589,606-644; reportes-contable.ts:115-170 (columnas 146-151) |
| Selector de periodo (3 opciones fijas) | Contadores Externos y Reportes SAT | Ninguno | Placeholder/desactualizado | Opciones fijas Enero 2025, Dic 2024, Nov 2024; hoy es diciembre de 2026, no hay forma de elegir un mes reciente | FC:77,608-619,748-757 |
| "Reportes contables disponibles" | Contadores Externos | Ninguno | Placeholder | Solo estado vacío | FC:648-656 |
| Estadísticas SAT (emitidas, canceladas, pendientes) | Reportes SAT | GET `/api/fiscal/estadisticas-sat` | Lectura | Funciona. FISCAL.READ; campus y tenant. Muestra "Conexión no verificada" y "Timbrado no habilitado" según config. "Pendientes" aquí son facturas en estado `pendiente`, no pagos sin factura | FC:662-722; `server/routes/sat-statistics.ts:21-54` (conteos 29-39); fisc:655-661 |
| "Reporte mensual para SAT" | Reportes SAT | (GET/POST generar-reporte-sat no se llaman) | Placeholder | Se muestra `UnavailableFeature` ("No disponible por ahora"); el servidor devuelve 501 | FC:718-719; `client/src/components/unavailable-feature.tsx`; fisc:644-653 |
| Componente `ReportesSAT` (reporte mensual, bitácora de cancelaciones) | Ninguna pestaña lo monta | Ninguno | Código muerto | Definido pero no renderizado; el comentario lo dice: "Flujo heredado no montado". Contiene un `useMutation` que siempre lanza error y un selector de mes duplicado | FC:724-787; pestaña real en FC:830-832 monta `EstadisticasSAT` |

- **Componentes compartidos que usa**: `UnavailableFeature`, `Tabs`, `Card`, `Select`, `Badge`, `apiRequest`. Subcomponentes definidos dentro de `FiscalContable` (se redefinen en cada render del padre; el estado de `IntegracionPAC`, como los archivos y la contraseña, se pierde si el padre cambia de estado, p. ej. con `setSelectedPeriod`; riesgo bajo porque ese selector vive en otras pestañas).
- **Solapes detectados**:
  - `centro-comandos.tsx` y `fiscal-contable.tsx`: el Centro de Comandos enlaza dos veces a `/fiscal-contable` ("Pagos pendientes de timbrar CFDI" y "Timbrado masivo CFDI", `CO:102,144`) y muestra "cfdi_pendientes", cuyo cálculo equivale a la tarjeta "Pendientes de timbrar" de Gestión CFDI (`conc:578-579` y `fisc:297-298` ejecutan la misma consulta de pagos sin factura).
  - Tres definiciones de "pendiente" fiscal: pagos sin factura (`fisc:298`, `fisc:268-281`), facturas con estado `pendiente` (`sat-statistics.ts:32`) y el contador `cfdi_pendientes` del comando (`conc:589`, o `0` fijo en el alias `misc:972`).
  - Dos pestañas muestran el estado del PAC: Gestión CFDI (`FC:148-170`) e Integración PAC (`FC:388-423`) con la misma consulta `estado-pac`; Facturación Automática (`FC:190-229`) usa `config-automatica` (otra ruta, mismos campos de estado/ambiente). Tres tarjetas para un mismo estado.
  - Reporte contable: la exportación existe también en `reportes.tsx:248`, que solo enlaza a esta pantalla; el endpoint pertenece al grupo de reportes (`reportes-contable.ts`), sin duplicar código en el cliente.
  - Tarjetas de estadísticas: Gestión CFDI (emitidos/pendientes/cancelados) y Reportes SAT (emitidas/canceladas/pendientes) muestran casi lo mismo con dos endpoints distintos (`estadisticas-cfdi` vs `estadisticas-sat`).
- **Observaciones para reestructurar** (propuesta):
  - Más de la mitad de la superficie es de relleno: "Facturas recientes", estadísticas de automática, "Reportes disponibles", "Reporte mensual SAT" y el componente `ReportesSAT`. Si no se van a conectar pronto, retirarlos o dejar un solo aviso "no disponible".
  - Reducir a 3 pestañas lógicas: Configuración (PAC, CSD, timbrado automático), Timbrado (pendientes, lote, historial cuando exista, estadísticas únicas) y Reportes para contador (exportación). Unificar las dos fuentes de estadísticas.
  - Mover el reporte contable junto a los demás reportes del contador (`reporte-consejo`, `reporte-antiguedad-saldos`, `calendario-financiero`) o dejarlo aquí pero con periodos reales (mes actual y los anteriores) y sin el selector "Tipo de reporte" que no hace nada.
  - Ocultar botones de escritura a quien no tiene FISCAL.CONFIGURE (`auxiliar_contable`).
  - Quitar `regenerarCFDI`/`cancelarCFDI`/`activeTab`/`ReportesSAT` mientras no haya UI que los use.
  - Alinear el periodo: hoy el `selectedPeriod` no filtra nada en `estadisticas-cfdi` ni `estadisticas-sat`.

---

#### Centro de Comandos (`client/src/pages/centro-comandos.tsx`, 189 líneas)
- **Ruta(s)**: `/comandos-contador` en bloque super_admin (`app:123`) y general (`app:194`); `/centro-comandos` solo en el bloque super_admin (`app:122`). Para un rol que no sea super_admin, `/centro-comandos` cae en `NotFound` (`app:203`). El menú solo apunta a `/comandos-contador` (`side:242-243`); ningún enlace del cliente usa `/centro-comandos` (grep sobre `client/src`).
- **En menú lateral**: sí. "Centro de Comandos", sección "Contabilidad y riesgo" (categoría `contador`, encabezado en `side:536-541`; ítem en `side:239-247`). Con FISCAL.READ: super_admin, administrador_general, administrador_campus, contador_general, auxiliar_contable.
- **Permiso de acceso real**: menú pide FISCAL.READ (`side:245-246`) pero el endpoint que alimenta la pantalla pide FINANCIAL.READ (`misc:953-955`, también `conc:559-561`) y `GET /api/admin/dashboard` pide DASHBOARD.READ (`misc:1989-1992`). `auxiliar_contable` tiene FISCAL.READ y no FINANCIAL.READ: ve el menú y recibe 403 (el `DataReadBoundary` oculta la pantalla con un aviso de error, no cifras en cero).
- **Propósito**: tablero diario del contador: cuatro indicadores, lista de tareas con conteos y accesos rápidos a otras pantallas.
- **Estructura de la pantalla**: encabezado con fecha y "Actualizar" (`CO:55-66`); 4 KPI (`CO:69-88`); tarjeta "Tareas urgentes de hoy" (`CO:92-130`); tarjeta "Accesos rápidos" con 8 botones (`CO:133-163`); tarjeta "Alertas del sistema" solo si hay alertas (`CO:167-186`).
- **Funcionalidades**:

| Función | Dónde (pestaña/botón) | Endpoint (método y ruta) | Escritura o lectura | Estado | Evidencia archivo:línea |
|---|---|---|---|---|---|
| KPI Facturado del mes, Tasa de cobro, Índice de mora, Estudiantes activos | 4 tarjetas superiores | GET `/api/dashboard/comandos` (el `campusId` del `queryKey` no se envía; la ruta resuelve campus del JWT) | Lectura | Funciona. Calcula desde cargos, pagos y cartera del campus; sin filtro de tenant explícito (`s.campus_id=$1`) | CO:23-26,69-88; misc:951-973 (consultas 958-964; respuesta 972) |
| Respaldo de KPI con `/api/admin/dashboard` | Mismas tarjetas (operador `\|\|`) | GET `/api/admin/dashboard` | Lectura | Código muerto: el cliente lee `totalBilled`, `paymentRate`, `overdueRate`, `activeStudents`, pero la respuesta trae `total_students`, `total_collected`, `total_pending`; los nombres que el cliente espera no existen en ningún `routes/*.ts` | CO:28-30,71-74; misc:1986-2007 |
| Lista de tareas urgentes | Tarjeta "Tareas urgentes de hoy" | (mismo `/api/dashboard/comandos`, campo `tareas_hoy`) | Lectura | Simulado / datos fijos: `tareas_hoy` siempre llega `[]` (`misc:972`; `conc:595`), así que el cliente siempre usa su lista incorporada de 5 tareas (`CO:100-105`). Solo "SPEI sin conciliar" (`spei_pendientes`) tiene dato real. "Pagos pendientes de CFDI", "Familias con 30+ días", "Cuotas de convenio vencidas" y "Becas por vencer" reciben `0` fijo del servidor y se dibujan como cumplidas (check verde) aunque haya casos | CO:41,100-128; misc:972 (`cfdi_pendientes: 0, deudores_criticos: 0, cuotas_vencidas: 0, becas_por_vencer: 0`) |
| Navegar desde cada tarea | Clic en la fila | Ninguno | Navegación | Funciona (`setLocation(ruta)`) | CO:107-115 |
| Accesos rápidos (8 botones) | Tarjeta "Accesos rápidos" | Ninguno | Navegación | Funciona; destinos: `/caja-conciliacion`, `/fiscal-contable`, `/reporte-riesgo`, `/planes-pago`, `/becas`, `/calendario-financiero`, `/reporte-consejo`, `/cuentas-por-cobrar` | CO:142-160 |
| Alertas del sistema | Tarjeta condicional | (campo `alertas` de `/api/dashboard/comandos`) | Lectura | Simulado: `alertas` siempre es `[]` en ambos handlers, por lo que la tarjeta nunca se muestra | CO:42,167-186; misc:972; conc:596 |
| Actualizar y auto-refresco | Botón "Actualizar" y `refetchInterval` de 60 s | GET `/api/dashboard/comandos` | Lectura | Funciona | CO:23-26,63-65 |

- **Componentes compartidos que usa**: `Card`, `Button`, `Badge` (importado, sin uso), `useAuth`, `useLocation` (wouter), iconos lucide. Ninguno propio.
- **Solapes detectados**:
  - Todos los accesos rápidos y las filas de tareas duplican entradas del menú lateral (Caja y Conciliación, Fiscal y Contable, Riesgo, Planes de Pago, Calendario Fiscal, Reporte Consejo, Becas, Cuentas por Cobrar; `side:107,163,248-274`).
  - Los 4 KPI repiten los del dashboard de administración (`/api/admin/dashboard/:campusId`, `server/routes/admin.ts:194`, consumido por `admin-dashboard.tsx:152`), con una definición propia en `misc:951-973` (decisión de cifras del 07-dic-2026 citada en el comentario `misc:956-957`).
  - `spei_pendientes` es la misma cifra que la insignia de Excepciones bancarias y que "Por conciliar" de Caja (`bank_transactions` pendientes del campus, `misc:963` vs `conc:1773`).
  - Existen dos handlers del mismo tablero: `GET /api/dashboard/comandos/:campusId` (`conc:558-604`, calcula `cfdi_pendientes` real) y el alias `GET /api/dashboard/comandos` (`misc:952`, con `cfdi_pendientes: 0`). El cliente solo consume el alias; el handler `:campusId` queda sin consumidor en este cliente (grep: `client/src` solo usa la URL sin id).
- **Observaciones para reestructurar** (propuesta):
  - La pantalla promete cuatro tareas que el servidor no calcula. O se conectan esas cuatro cifras (CFDI pendientes, familias morosas, cuotas de convenio, becas por vencer) o se retiran de la lista, porque hoy muestran "0 pendientes" sin ser cierto.
  - Es una pantalla de enlaces: se puede integrar como encabezado "Pendientes del día" del dashboard del contador o de Caja, en vez de una ruta propia con dos URLs.
  - Eliminar el respaldo muerto con `/api/admin/dashboard` y la ruta `/centro-comandos` (solo super_admin, sin menú).
  - Alinear permiso del menú con el del endpoint (FISCAL.READ vs FINANCIAL.READ).
  - `campusId = user?.campus_id || 1` (`CO:21`) usa 1 como valor de respaldo; solo se usa en la llave de caché, pero conviene no inventar un campus.

---

#### Historial de Movimientos (`client/src/pages/historial.tsx`, 358 líneas)
- **Ruta(s)**: `/historial` en bloque super_admin (`app:121`) y general (`app:191`). Sin alias.
- **En menú lateral**: sí. "Historial", sección "Sistema" (`side:228-236`). Con SECURITY.READ: super_admin, administrador_general, administrador_campus, contador_general. No lo ven auxiliar_contable, asistente ni admisiones.
- **Permiso de acceso real**: servidor, SECURITY.READ más `tenant_id` en el token (`misc:1597-1615`). Cliente: sin guarda de permiso (`HI:51-85`; `enabled: !!user`). El filtro es por escuela (`al.tenant_id = $1`, `server/storage.ts:1707-1708`), no por campus: un administrador_campus ve eventos de todos los campus de su escuela.
- **Propósito**: consulta paginada del registro de auditoría (tabla `audit_log`) con filtros por texto, usuario, fechas y tipo de acción.
- **Qué registro de auditoría muestra**: la tabla `audit_log` (consulta en `server/storage.ts:1687-1766`, `FROM audit_log al LEFT JOIN users u LEFT JOIN guardians g`), expuesta por `GET /api/audit-log` (`misc:1597`). La pantalla lo titula "Registro inmutable de todas las acciones financieras" (`HI:117-119`), pero el endpoint devuelve todas las acciones que existan en la tabla; esas incluyen, entre otras, `BANK_TRANSACTION_MANUAL`, `resolver_excepcion_manual`, `descartar_excepcion`, `STRIPE_REVIEW_RESOLVED_MANUAL` y `BANK_PDF_IMPORT` (`conc:895-905`, `conc:1969`, `conc:2057`, `stripe-review.ts:63`, `conc:1593`). El cliente solo conoce 8 acciones para el nombre amigable y para el filtro (`HI:30-39,183-192`); el resto se muestra con su código crudo.
- **Estructura de la pantalla** (`HI:112-356`): encabezado con "Actualizar"; aviso de error con reintento (`HI:127-132`); tarjeta de filtros (6 columnas, `HI:135-206`); tarjeta de tabla "Registro de Auditoría" con paginación de 50 (`HI:209-302`); 4 tarjetas de estadística (`HI:305-355`).
- **Funcionalidades**:

| Función | Dónde (pestaña/botón) | Endpoint (método y ruta) | Escritura o lectura | Estado | Evidencia archivo:línea |
|---|---|---|---|---|---|
| Listar registros de auditoría paginados | Tabla principal | GET `/api/audit-log?limit&offset&desde&hasta&user&action&search` | Lectura | Funciona. Solo lectura; ordena por `created_at DESC`; límite máximo 200 | HI:63-85,209-302; misc:1597-1655 (pasa a `storage.getAuditLog`); storage:1687-1766 |
| Filtro "Buscar" | Campo de texto | Mismo (parámetro `search`) | Lectura | Parcial: en el servidor busca solo en `action`, `metadata` y `new_value`; el texto del campo promete "Acción, entidad, metadata" y no busca por tipo de entidad | HI:145-155; storage:1730-1742 |
| Filtro "Usuario" (nombre o correo) | Campo de texto | Mismo (parámetro `user`) | Lectura | No funciona con el handler efectivo: `misc:1597` solo lee `userId` numérico (`const { ..., userId, search } = req.query`) y el cliente manda `user` con texto; el parámetro se ignora | HI:69,157-164; misc:1614,1628 |
| Filtro por fechas | Dos campos de fecha | Mismo (`desde`, `hasta`) | Lectura | Funciona (el servidor valida formato AAAA-MM-DD) | HI:67-68,166-174; misc:1628-1641; storage:1722-1729 |
| Filtro por tipo de acción | Select con 8 opciones | Mismo (`action`) | Lectura | Funciona para esas 8; no permite filtrar las demás acciones registradas | HI:176-194; storage:1714-1717 |
| Limpiar filtros | Botón "Limpiar" | Ninguno | Cliente | Funciona | HI:95-102,199-201 |
| Actualizar | Botón superior | Mismo GET | Lectura | Funciona | HI:121-124 |
| Detalle de cada fila | Columna "Detalle" | (datos de la fila) | Lectura | Parcial: solo pinta el cambio de `estado` (`previous_value` y `new_value`) o `metadata.alumno`; si no hay ninguno, muestra "—". El resto de `metadata` (por ejemplo monto, referencia, motivo) no se ve | HI:242-277 |
| Estadísticas: acciones hoy (de la página), total, usuarios (de la página), páginas | 4 tarjetas inferiores | (calculado en cliente) | Lectura | Parcial: "Acciones hoy" y "Usuarios" cuentan solo las 50 filas de la página actual, no la escuela ni el día completo (la propia etiqueta aclara "(página)") | HI:91-93,305-355 |
| Exportar | Ninguno | Ninguno | Ninguna | Inexistente: se importa el icono `Download` (`HI:5`) pero no hay botón de exportación | HI:5 (único uso) |

- **Componentes compartidos que usa**: `Table`, `Card`, `Select`, `Badge`, `Input`, `Button`, `useAuth`, `schoolDate`. Ninguno propio.
- **Solapes detectados**:
  - `GET /api/audit-log` está registrado dos veces: en `server/routes/misc.ts:1597` (se registra primero, `server/routes.ts:112`) y en `server/routes/audit-log.ts:24` (se registra después, `server/routes.ts:124`). Como el primer manejador responde siempre, el de `audit-log.ts` queda sin efecto (deducido del orden de registro de Express, no probado en ejecución). Ese segundo manejador es el que sí implementa el filtro `user` por nombre o correo, la búsqueda por `entity_type` y el acceso de super_admin sin tenant; el cliente fue escrito para ese contrato y la ruta efectiva no lo cumple. Las pruebas `server/tests/audit-log-role-guard.test.ts` y `audit-log-parametros.test.ts` apuntan a `/api/audit-log`; [NO VERIFICADO] contra cuál de los dos manejadores.
  - Esta es la única pantalla que consume `/api/audit-log` (grep sobre `client/src`).
  - Registros de acciones sobre pagos y cargos también aparecen en el widget de excepciones y en el descarte del dashboard ("Registrado en el historial de auditoría", `admin-dashboard.tsx:~198`), pero solo como texto; no hay otra vista de auditoría en este grupo.
- **Observaciones para reestructurar** (propuesta):
  - Retirar el segundo manejador (`audit-log.ts`) o el de `misc.ts`, dejando una sola ruta; después ajustar cliente y servidor al mismo contrato (el filtro de usuario hoy no funciona).
  - Cargar el catálogo de acciones desde el servidor (o ampliar `ACTION_CONFIG`) para que el filtro y las etiquetas cubran las acciones reales; hoy muchas se ven con código crudo.
  - Mostrar más del `metadata` (monto, referencia, motivo) en la columna Detalle, o un panel de detalle por fila; hoy la auditoría casi no se puede leer sin ir a la base.
  - El título "acciones financieras" no es exacto: o se filtra el registro a eventos financieros o se renombra a "Auditoría del sistema" y se agrega un filtro por categoría.
  - La pantalla se reemplaza completa por el indicador de carga en cada cambio de filtro (`HI:104-110`: `if (isLoading) return …` y `queryKey` cambia con cada parámetro, sin `keepPreviousData`), por lo que cada letra escrita en "Buscar" desmonta los campos de filtro; conviene cargar la tabla sin desmontar los filtros. (Deducido del código; no se probó en navegador.)
  - Si el rol debe ver solo su campus, agregar filtro por `campus_id` (hoy solo tenant).
  - Quitar el import `Download` sin uso.

---

#### Resumen del grupo

**Funciones duplicadas dentro del grupo**
1. Conciliación automática: dos botones, dos rutas, código copiado. `POST /api/caja/ejecutar-conciliacion` (`conc:965-1049`) y `POST /api/conciliacion/auto-match/:campusId` (`conc:1627-1715`); ambos desde `caja-conciliacion.tsx` (`CC:1625-1633` y `CC:1100-1105`).
2. Cifras de conciliación y de movimientos bancarios repetidas en tres lugares de Caja (encabezado, pestaña Conciliación, pestaña SPEI) con dos fuentes distintas, y dos listados del mismo `SELECT * FROM bank_transactions` (`conc:864-876`, `conc:1272-1282`).
3. Contador de excepciones en cuatro presentaciones (insignia del menú, KPI de Excepciones, widget del dashboard, alerta del dashboard) y la bandeja completa más el descarte duplicados en `admin-dashboard.tsx:166-203` frente a `excepciones-conciliacion.tsx`.
4. Estado del PAC mostrado en tres tarjetas de tres pestañas del Fiscal; estadísticas CFDI y estadísticas SAT casi idénticas con dos endpoints.
5. Pendientes fiscales con tres definiciones distintas (pagos sin factura; facturas en estado `pendiente`; `cfdi_pendientes` del comando).
6. Dos manejadores `GET /api/audit-log` (`misc:1597` y `audit-log.ts:24`).
7. Dos manejadores de comandos del contador (`/api/dashboard/comandos/:campusId` en `conc:558` y el alias en `misc:952`).

**Duplicadas con otros grupos**
- Excepciones bancarias frente a Dashboard de administración (`admin-dashboard.tsx`).
- Centro de Comandos frente a menú lateral y frente a `admin-dashboard` (mismos 4 KPI con otra fórmula) y frente a Fiscal (enlaces y CFDI pendientes).
- Reporte contable de Fiscal (`/api/reportes/contable/exportar`) con el grupo de reportes (`reportes-contable.ts`; `reportes.tsx:248` solo enlaza).
- `pagos.tsx` enlaza a Caja (`pagos.tsx:551,847`) y muestra un KPI literal `1` de "Diferencias encontradas" (`pagos.tsx:~838-842`, literal en el JSX; [NO VERIFICADO] que sea dato fijo, falta leer el contexto completo de esa pantalla).
- Pendientes SPEI: Caja ("Por conciliar"), insignia de Excepciones y tarea del Centro de Comandos (`spei_pendientes`) leen la misma tabla.

**Código muerto o inalcanzable hallado**
- `caja-conciliacion.tsx`: `generatePDFFromHTML` y `shareReceipt` internos de `PagoEfectivo` (`CC:516-597`), botón "Generar reporte" sin acción (`CC:1710-1713`), rama de estado `no_identificado` que ningún servidor asigna (`CC:1186-1187`), llave `["/api/caja"]` sin consumidor ni coincidencia (`CC:680,1508`; la ruta `GET /api/caja` de `misc:1333` existe solo como alias).
- `fiscal-contable.tsx`: `ReportesSAT` (`FC:724-787`), mutaciones `regenerarCFDI` y `cancelarCFDI` (`FC:89-109`) sin botón y con endpoints que siempre devuelven 503, `activeTab` (`FC:78`), selector "Tipo de reporte" sin efecto (`FC:621-634`), `PUT /api/fiscal/config-automatica` sin consumidor en el cliente (`fisc:597`), endpoints `generar-reporte-contable` y `generar-reporte-sat` que devuelven 501 (`fisc:635-653`).
- `centro-comandos.tsx`: respaldo de KPI con `/api/admin/dashboard` (claves inexistentes, `CO:28-30,71-74`), tarjeta de alertas nunca visible (`CO:167`), ruta `/centro-comandos` solo para super_admin y sin menú (`app:122`), handler `/api/dashboard/comandos/:campusId` sin consumidor (`conc:558`).
- `historial.tsx`: filtro "Usuario" sin efecto con el manejador activo; manejador `audit-log.ts` sombreado; `Download` importado y no usado.
- Servidor: `GET /api/conciliacion/revision-supervisor` (`conc:1730`) sin consumidor en el cliente (grep sobre `client/src`: sin coincidencias); sugerencias de score 70-89 devueltas por `ejecutar-conciliacion` y `auto-match` que ninguna interfaz muestra ni confirma.

**Tamaño aproximado de cada vista**
- `caja-conciliacion.tsx`: 1962 líneas (unas 290 líneas son CSS y HTML del recibo, `CC:239-507`), 5 pestañas, 1 diálogo, 22 funciones listadas.
- `fiscal-contable.tsx`: 836 líneas, 6 pestañas, 17 filas de funcionalidad (de las cuales 9 son placeholder, muertas o sin efecto).
- `excepciones-conciliacion.tsx`: 446 líneas, más 3 componentes compartidos (313 líneas), 10 funciones.
- `historial.tsx`: 358 líneas, 1 tabla, 10 funciones.
- `centro-comandos.tsx`: 189 líneas, 7 funciones, de las cuales 3 son simuladas o muertas.
- Total del grupo: unas 3791 líneas propias y 62 filas de funcionalidad documentadas.

**Hallazgos de permisos que deben decidirse (relevantes para reorganizar)**
- Menú y servidor no coinciden: Caja (menú RECEIVABLES.READ, API PAYMENTS), Centro de Comandos (menú FISCAL.READ, API FINANCIAL.READ), Excepciones y Fiscal muestran botones que `auxiliar_contable` o `contador_general` no pueden usar.
- Tres endpoints deciden por lista de nombres de rol incluyendo `caja` y `auxiliar_caja`, que no están en `UserRole` (`conc:970,1634,1863`).
- Sin guarda de permiso por ruta en el cliente (`app:91-210`).
- Historial filtra por escuela, no por campus (`storage.ts:1707-1708`).

**No verificado**
- Nada se ejecutó: ni pruebas, ni servidor, ni navegador. Los comportamientos de interfaz (por ejemplo, desmontaje de filtros en Historial, invalidación de llaves de TanStack Query, descarga de PNG con `html2canvas`) están deducidos del código.
- Existencia de usuarios con rol `caja` o `auxiliar_caja` en datos reales.
- Si `super_admin` trae `campus_id` y `tenant_id` en su token: `excepciones-conciliacion.tsx:75` exige `user.campus_id`, `misc:1601` exige `tenant_id` en el audit-log, y los endpoints de caja usan `user.campus_id`.
- Contra cuál de los dos manejadores de `/api/audit-log` se ejecutan las pruebas existentes.
- Comportamiento del adaptador Facturapi en sandbox (`server/lib/invoicing/`), no se leyó el adaptador completo.
- El `queryFn` por omisión se citó por la lectura de `client/src/lib/queryClient.ts` (usa `queryKey[0]`); la línea es la 84.

### G4 - Catálogo, precios, becas, configuración e importación

Alcance: análisis de solo lectura del repositorio EduPay (rama `puente-firebase`). Nada se ejecutó (ni pruebas, ni servidor, ni base de datos). Todo lo que aparece con `archivo:línea` fue leído en el código; lo que no pude confirmar está marcado `[NO VERIFICADO]`.

Convenciones de estado: **funciona** = conectado a un endpoint real; **parcial** = conectado pero con defecto o alcance menor al que aparenta; **placeholder** = solo visual, no guarda ni consulta; **simulado** = muestra resultados o datos fijos que no vienen del sistema; **muerto** = código no usado o inalcanzable.

Rutas del cliente citadas (`App.tsx`):
- Bloque super_admin: `client/src/App.tsx:92-143` (Switch propio, con catch-all a `AdminDashboard` en línea 135, sin `OnboardingGuard`).
- Bloque resto de roles de personal: `client/src/App.tsx:150-211` (envuelto en `<DataReadBoundary><OnboardingGuard>`, línea 163; catch-all `NotFound` en línea 203).
- Ruta pública superior: `client/src/App.tsx:223-229` (`/sso`, `/acceso-padres`, `/demo-setup`, `/pagar/:token`, y el resto cae a `AuthenticatedRoutes`).
- No existe guarda de permiso en el ruteo del cliente: ninguna de estas rutas valida módulo/acción antes de renderizar. La restricción efectiva es (1) el menú lateral y (2) los endpoints del servidor.

Menú lateral (`client/src/components/layout/sidebar.tsx`): se filtra con `hasPermission(userRole, module, action)` (líneas 334-342). `hasPermission` devuelve `true` siempre para `super_admin` (`shared/permissions.ts:416`). El rol `admisiones` ignora el filtro y recibe una lista fija (`/`, `/estudiantes`, `/familias`, `/pagos`, `/reportes-financieros`, `/capacitacion`; sidebar.tsx:297-331): ninguna vista de este grupo aparece para admisiones. Los roles `asistente`, `auxiliar_contable` no tienen los permisos de menú de este grupo (verificado en `shared/permissions.ts`, bloques de cada rol, líneas 297-385).

---

#### Catálogo de Productos (`client/src/pages/catalogo-productos.tsx`, 544 líneas)
- **Ruta(s)**: `/catalogo-productos` en el bloque super_admin (`App.tsx:109`) y en el bloque de personal (`App.tsx:174`, dentro de `OnboardingGuard`: se bloquea mientras el onboarding del campus no esté completo, `OnboardingGuard.tsx:29-39,55-57`). Sin alias ni redirecciones.
- **En menú lateral**: sí. Etiqueta "Catálogo Productos", sección "Financiero" (`sidebar.tsx:135-143`). Permiso de menú `CONCEPTS.READ`. La ven: `super_admin`, `administrador_general` (`permissions.ts:189`) y `administrador_campus` (`permissions.ts:232`). No la ven contador_general, auxiliar_contable, asistente ni admisiones.
- **Permiso de acceso real**: cliente: ninguno en la página. Servidor: `PRODUCTS.READ` para listar (`server/routes/misc.ts:1822`) y `PRODUCTS.CONFIGURE` para crear, editar, activar/desactivar y borrar (`misc.ts:1844,1879,1939,1970`). Todas las consultas filtran por `campus_id` y `tenant_id` del JWT (`misc.ts:1830,1892,1918,1945,1976`). Nota: el comentario de cabecera de la página dice "guard MODULES.CONCEPTS" (`catalogo-productos.tsx:9`) y el menú usa `CONCEPTS.READ`, pero el servidor usa el módulo `PRODUCTS` (módulo distinto; hoy coinciden los mismos roles).
- **Propósito**: administrar el catálogo de productos del campus con precio por nivel académico (Kinder, Primaria, Secundaria, Bachillerato) y datos fiscales SAT (`clave_sat`, `unidad_medida`).
- **Estructura de la pantalla**: (1) encabezado con botón "Agregar Producto" (`:234-243`); (2) cuatro tarjetas de estadísticas: total, activos, colegiaturas, reinscripciones (`:246-261`); (3) tarjeta "Filtros de productos": categoría, nivel, "Limpiar filtros" (`:264-297`); (4) lista de productos con precios por nivel, interruptor activo, editar, eliminar (`:300-392`); (5) diálogo de confirmación de eliminación (`:395-437`); (6) diálogo crear/editar con código, nombre, descripción, 4 precios, categoría, unidad de medida, clave SAT, activo (`:440-540`).
- **Funcionalidades**:

| Función | Dónde | Endpoint | Escritura/lectura | Estado | Evidencia |
|---|---|---|---|---|---|
| Listar productos del campus | carga de la página | GET `/api/products` | lectura | funciona | `catalogo-productos.tsx:48-52,67-70`; `misc.ts:1819-1838` |
| Crear producto | botón "Agregar Producto", diálogo | POST `/api/products` | escritura | funciona (409 si el código se repite en el campus) | `:72-82,137-172`; `misc.ts:1841-1873` |
| Editar producto (incluye precios por nivel) | botón lápiz, diálogo | PUT `/api/products/:id` | escritura | funciona | `:84-94,161-163`; `misc.ts:1876-1933` |
| Activar/desactivar | interruptor de cada fila | PATCH `/api/products/:id` con `{activo}` | escritura | funciona (el servidor solo acepta `activo` booleano) | `:96-103,115-125`; `misc.ts:1936-1964` |
| Eliminar producto (borrado permanente) | botón papelera + confirmación | DELETE `/api/products/:id` | escritura | funciona; sin verificación de dependencias en el servidor | `:105-112,179-189`; `misc.ts:1967-1984` |
| Filtro por categoría | tarjeta Filtros | ninguno (cliente) | lectura local | funciona | `:192-194,268-279` |
| Filtro por nivel | tarjeta Filtros | ninguno (cliente) | solo cambia qué precio se muestra, no filtra filas | funciona (efecto solo visual) | `:219-227,281-290,332-355` |
| Estadísticas | tarjetas superiores | ninguno (cliente) | cálculo local | funciona; "Colegiaturas" y "Reinscripciones" cuentan por texto de categoría | `:196-201` |

- **Componentes compartidos que usa**: solo componentes UI genéricos (`Card`, `Dialog`, `Select`, `Switch`, `Badge`) y `useToast`. Hace `fetch` directo con token de `localStorage` (`:43-52`) en lugar de `apiRequest`.
- **Solapes detectados**:
  - El mismo `GET /api/products` lo consumen `asignacion-precios.tsx:64-67` y `components/cargos-paneles.tsx:72` (Cargos). Cada uno usa una `queryKey` distinta (`["products"]` aquí, `["/api/products"]` allá), por lo que una edición aquí invalida solo su propia caché (`catalogo-productos.tsx:81`); las otras vistas se actualizan por `staleTime`/foco de ventana (`queryClient.ts`, `refetchOnWindowFocus: true`). `[NO VERIFICADO]` el efecto visible.
  - Dominio paralelo a "Conceptos de cobro" (`/api/concepts`, tabla `concepts`), gestionado en `configuracion-pagos-completa.tsx` (pestaña Conceptos). Las dos listas describen "cosas que se cobran" con campos distintos: producto = precio por nivel + SAT, concepto = monto único + periodicidad + IVA. El puente entre ambos es solo por nombre: `POST /api/admin/cargos/desde-catalogo` busca un concepto con el mismo nombre que el producto y, si no existe, lo crea (`charges.ts:438-449`).
  - La plantilla "Catálogo de Conceptos" de `importacion-datos.tsx:171-194` describe precios por nivel (columnas `precio_kinder`...), es decir, el modelo de productos, pero el servidor no importa esa plantilla (ver Importación).
- **Observaciones para reestructurar** (propuesta):
  - Unificar en una sola pantalla de "Conceptos y productos de cobro" las dos listas (productos con precio por nivel y conceptos con periodicidad/IVA), o al menos enlazarlas con una clave (`product_id` en `concepts`) en lugar del emparejamiento por nombre.
  - Mover "Asignación de Precios" (aplicar cargos desde un producto) como acción dentro del catálogo (botón "Aplicar a alumnos") para evitar tres lugares con la misma acción (ver Asignación de Precios).
  - Alinear el módulo de permiso del menú (`CONCEPTS`) con el del servidor (`PRODUCTS`).

---

#### Asignación de Precios (`client/src/pages/asignacion-precios.tsx`, 366 líneas)
- **Ruta(s)**: `/asignacion-precios` en bloque super_admin (`App.tsx:111`) y en bloque de personal (`App.tsx:181`, con `OnboardingGuard`). Sin alias.
- **En menú lateral**: sí. "Asignación de Precios", sección "Financiero" (`sidebar.tsx:144-152`). Permiso de menú `CONCEPTS.CONFIGURE`: `super_admin`, `administrador_general` (`permissions.ts:170`), `administrador_campus` (`:233`).
- **Permiso de acceso real**: cliente: ninguno. Servidor, tres llamadas con permisos distintos: `GET /api/products` -> `PRODUCTS.READ` (`misc.ts:1822`); `GET /api/admin/students` -> `STUDENTS.READ` (`admin.ts:405`); `POST /api/admin/cargos/desde-catalogo` -> `CHARGES.CREATE` (`charges.ts:399`). Filtros: campus y tenant del JWT en las tres (`misc.ts:1830`; `admin.ts:426-428`; `charges.ts:404-426`, que además rechaza con 403 un producto de otro campus/tenant).
- **Propósito**: tomar un producto activo del catálogo y generar de una vez un cargo real para cada alumno activo del campus, con el precio que corresponde a su nivel.
- **Estructura de la pantalla**: (1) Tarjeta "1. Seleccionar producto del catálogo": producto, fecha de vencimiento, botón "Generar asignaciones automáticas", tabla de precios del producto (`:146-226`); (2) Tarjeta "2. Asignaciones automáticas por nivel académico" (solo tras pulsar el botón): lista alumno por alumno con nivel detectado y precio, aviso de alumnos sin precio, resumen por nivel, total general y botón "Aplicar cargos reales a N estudiantes" (`:229-327`); (3) Tarjeta explicativa "¿Cómo funciona la asignación automática?" con el mapeo de grados a niveles (`:330-363`).
- **Funcionalidades**:

| Función | Dónde | Endpoint | Escritura/lectura | Estado | Evidencia |
|---|---|---|---|---|---|
| Cargar productos activos | al abrir | GET `/api/products` | lectura | funciona | `asignacion-precios.tsx:64-67,73`; `misc.ts:1819` |
| Cargar alumnos activos del campus | al abrir | GET `/api/admin/students` | lectura | funciona | `:68-71,74`; `admin.ts:402-434` |
| Vista previa de asignación (nivel y precio por alumno, resumen) | botón "Generar asignaciones automáticas" | ninguno (cálculo local) | lectura local | parcial: la vista previa deduce el nivel desde `grado` (`getAcademicLevel`, `:111`) pero el servidor lo deduce desde `nivel_escolar` (`charges.ts:485`), así que ambos pueden diferir | `:76-79,108-131`; `shared/academic-levels.ts:90-115` |
| Aplicar cargos reales | botón "Aplicar cargos reales a N estudiantes" | POST `/api/admin/cargos/desde-catalogo` `{producto_id, fecha_vencimiento}` | escritura (crea cargos; crea el concepto si no existe) | funciona; sin diálogo de confirmación antes de escribir (el botón dispara la mutación directo) | `:81-105,306-323`; `charges.ts:397-565` |
| Aviso de alumnos sin precio | bajo la lista | ninguno | lectura local | funciona (informativo) | `:119-120,273-277` |
| Explicación del proceso | tarjeta inferior | ninguno | texto estático | placeholder (solo texto) | `:330-363` |

- **Componentes compartidos que usa**: solo UI genérica y `shared/academic-levels` (`getAcademicLevel`, `NIVEL_NAMES`, `:12`) y `shared/school-date`.
- **Solapes detectados**:
  - **Misma función en otra vista**: `components/cargos-paneles.tsx:64-130` (`GeneracionDesdeCatalogo`, montada en `pages/cargos.tsx:428`) permite elegir un producto del catálogo y generar cargos con precio por nivel, pero llamando a otro endpoint, `POST /api/charges/generate` con `product_id` (`cargos-paneles.tsx:85-90`; servidor `guardian.ts:640,671-681`). Son dos rutas de servidor y dos pantallas para el mismo resultado.
  - Reutiliza `GET /api/products` y `GET /api/admin/students` que también usan Catálogo, Cargos, Becas (`/api/admin/students`) y otras vistas.
  - Duplica la lógica de mapeo grado -> nivel: cliente `getAcademicLevel(grado)` (default PRIMARIA) frente a servidor `levelFromNivelEscolar(nivel_escolar)` (sin default; omite alumnos sin nivel reconocible: `charges.ts:484-493`).
- **Observaciones para reestructurar** (propuesta):
  - Eliminar esta pantalla como destino de menú propio y ofrecer "Aplicar a alumnos" desde el Catálogo o desde Cargos (hoy hay tres entradas posibles: este menú, el panel de Cargos y la plantilla de importación).
  - Si se conserva la vista previa, que la calcule el servidor (modo `dry_run`, como hace `POST /api/charges/generate`: `guardian.ts:639`) para que el conteo y los precios mostrados coincidan con lo que se aplicará.
  - El servidor solo usa `fecha_vencimiento` si el concepto no tiene fecha configurada (`charges.ts:457-471`); la pantalla no avisa de esto.

---

#### Becas y Descuentos (`client/src/pages/becas.tsx`, 2139 líneas)
- **Ruta(s)**: `/becas` en bloque super_admin (`App.tsx:110`) y bloque de personal (`App.tsx:175`, con `OnboardingGuard`). Otros accesos: enlaces desde `centro-comandos.tsx:105,147`. Sin alias.
- **En menú lateral**: sí. "Becas y Descuentos", sección "Financiero" (`sidebar.tsx:154-162`). Permiso de menú `SCHOLARSHIPS.ASSIGN`: `super_admin`, `administrador_general` (`permissions.ts:173`), `administrador_campus` (`:237`), `contador_general` (`:282`). Admisiones, asistente y auxiliar contable (solo `SCHOLARSHIPS.READ`) no la ven.
- **Permiso de acceso real**: cliente: ninguno. Servidor: `GET /api/scholarships` exige `SCHOLARSHIPS.READ` (`admin.ts:531`); todas las demás llamadas exigen `SCHOLARSHIPS.ASSIGN` (`admin.ts:1404,1562,1681,1787,1835,1921`; `fiscal.ts:667,682,693,735,752,777`). Filtro por campus del JWT vía `students.campus_id` y tenant (`admin.ts:579-582`); `scholarship_types` y `scholarship_auto_rules` se filtran solo por `campus_id` (`admin.ts:1790-1792,1850`; `fiscal.ts:675,687,736`), sin `tenant_id` en la lectura.
- **Propósito**: administrar tipos de beca, asignar becas a alumnos (individual o por archivo), modificarlas/suspenderlas, y configurar el motor de reglas automáticas (hermanos).
- **Estructura de la pantalla**: encabezado con dos botones que abren diálogos: "Asignar Beca" (diálogo con pestañas "Individual" e "Importar Excel", `:936-1259`) y "Nuevo Tipo de Beca" (`:1261-1392`); 4 tarjetas KPI (`:1397-1441`); pestañas principales (`:1444-1450`): "Tipos de Becas" (`:1452-1532`), "Estudiantes con Becas" (`:1534-1609`), "Reglas automáticas" (componente `BecasReglaAuto`, `:1611-1614`, definido en `:25-226`) y "Reportes y Control" (`:1616-1739`). Diálogos adicionales: "Modificar asignación" (`:1743-1833`), "Suspender/Reactivar" (`:1835-1874`), "Documentos de Beca" (`:1877-2003`), "Estudiantes con [beca]" (`:2006-2137`).
- **Funcionalidades**:

| Función | Dónde | Endpoint | Escritura/lectura | Estado | Evidencia |
|---|---|---|---|---|---|
| Listar asignaciones de beca del campus (base de KPIs, pestañas y reportes) | al abrir | GET `/api/scholarships` | lectura | funciona | `becas.tsx:267-270`; `admin.ts:525-587` |
| Listar tipos de beca | al abrir | GET `/api/admin/scholarship-types` | lectura | funciona | `:271-274`; `admin.ts:1786` |
| Listar alumnos para el selector | al abrir | GET `/api/admin/students` | lectura | funciona | `:275-278`; `admin.ts:402` |
| Crear tipo de beca | "Nuevo Tipo de Beca" | POST `/api/admin/scholarship-types` | escritura | funciona | `:384-423,404-408`; `admin.ts:1834` |
| Editar tipo de beca (exige motivo de cambio de 10+ caracteres) | pestaña Tipos, botón Editar | PATCH `/api/admin/scholarship-types/:id` | escritura | funciona | `:792-807,1367-1377,1384`; `admin.ts:1920` |
| Asignar beca individual | "Asignar Beca" > Individual | POST `/api/admin/students/:studentId/beca` | escritura | funciona; avisa si ya había beca vigente | `:293-329,1097-1107`; `admin.ts:1402-1554` |
| Importar asignaciones por CSV/Excel | "Asignar Beca" > Importar Excel | POST `/api/import/data/becas/asignaciones` | escritura | parcial: el servidor solo acepta porcentaje (ver abajo); la barra de progreso salta de 0 a 100 sin avance real | `:496-560,1111-1256`; `payments.ts:462-668` |
| Descargar plantilla de asignaciones | Importar Excel, paso 1 | ninguno (se genera en el navegador) | lectura local | parcial: el ejemplo 2 usa `tipo_descuento=cantidad` y `valor_descuento=1500`, que el preflight rechaza (máx. 100) | `:426-494`; `financial-import.ts:30-36`; `financial-input.ts:53-57` |
| Modificar asignación (porcentaje, vigencias, motivos) | pestaña Estudiantes, "Modificar" | PATCH `/api/admin/scholarships/:id` | escritura | funciona | `:336-360,780-790,1743-1833`; `admin.ts:1561` |
| Suspender / reactivar asignación | pestaña Estudiantes, "Suspender"/"Reactivar" | PATCH `/api/admin/scholarships/:id/estado` | escritura | funciona | `:362-382,1835-1874`; `admin.ts:1680` |
| Ver estudiantes de un tipo de beca + exportar CSV | pestaña Tipos, "Ver Estudiantes" | ninguno (datos ya cargados; CSV en navegador) | lectura local | funciona | `:921-926,2006-2137` |
| Reglas automáticas: listar | pestaña Reglas automáticas | GET `/api/becas-auto/reglas` | lectura | funciona | `:33-35`; `fiscal.ts:680` (duplicada en `misc.ts:979`) |
| Reglas automáticas: crear (solo tipo "hermanos") | "Nueva regla" | POST `/api/becas-auto/reglas` | escritura | funciona | `:40-49,106-158`; `fiscal.ts:691-731` |
| Reglas automáticas: eliminar | papelera de la regla | DELETE `/api/becas-auto/reglas/:id` | escritura | funciona | `:51-54,213-216`; `fiscal.ts:733` |
| Alertas de revisión (beca automática mayor que la manual) | pestaña Reglas automáticas | GET `/api/becas-auto/alertas` | lectura | funciona | `:36-38,161-178`; `fiscal.ts:750` |
| Ejecutar motor de reglas | "Ejecutar motor" | POST `/api/becas-auto/ejecutar` | escritura | parcial: el toast siempre muestra el texto por omisión porque `apiRequest` devuelve un `Response` y se lee `r?.mensaje` sin hacer `.json()` | `:56-65`; `queryClient.ts:43-66`; `fiscal.ts:930-933` |
| Reporte mensual (Excel/PDF/Word) | pestaña Reportes, menú | ninguno | descarga generada en el navegador | simulado/parcial: "Excel" baja un CSV; "PDF" y "Word" bajan un `.txt` | `:814-875,862-868` |
| Calcular ahorro total / Auditar asignaciones / ACTIVA | pestaña Reportes, botones | ninguno | solo `toast` con cifras locales | simulado: no escriben ni consultan; "ACTIVA" solo muestra un aviso | `:877-919,1689-1714` |
| "Manual" (abre el diálogo de asignación) | pestaña Reportes | ninguno | abre diálogo | funciona (atajo) | `:906-912,1716-1723` |
| Documentos de la beca (requeridos, adicionales, subir) | pestaña Estudiantes, "Documentos" | ninguno | datos fijos | simulado: estados "Completo/Pendiente" escritos en el código; "Ver" y "Subir Documento" solo lanzan toasts de éxito | `:1877-2003` |
| Gráficas de distribución por tipo y por monto | pestaña Reportes | ninguno | lectura local | funciona; con 0 beneficiarios divide entre cero (NaN) | `:1620-1656` |

- **Componentes compartidos que usa**: `BecasReglaAuto` (local), `Tabs`, `Dialog`, `AlertDialog` (importado, sin uso visible), `Progress`, `DropdownMenu`; `createAuthenticatedRequest` (`lib/authUtils`) para la importación.
- **Solapes detectados**:
  - Importación masiva de becas por archivo en **tres** lugares: este diálogo (`becas.tsx:521`), el paso "becas" del asistente `configuracion-inicial.tsx:350-362` y el catálogo de plantillas de `importacion-datos.tsx:241-317`; los tres usan o intentan usar `/api/import/data/becas/...` (el tercero con ids de plantilla que el servidor no reconoce, ver Importación).
  - `GET /api/scholarships` también lo consume `pages/dashboard-admisiones.tsx:46`.
  - Asignación manual de becas y reglas automáticas conviven en la misma pantalla; el motor de reglas solo admite "hermanos" (`fiscal.ts:699-701`). El selector "Tipos disponibles" de la pantalla tiene una sola entrada (`becas.tsx:67-69`).
  - Los textos de descuentos por hermanos aparecen también como plantilla `descuentos_hermanos` en `importacion-datos.tsx:296-316`, sin soporte de servidor.
- **Código muerto / datos fijos**:
  - `becasYDescuentosMock` (8 becas ficticias) declarado en `becas.tsx:563-676` y nunca usado en el archivo (grep: solo aparece su declaración). Aproximadamente 110 líneas muertas.
  - `empresas_convenio` (`:1511-1516`) nunca existe en los objetos de `tiposCatalogo`; rama inalcanzable.
  - `hermanos_inscritos: 0` fijo (`:689`) y se muestra en cada tarjeta de estudiante (`:1565-1567`). Estado "Automática" del `Badge` (`:1545`) jamás se asigna.
  - `handleAuditAssignments` cuenta "Pendiente Renovación" (`:897`), estado que nunca se genera.
  - KPI "Tipos de Becas - Activos en el sistema" cuenta todos los tipos, activos o no (`:767`).
  - `monto_descuento_centavos` de `GET /api/scholarships` suma todos los cargos del alumno con beca (subconsulta por `student_id`, `admin.ts:566-575`), no por asignación: si un alumno tiene varias asignaciones vigentes, el ahorro se repite en cada una y el KPI "Ahorro Total" puede duplicarse (`becas.tsx:771-774`). `[NO VERIFICADO]` con datos reales.
- **Observaciones para reestructurar** (propuesta):
  - Separar en dos pantallas o secciones claras: (a) catálogo de tipos de beca + reglas automáticas (configuración), (b) asignaciones por alumno (operación diaria) y mandar el reporte a la sección de Reportes.
  - Retirar de la vista las funciones que son solo toasts (Calcular ahorro, Auditar, ACTIVA, Documentos) o conectarlas a servidor; hoy dan impresión de funcionalidad que no existe.
  - Centralizar la importación por archivo en un único lugar (ver Importación) y quitar los otros dos.
  - Corregir el tipo de descuento por cantidad: la plantilla lo ofrece pero ni la importación ni la asignación individual lo admiten (`admin.ts:1415-1420`).

---

#### Configuración del Sistema (`client/src/pages/configuracion.tsx`, 929 líneas)
- **Ruta(s)**: `/configuracion` en bloque super_admin (`App.tsx:116`) y bloque de personal (`App.tsx:178`, con `OnboardingGuard`; `/configuracion` **no** está en la lista de rutas sin guarda, `OnboardingGuard.tsx:29-39`). Sin alias.
- **En menú lateral**: sí. "Configuración", sección "Sistema" (`sidebar.tsx:199-207`). Permiso `SETTINGS.CONFIGURE`: `super_admin`, `administrador_general` (`permissions.ts:180`), `administrador_campus` (`:246`).
- **Permiso de acceso real**: cliente: ninguno. Servidor: `GET /api/institutional-info` solo exige autenticación, sin módulo ni acción (`users.ts:596-606`; filtra por `campus_id` del JWT); `POST /api/institutional-info` exige `SETTINGS.CONFIGURE` (`users.ts:609-619`). `GET /api/assistant/issue-reports` y `POST /api/assistant/health-check` exigen solo autenticación y que el usuario tenga tenant y campus (`assistant.ts:542-547,589-596`): ningún permiso de módulo. Esos dos filtran por tenant y campus del JWT.
- **Propósito (real)**: guardar datos institucionales y logo del campus, y ejecutar un health-check del asistente. El resto de la pantalla son campos de muestra.
- **Estructura de la pantalla**: encabezado con botón "Guardar Cambios" (`:180-189`) y 6 pestañas (`:191-199`): General (`:201-356`), Institución (`:358-482`), Pagos (`:484-567`), Fiscal (`:569-632`), Seguridad (`:635-680`), Diagnóstico (`:683-686`, componente `AssistantDiagnosticPanel`, `:718-929`).
- **Funcionalidades**:

| Función | Dónde | Endpoint | Escritura/lectura | Estado | Evidencia |
|---|---|---|---|---|---|
| Cargar datos institucionales | pestaña Institución | GET `/api/institutional-info` | lectura | funciona | `configuracion.tsx:44-75`; `users.ts:596` |
| Guardar datos institucionales y logo (RFC, dirección fiscal, ciudad, CP, teléfono, correo, sitio web, nombre legal, logo) | botón "Guardar Cambios" (encabezado y Vista previa del logo) | POST `/api/institutional-info` | escritura | funciona (el servidor valida formato de RFC y correo) | `:134-176,185,466`; `users.ts:609-660` |
| Subir/eliminar logo (máx. 2 MB, se envía como data URL) | pestaña Institución | mismo POST | escritura | funciona; el logo se guarda al pulsar guardar, aunque el aviso dice "se guardarán automáticamente" | `:85-132` |
| Pestaña General: nombre del sistema, zona horaria, moneda, mantenimiento, ciclo escolar, estado del ciclo, fechas del ciclo, niveles, notificaciones, recordatorios | pestaña General | ninguno | no guarda | placeholder: inputs con `defaultValue` sin handler ni envío | `:201-356` |
| Pestaña Pagos: pasarela, pagos parciales, recargo por mora, pronto pago, métodos habilitados | pestaña Pagos | ninguno | no guarda | placeholder | `:484-567` |
| Pestaña Fiscal: PAC, .cer, .key, contraseña, régimen, CP de expedición, CFDI automático | pestaña Fiscal | ninguno | no guarda (los campos de archivo no tienen `onChange`) | placeholder | `:569-632` |
| Pestaña Seguridad: sesión, intentos de login, contraseña, 2FA, auditoría | pestaña Seguridad | ninguno | no guarda | placeholder | `:635-680` |
| Health-check del sistema | pestaña Diagnóstico | POST `/api/assistant/health-check` | lectura (ejecuta diagnósticos) | funciona | `:744-757`; `assistant.ts:589-612` |
| Historial de reportes del asistente | pestaña Diagnóstico | GET `/api/assistant/issue-reports` | lectura | funciona | `:731-742`; `assistant.ts:542-583` |

- **Componentes compartidos que usa**: `useInstitution` (nombre y logo del encabezado/menú, `use-institution.tsx`), `useAcademicFilter` helpers (`generateCiclosList`, `getCurrentCiclo`, solo para listar ciclos en el selector no persistido). `AssistantDiagnosticPanel` es local.
- **Solapes detectados**:
  - **Datos de la escuela**: se capturan aquí (POST `/api/institutional-info`, tabla `institutional_settings` vía `storage.saveInstitutionalSettings`, `storage.ts:1404-1424`) y otra vez en el paso 1 del asistente (`configuracion-inicial.tsx:700-763`, POST `/api/admin/configuracion/escuela`, misma tabla `institutional_settings`, `misc.ts:1069-1090`). Dos endpoints distintos escriben la misma tabla; el del asistente no valida RFC ni correo y además actualiza `campuses.nombre` (`misc.ts:1064-1067`).
  - **Pagos**: la pestaña "Pagos" imita la configuración que sí funciona en `configuracion-pagos-completa.tsx` (recargos, pasarela Stripe); en esta pantalla es decorativa. El texto "Recargo por mora (%) 10" y "Descuento por pronto pago 5" no corresponden a ningún dato real.
  - **Fiscal**: la configuración fiscal operativa está en `fiscal-contable.tsx` (`/api/fiscal/config-automatica`, `/api/fiscal/registrar-organizacion`, `fiscal-contable.tsx:198,282,303`).
  - **Seguridad / 2FA**: el 2FA real se administra en `profile.tsx` y `required-two-factor.tsx`; la política de sesión real está en servidor/SSO. La pestaña no se conecta a ninguno.
  - El enlace del asistente "Configura tus conceptos de cobro aquí (Ajustes Institucionales)" (`configuracion-inicial.tsx:193-196`) apunta a `/configuracion`, pero en esta pantalla **no hay conceptos** (los conceptos están en `/configuracion-pagos-completa`, pestaña Conceptos).
- **Código muerto**: estado local `conceptosPersonalizados`, `nuevoConcepto`, `categoriaSeleccionada`, `editandoConcepto` (`configuracion.tsx:34-41`) sin uso; iconos importados sin uso (`:14`); `campusName`/`setCampusName` desestructurados sin uso (`:78,81`). Datos de muestra fijos como valores iniciales (RFC "CSP123456789", dirección, teléfono, correo, `:24-30`); se sobrescriben cuando hay datos guardados (`:56-65`). El nombre de campus que muestra el menú es una constante `"Campus Principal"` (`use-institution.tsx:21,47,58`), no viene de la tabla `campuses`.
- **Observaciones para reestructurar** (propuesta):
  - Dejar en `/configuracion` solo lo que existe (Institución + Diagnóstico) y mover Pagos/Fiscal/Seguridad a sus pantallas reales, o eliminar las cuatro pestañas de relleno (General, Pagos, Fiscal, Seguridad).
  - Fusionar "Institución" con el paso "Escuela" del asistente: un solo formulario y un solo endpoint.
  - Pedir un permiso en `health-check` e `issue-reports` (hoy cualquier usuario autenticado con campus puede ejecutar el diagnóstico completo, `assistant.ts:589-612`).

---

#### Configuración de Pagos (`client/src/pages/configuracion-pagos-completa.tsx`, 1947 líneas)
- **Ruta(s)**: `/configuracion-pagos-completa` en bloque super_admin (`App.tsx:124`) y bloque de personal (`App.tsx:180`). Esta ruta **sí** está en la lista sin guarda de onboarding (`OnboardingGuard.tsx:38`). Admite `?stripe=completado|refresco` al regresar de Stripe (`configuracion-pagos-completa.tsx:221-248`).
- **En menú lateral**: sí. "Configuración de Pagos", sección "Sistema" (`sidebar.tsx:208-216`). Permiso `SETTINGS.CONFIGURE`: `super_admin`, `administrador_general`, `administrador_campus`.
- **Permiso de acceso real**: cliente: solo oculta el botón de conexión de Stripe y la consulta de estado si no hay `SETTINGS.CONFIGURE` (`:181-183,194,1857,1891-1895`). Servidor: conceptos `CONCEPTS.READ` (GET) y `CONCEPTS.CONFIGURE` (POST/PUT/DELETE) (`guardian.ts:1312,1339,1374,1407`); fechas, periodos y recargos: **lectura exige `SETTINGS.READ`** (`guardian.ts:1472,1688,1840`) y escritura `SETTINGS.CONFIGURE` (`guardian.ts:1520,1600,1661,1720,1784,1818,1915,2000,2112`); Stripe: `SETTINGS.CONFIGURE` en las tres rutas (`campus-payment.ts:255,391,445`). Filtros: conceptos GET por campus+tenant (`guardian.ts:1324-1326`); conceptos PUT/DELETE solo por `campus_id` (`guardian.ts:1394,1417`); recargos con campus+tenant (`guardian.ts:2118-2119`).
  - Hallazgo de permisos por lectura estática: `SETTINGS.READ` solo está asignado a `administrador_campus` (`permissions.ts:245`) y a super_admin por la regla general (`:416`); `administrador_general` solo tiene `SETTINGS.CONFIGURE` (`:180`). Por tanto, para `administrador_general` las listas de fechas, periodos y recargos responderían 403 aunque pueda guardar. `[NO VERIFICADO en ejecución]`; debe probarse con ese rol.
- **Propósito**: configurar cómo se cobra: calendario de vencimientos, reglas de recargo, catálogo de conceptos de pago y la cuenta Stripe Connect del campus.
- **Estructura de la pantalla**: 4 pestañas (`:804-822`): "Fechas de Vencimiento" (lista + diálogo `:824-1008`, y tarjeta "Calendario de periodos largos" `:1009-1097`), "Reglas de Recargo" (lista + diálogo `:1100-1503`), "Conceptos" (lista agrupada por categoría + diálogos `:1505-1767`), "Stripe Connect" (`:1770-1898`); diálogo de eliminación de concepto (`:1901-1945`).
- **Funcionalidades**:

| Función | Dónde | Endpoint | Escritura/lectura | Estado | Evidencia |
|---|---|---|---|---|---|
| Listar fechas de vencimiento (día del mes + meses) | pestaña Fechas | GET `/api/payment-config/due-dates-complete` | lectura | funciona (ver nota de permiso SETTINGS.READ) | `:257-260`; `guardian.ts:1469` |
| Crear/editar/eliminar fecha de vencimiento | pestaña Fechas | POST/PUT/DELETE `/api/payment-config/due-dates-complete[/:id]` | escritura | funciona | `:272-300,431-451,594-614`; `guardian.ts:1517,1597,1658` |
| Calendario de periodos largos (inscripción/materiales por ciclo) crear/editar/activar/eliminar | tarjeta de pestaña Fechas | GET/POST/PUT/DELETE `/api/payment-config/due-date-periods[/:id]` | lectura y escritura | funciona; solo lista conceptos anual/semestral/cuatrimestral | `:261-263,301-339,1017-1095`; `guardian.ts:1686,1718,1782,1817` |
| Listar reglas de recargo | pestaña Recargos | GET `/api/payment-config/surcharge-rules-complete` | lectura | funciona | `:266-269`; `guardian.ts:1838` |
| Crear/editar/eliminar regla de recargo (porcentaje fijo, por tramos, monto fijo; acumulación mensual; tope; fines de semana y festivos) | pestaña Recargos | POST/PUT/DELETE `/api/payment-config/surcharge-rules-complete[/:id]` | escritura | funciona | `:342-370,454-474,616-697`; `guardian.ts:1912,1994,2104` |
| Listar conceptos | pestaña Conceptos | GET `/api/concepts` | lectura | funciona | `:251-254`; `guardian.ts:1310` |
| Crear/editar concepto (nombre, categoría, periodicidad mensual/anual/eventual, monto, IVA) | pestaña Conceptos | POST/PUT `/api/concepts[/:id]` | escritura | funciona; solo conceptos de categoría "otros" (o personalizada) son editables, los de categorías base se marcan "Sistema" | `:373-403,699-731,1713-1755`; `guardian.ts:1336,1371` |
| Eliminar concepto | pestaña Conceptos | DELETE `/api/concepts/:id` | escritura | funciona; el servidor responde 409 si hay cargos, fechas o recargos dependientes, pero el texto del diálogo dice que se borrarán también esas configuraciones | `:406-428,1901-1945`; `guardian.ts:1429-1450` |
| Crear categoría personalizada de concepto | pestaña Conceptos, "Nueva Categoría" | ninguno | solo estado local (se pierde al recargar) | placeholder/parcial: el concepto sí guarda su `tipo`, pero el nombre y color de la categoría no se guardan | `:124,738-775,778-780` |
| Estado de Stripe Connect | pestaña Stripe | GET `/api/admin/campus-payment/estado` | lectura (puede sincronizar con Stripe) | funciona | `:186-196`; `campus-payment.ts:438-` |
| Conectar / continuar onboarding de Stripe | botón "Conectar Stripe" | POST `/api/admin/campus-payment/conectar-stripe` | escritura (redirige a Stripe) | funciona | `:199-218`; `campus-payment.ts:249-` |
| Refrescar enlace de onboarding de Stripe | retorno `?stripe=refresco` | POST `/api/admin/campus-payment/refresh-link` | escritura | funciona | `:229-246`; `campus-payment.ts:382-` |

- **Componentes compartidos que usa**: `useAuth`, `hasPermission` de `@shared/permissions` (cliente, `:18,181`), `apiRequest`, `queryClient`, `toast` directo.
- **Solapes detectados**:
  - **Conceptos**: se administran aquí (`/api/concepts`) y también se crean automáticamente desde el Catálogo/Asignación de precios (`charges.ts:438-449`) y existe otro endpoint de alta `POST /api/admin/concepts` (`charges.ts:56`) cuyo único consumidor de lectura en el cliente es `planes-pago.tsx:81-82` (el POST no lo usa ninguna vista leída). Además `/api/concepts` lo consumen `cargos.tsx:85-87` y `reportes.tsx:31`.
  - **Recargos y pasarela de pago** también aparecen como placeholders en `configuracion.tsx:484-567` (pestaña Pagos).
  - **Calendario de vencimientos**: la plantilla "Calendario de Vencimientos" de `importacion-datos.tsx:195-216` describe lo mismo que la pestaña Fechas (sin soporte de importación en servidor).
  - El asistente `configuracion-inicial.tsx:978-994` envía al usuario a `/configuracion` para configurar conceptos, cuando la pantalla correcta es esta.
- **Bug probable (JSX)**: en la pestaña Conceptos, los dos diálogos están mal anidados: `<Dialog open={showConceptoModal}>` (`:1515`) abre el segundo `<Dialog open={showCategoriaModal}>` (`:1522`) sin cerrarse. El contenido del formulario de concepto (`<DialogContent>` en `:1529`) queda dentro del diálogo de categoría y el formulario de categoría (`:1628`) dentro del diálogo de concepto (cierres en `:1625` y `:1688`). Por la estructura, "Nuevo Concepto" y "Editar" (que hacen `setShowConceptoModal(true)`) abrirían el formulario de categoría, y "Nueva Categoría" abriría el de concepto. `[NO VERIFICADO en ejecución]`; confirmar en el navegador antes de tratarlo como defecto.
- **Otras observaciones de código**: el formulario de concepto dice "Incluye IVA" (`:1603`) pero la lista muestra "(+ IVA)" (`:1722`) y la simulación del asistente suma 16 % encima (`misc.ts:1300`): la semántica del IVA no es consistente. El selector de periodicidad solo ofrece mensual/anual/eventual (`:1578-1580`) mientras el calendario de periodos largos filtra por anual/semestral/cuatrimestral (`:1030`): semestral y cuatrimestral no se pueden crear desde esta pantalla.
- **Observaciones para reestructurar** (propuesta):
  - Esta pantalla es la de configuración de cobro con más funcionalidad real; conviene que sea el único lugar para: conceptos (y productos, ver Catálogo), calendario de vencimientos, recargos y Stripe.
  - Dejar Stripe Connect y el estado de pasarela en una sección "Pasarela de pago" (hoy está como pestaña de una pantalla de "Pagos").
  - Persistir categorías de concepto (tabla o enumeración en servidor) o quitar "Nueva Categoría".
  - Revisar permisos: homologar el permiso de lectura con el de escritura (`SETTINGS.CONFIGURE`) para `administrador_general`.

---

#### Centro de Implementación / Configuración inicial (`client/src/pages/configuracion-inicial.tsx`, 1094 líneas)
- **Ruta(s)**: `/configuracion-inicial` **solo** en el bloque de personal (`App.tsx:179`). No existe en el bloque super_admin: ahí cae en el catch-all `AdminDashboard` (`App.tsx:135`). Destino de la redirección automática del `OnboardingGuard` cuando `campuses.onboarding_completado` es falso (`OnboardingGuard.tsx:55-57`).
- **En menú lateral**: no. Solo se llega por redirección del guard, por URL, o por la ruta de "Revisar pasos" una vez completado el onboarding.
- **Permiso de acceso real**: cliente: ninguno en la página. Servidor: todas las rutas de onboarding exigen `SETTINGS.CONFIGURE` y filtran por `campus_id` del JWT (`misc.ts:1047,1101,1125,1147,1188,1277`). Quien no tenga ese permiso recibe 403 y el guard lo deja pasar (`OnboardingGuard.tsx:50-52,69-70`); por tanto el onboarding solo bloquea a roles con `SETTINGS.CONFIGURE` (administrador_general, administrador_campus).
- **Propósito**: asistente guiado de 8 pasos para dejar operativo un campus nuevo: escuela, alumnos, familias, becas, adeudos migrados, validación, simulación de cargos y activación.
- **Estructura de la pantalla**: encabezado con enlace a `/configuracion` (`:190-197`); barra de progreso con 8 pasos (`:199-244`); tarjeta del paso activo (`:247-269`) cuyo contenido depende del paso (`StepContent`, `:317-387`); controles Atrás / Confirmar y continuar (`:272-300`). Si `completado` es verdadero muestra "Configuración completada" con "Ir al dashboard" y "Revisar pasos" (`:166-180`).
- **Funcionalidades**:

| Función | Dónde | Endpoint | Escritura/lectura | Estado | Evidencia |
|---|---|---|---|---|---|
| Leer progreso persistido | al abrir | GET `/api/admin/configuracion/onboarding-status` | lectura | funciona | `configuracion-inicial.tsx:79-88`; `misc.ts:1099-1120` |
| Marcar paso completado | cada paso | PATCH `/api/admin/configuracion/onboarding-step/:stepId` | escritura | funciona | `:99-110`; `misc.ts:1145-1179` |
| Paso 1 Escuela (nombre legal, RFC, dirección, teléfono, correo) | paso "escuela" | POST `/api/admin/configuracion/escuela` | escritura | funciona; el selector "Proveedor PAC" no se guarda (el servidor lo ignora) | `:700-763`; `misc.ts:1044-1094,1057-1058` |
| Pasos 2 a 5: importar alumnos / familias / becas / adeudos con descarga de plantilla, vista previa (dry run), confirmación y "Omitir" | pasos "alumnos", "familias", "becas", "adeudos" | GET `/api/import/template/{categoría}/{id}`; POST `/api/import/data/estudiantes/estudiantes`, `/familias/tutores`, `/becas/asignaciones`, `/adeudos/migrados` (con `?dry_run=true` en la vista previa) | lectura y escritura | funciona; el paso solo se marca si importó 1+ filas, o por "Omitir" | `:322-376,414-691`; `payments.ts:222,462` |
| Paso 6 Validación de integridad | paso "validar" | GET `/api/admin/configuracion/validacion-onboarding` | lectura | funciona; ver observación sobre becas | `:776-895`; `misc.ts:1186-1269` |
| Paso 7 Simulación de cargos | paso "simular" | GET `/api/admin/configuracion/simulacion-cargos` | lectura | funciona; supone que todos los conceptos aplican a todos los alumnos activos | `:918-1078`; `misc.ts:1275-1330` |
| Paso 8 Activar plataforma | paso "activar" | PATCH `.../onboarding-step/activar` + POST `/api/admin/configuracion/completar-onboarding` | escritura | funciona; el cuerpo del paso es un texto genérico (`PlaceholderStep`) | `:138-156,1080-1094`; `misc.ts:1123-1137` |

- **Componentes compartidos que usa**: `OnboardingGuard` + `use-onboarding.ts` (consulta compartida `["onboarding-status"]`). `ImportStep`, `ValidacionStep`, `SimulacionStep`, `EscuelaForm` son locales.
- **Solapes detectados**:
  - **Importación**: los cuatro pasos 2-5 repiten la misma función de `importacion-datos.tsx` (misma ruta `/api/import/data/...`, misma lógica de vista previa dry run y confirmación) y de `becas.tsx` (becas) y `familias.tsx:334-405` (familias/tutores).
  - **Escuela**: duplica el formulario Institución de `configuracion.tsx` (ver arriba), con otro endpoint.
  - **Validación**: duplica en concepto `data-validation-report.tsx` (`GET /api/validation/run`, `payments.ts:1336`) con otras reglas (el wizard revisa familias, correos, becas fuera de campus y adeudos con monto 0; el reporte revisa CURP duplicados, grados, conceptos obligatorios y precios).
  - **Simulación de cargos**: no tiene equivalente exacto, pero adelanta lo que hacen `Cargos` (generar mensual) y `Asignación de Precios`.
- **Defectos de lectura**:
  - Los enlaces a `/configuracion` (`:193`, `:989`) caen en la lista de rutas con guarda: mientras el onboarding esté incompleto, `/configuracion` redirige de vuelta a `/configuracion-inicial` (`OnboardingGuard.tsx:29-39,55-57`), así que el enlace no lleva a ningún lado. La pantalla correcta para conceptos (`/configuracion-pagos-completa`) sí está exenta.
  - El paso "escuela" no está en `SELF_MANAGED_STEP_IDS` (`:45`), por lo que el botón externo "Confirmar y continuar" (`:291-295`) marca el paso como completado sin guardar el formulario.
  - La validación `becasHuerfanas` consulta todas las becas de alumnos de **otros** campus del mismo tenant (`misc.ts:1236-1244`), no las mal asignadas: en un tenant con varios campus daría un error bloqueante en cualquier campus. `[NO VERIFICADO en ejecución]`.
  - Las consultas de validación y simulación filtran por `campus_id` y no por `tenant_id` (`misc.ts:1197-1204,1282-1293`).
- **Observaciones para reestructurar** (propuesta):
  - Convertirlo en el único flujo de "alta del campus" que *reutilice* los componentes de Configuración (Institución, Conceptos, Fechas) y de Importación en lugar de duplicarlos; hoy es una cuarta copia.
  - Añadir un acceso en el menú (o en Configuración) para reabrirlo; ahora no existe entrada de menú.
  - Corregir los enlaces a `/configuracion` para que apunten a `/configuracion-pagos-completa` y que el paso "escuela" no pueda marcarse sin guardar.

---

#### Importación de Datos (`client/src/pages/importacion-datos.tsx`, 927 líneas)
- **Ruta(s)**: `/importacion-datos` en bloque super_admin (`App.tsx:132`) y bloque de personal (`App.tsx:182`, con `OnboardingGuard`). Sin alias. Existe el alias de menú ausente `/migracion` (ver sección siguiente).
- **En menú lateral**: sí. "Importación de Datos", sección "Sistema" (`sidebar.tsx:172-180`). Permiso de menú `SYSTEM.IMPORT`: solo `super_admin` y `administrador_general` (`permissions.ts:195`). `administrador_campus` no la ve (`permissions.ts:247` solo `SYSTEM.READ`) aunque sí podría llamar a los endpoints de importación por plantilla con `STUDENTS.IMPORT`/`FAMILIES.CREATE`.
- **Permiso de acceso real**: cliente: ninguno. Servidor: descarga de plantillas `GET /api/import/template/:category/:templateId` solo exige autenticación (`payments.ts:222`); importación `POST /api/import/data/:category/:templateId` exige un permiso distinto por plantilla: becas/asignaciones `SCHOLARSHIPS.ASSIGN`, estudiantes/estudiantes `STUDENTS.IMPORT`, estudiantes/tutores y familias/tutores `FAMILIES.CREATE`, adeudos/migrados `CHARGES.CREATE` (`payments.ts:477-496`); cualquier otra combinación responde 400 "Template de importación no reconocido" (`payments.ts:497`). Filtros: campus y tenant del JWT (`payments.ts:470-471` y consultas por plantilla). El reporte de validación exige `SYSTEM.IMPORT` (`payments.ts:1338`).
- **Propósito**: descargar plantillas, subir archivos CSV/Excel, ver una vista previa real (sin guardar) y confirmar la importación; más un reporte de validación de datos.
- **Estructura de la pantalla**: encabezado con botón "Actualizar Status" (`:458-469`); bloque `MigrationDashboard` (en realidad `unavailable-feature`, `:472`); tarjeta informativa "Sistema de Vinculación Familiar" (`:475-602`); tarjeta "Resumen de Migración" con barras de progreso (`:605-635`); 4 pestañas (`:638-651`): "Estudiantes y Familias", "Conceptos y Precios", "Becas y Descuentos" (cada una con 3 tarjetas de plantilla, y por tarjeta un diálogo de importación, `:653-919`) y "Validación de Datos" (`:922-924`, componente `DataValidationReport`).
- **Funcionalidades**:

| Función | Dónde | Endpoint | Escritura/lectura | Estado | Evidencia |
|---|---|---|---|---|---|
| Descargar plantilla de cada tarjeta | botón "Descargar Template" | GET `/api/import/template/{categoría}/{plantilla}` | lectura | parcial: el servidor devuelve CSV pero el cliente lo guarda como `.xlsx`; y para 3 de 9 plantillas responde 400 | `importacion-datos.tsx:322-355,338`; `payments.ts:222-436` |
| Vista previa real (dry run) | diálogo "Importar Datos" > "Generar vista previa" | POST `/api/import/data/{categoría}/{plantilla}?dry_run=true` | lectura (transacción que se revierte) | parcial: funciona solo para 2 de 9 tarjetas (estudiantes/estudiantes, estudiantes/tutores) | `:373-428`; `payments.ts:538-546,1179-1183` |
| Confirmar importación | diálogo > "Confirmar Importación" (se habilita solo tras la vista previa del mismo archivo y plantilla) | POST `/api/import/data/{categoría}/{plantilla}` | escritura | parcial: igual que la vista previa | `:431-453,873-879`; `payments.ts:1184-1213` |
| Tarjeta Registro de Estudiantes (`estudiantes/estudiantes`) | pestaña Estudiantes y Familias | las dos anteriores | escritura | funciona | `:77-100`; `payments.ts:484,670` |
| Tarjeta Tutores y Responsables (`estudiantes/tutores`) | misma pestaña | las dos anteriores | escritura | funciona | `:101-123`; `payments.ts:487,789` |
| Tarjeta Relaciones Estudiante-Tutor (`estudiantes/relaciones`) | misma pestaña | las dos anteriores | no existe en servidor | placeholder: plantilla descargable pero la importación responde 400 | `:124-161`; `payments.ts:477-497` |
| Tarjetas Catálogo de Conceptos, Calendario de Vencimientos, Cargos Extraordinarios (`financiero/*`) | pestaña Conceptos y Precios | las dos anteriores | no existe en servidor | placeholder: plantillas descargables, importación 400 | `:171-238`; `payments.ts:477-497` (no hay rama `financiero`) |
| Tarjetas Tipos de Becas, Asignaciones de Becas (`becas/asignaciones_becas`), Descuentos por Hermanos | pestaña Becas | las dos anteriores | no existe en servidor | placeholder: el id es `asignaciones_becas` pero el servidor solo conoce `becas/asignaciones`; descarga y carga fallan | `:248-316`; `payments.ts:223-333,481` |
| Resumen de Migración (barras por categoría) | tarjeta | ninguno | datos fijos | simulado: todas las plantillas tienen `status: 'pending'` y nunca cambia, siempre muestra 0/3 | `:46,99,617-632` |
| "Actualizar Status" | encabezado | ninguno | sin `onClick` | placeholder | `:465-468` |
| Bloque `MigrationDashboard` | debajo del encabezado | ninguno | texto fijo | placeholder: renderiza `UnavailableFeature` ("No disponible por ahora" y un botón deshabilitado) | `:27,472`; `unavailable-feature.tsx:1-10` |
| Tarjeta "Sistema de Vinculación Familiar" (ejemplo de 3 archivos y reglas) | tarjeta | ninguno | texto fijo | placeholder informativo | `:475-602` |
| Reporte de validación de datos | pestaña Validación | GET `/api/validation/run` | lectura | funciona para estudiantes y conceptos/precios; "IVA" y "Becas y Descuentos" salen como "no evaluado"; "Acciones recomendadas" son texto fijo (menciona "3 becas asignadas a estudiantes inexistentes") | `data-validation-report.tsx:51-55,275-300`; `payments.ts:1336-1495` |

- **Componentes compartidos que usa**: `data-validation-report.tsx` (302 líneas), `unavailable-feature.tsx` (como `MigrationDashboard`), `getAuthToken` de `lib/authUtils`.
- **Solapes detectados**:
  - **Misma importación en cuatro pantallas**: aquí, `configuracion-inicial.tsx` (pasos 2-5, `:322-376`), `becas.tsx` (diálogo `:1111-1256`) y `familias.tsx` (`:334-405`, `familias/tutores`). Todas usan `/api/import/data/...`; solo `familias.tsx` y el asistente usan `familias/tutores` y `adeudos/migrados`, que esta pantalla ni muestra.
  - Plantillas que el servidor sí ofrece pero esta pantalla no lista: `adeudos/migrados` y `familias/tutores` (`payments.ts:262-333`, `:478-496`).
  - Catálogo duplicado de plantillas: la definición de columnas/ejemplos está copiada en el cliente (`importacion-datos.tsx:69-319`) y en el servidor (`payments.ts:227-368`), ya con diferencias (el cliente agrega `id_referencia` y `nombre_estudiante`/`nombre_tutor`; el servidor no).
  - El reporte de validación se parece al paso 6 del asistente (ver Configuración inicial).
- **Funciones vigentes frente a no vigentes**: vigentes (conectadas a servidor): descarga de plantillas de `estudiantes/*`, importación de `estudiantes/estudiantes` y `estudiantes/tutores` con vista previa y confirmación, y el reporte de validación. No vigentes: 7 de las 9 tarjetas (relaciones, 3 financieras, 3 de becas) no pueden importar, el "Resumen de Migración", "Actualizar Status", `MigrationDashboard`.
- **Código muerto**: iconos y componentes importados sin uso (`Textarea`, `DialogTrigger` sí se usa; `FileText`, `RefreshCw` se usan; `Textarea` no, `:11`). Dentro de `templateCategories` `sampleData` se define por plantilla pero no se muestra en la pantalla (solo `columns`, `validations`). `[NO VERIFICADO]` el resto de importaciones sin uso (no se corrió el linter).
- **Observaciones para reestructurar** (propuesta):
  - Una sola pantalla "Importaciones" que lea del servidor la lista de plantillas realmente soportadas (hoy hay desfase cliente/servidor) y que sea la única entrada para estudiantes, familias, becas y adeudos; el asistente y las pantallas de Becas y Familias solo enlazarían a ella con la plantilla preseleccionada.
  - Quitar las 7 tarjetas sin soporte, el resumen de progreso falso y el botón "Actualizar Status", o implementar su lado servidor.
  - Corregir la extensión de descarga (`.csv`) o generar de verdad `.xlsx` en el servidor.
  - Dar el permiso `SYSTEM.IMPORT` a `administrador_campus` o ajustar el menú: hoy puede importar por la API pero no ve la pantalla.

---

#### Ruta `/migracion` y `/migration-refeerence` (`client/src/components/unavailable-feature.tsx`, 10 líneas)
- **Ruta(s)**: `/migracion` solo en el bloque super_admin (`App.tsx:133`); `/migration-refeerence` solo en el bloque de personal (`App.tsx:190`). Ambas renderizan el componente importado como `MigrationRefeerence` (`App.tsx:48`), que es `UnavailableFeature`. Para super_admin, `/migration-refeerence` cae en `AdminDashboard` (`App.tsx:135`); para el resto, `/migracion` cae en `NotFound` (`App.tsx:203`). Ninguna redirige.
- **En menú lateral**: no. Ningún enlace en el cliente apunta a estas rutas (grep sin coincidencias salvo `App.tsx` y el comentario de `OnboardingGuard.tsx:12,34`).
- **Permiso de acceso real**: ninguno en cliente; la página no hace llamadas. `/migration-refeerence` está exenta del onboarding (`OnboardingGuard.tsx:34`).
- **Propósito**: marcador de posición de la antigua herramienta de migración.
- **Estructura de la pantalla**: una sección con el texto "No disponible por ahora" y un botón deshabilitado (`unavailable-feature.tsx:3-8`).
- **Funcionalidades**:

| Función | Dónde | Endpoint | Escritura/lectura | Estado | Evidencia |
|---|---|---|---|---|---|
| Mostrar aviso de función no disponible | toda la pantalla | ninguno | n/a | placeholder | `unavailable-feature.tsx:1-10` |

- **Componentes compartidos que usa**: el propio `UnavailableFeature` se reutiliza en `importacion-datos.tsx:472` y `fiscal-contable.tsx:719`.
- **Solapes detectados**: en el servidor, `/api/migration/status|reset|progress|download` y `/api/validation/report` responden 501 "NO_DISPONIBLE" (`payments.ts:1269-1273,1328-1331,1499`; `unavailable-feature.ts:5-12`), mientras `/api/migration/projects`, `/api/migration/project/:id`, `/api/migration/start` y `/api/migration/validate-token` sí responden pero no tienen consumidor visible en las vistas leídas (`/api/migration/start` devuelve un `sessionId` fabricado sin crear nada, `payments.ts:1315-1325`). El hook `client/src/hooks/use-migration-status.tsx` no lo importa ningún archivo (grep): código muerto.
- **Observaciones para reestructurar** (propuesta): eliminar las dos rutas y el nombre `MigrationRefeerence` (con error tipográfico), el hook `use-migration-status.tsx`, y los endpoints `/api/migration/*` sin uso; mantener `UnavailableFeature` solo si otra pantalla lo necesita.

---

#### Configuración Demo (`client/src/pages/demo-setup.tsx`, 269 líneas)
- **Ruta(s)**: `/demo-setup` aparece tres veces en `App.tsx`: (1) **ruta pública superior** (`App.tsx:226`), evaluada antes de `AuthenticatedRoutes`, por lo que se sirve a cualquier visitante, con o sin sesión; (2) dentro del bloque de personal (`App.tsx:193`), inalcanzable en la práctica porque el `Switch` superior ya la resuelve; (3) no existe en el bloque super_admin. Está exenta del onboarding (`OnboardingGuard.tsx:33`).
- **En menú lateral**: no.
- **Permiso de acceso real**: cliente: ninguno (la página y el aviso de borrado se muestran sin sesión). Servidor: `POST /api/demo/seed` solo se registra si `APP_ENV !== "production"` (`server/routes/demo-seed.ts:8`); además exige `requireSuperAdmin` y `ALLOW_DEMO_SEED=true` (`demo-seed.ts:16-21`) y el seed revisa entorno y marcador de base antes de borrar (`demo-seed.ts:9-15,28-33`; la guarda vive en `seedDemoData`, `[NO VERIFICADO]` su contenido, no abrí `seed-demo.ts`). El registro de la ruta se hace en `server/routes/system.ts:21`.
- **Propósito**: poblar la base con datos de demostración y mostrar credenciales y tarjetas de prueba para recorrer la plataforma.
- **Estructura de la pantalla**: encabezado y botón "Cargar datos demo" con advertencia de borrado total (`:42-97`); tarjetas condicionadas al resultado: casos destacados, usuarios administrativos, tutores, tarjetas de prueba Stripe, conteo por tabla y log (`:100-265`).
- **Funcionalidades**:

| Función | Dónde | Endpoint | Escritura/lectura | Estado | Evidencia |
|---|---|---|---|---|---|
| Cargar datos demo (borra y reemplaza) | botón "Cargar datos demo" | POST `/api/demo/seed` | escritura destructiva | funciona solo fuera de producción y con las guardas de arriba; en producción la ruta no existe (la página sí se sirve) | `demo-setup.tsx:15-29,63-80`; `demo-seed.ts:8-33` |
| Mostrar credenciales demo, copiar correo | tarjetas tras el resultado | ninguno | lectura local de la respuesta | funciona (muestra contraseñas devueltas por el seed) | `:100-203` |
| Tarjetas de prueba de pago | tarjeta inferior | ninguno | texto fijo | placeholder informativo | `:205-228` |
| Conteo por tabla y log | tarjetas tras el resultado | ninguno | lectura de la respuesta | funciona | `:232-265` |

- **Componentes compartidos que usa**: UI genérica, `apiRequest`.
- **Solapes detectados**: ninguno de ruta de API con otras vistas. Texto fijo con una contraseña común de demo en el código del cliente (`demo-setup.tsx:173`) y la ruta de portal "/portal-padres" (`:172`), que no existe en `App.tsx` (las rutas de tutores son `/acceso-padres` y `/portal-3clics`, `App.tsx:225,187`).
- **Hallazgos de seguridad** (para el equipo):
  - La contraseña de demo está escrita en el bundle del cliente (`demo-setup.tsx:173`) y también en `server/seed-demo.ts` y `server/tests/audit-log.test.ts` (grep). Es contraseña de demo, no de producción, pero el repositorio `origin` es público; confirmar que no coincide con ninguna cuenta real y que el seed jamás se ejecuta con ese valor fuera de entornos desechables.
  - La página es alcanzable en producción sin sesión: el cliente no verifica entorno ni rol. El daño real queda acotado por el servidor (ruta no registrada en producción).
- **Observaciones para reestructurar** (propuesta): no servir la ruta en el build de producción (condicionarla por variable de entorno de Vite), exigir sesión de superadministrador en el cliente, quitar la contraseña fija del texto y mostrarla solo desde la respuesta del servidor; quitar la entrada duplicada de `App.tsx:193`.

---

#### Componentes analizados (no son vistas propias)

- **`client/src/components/OnboardingGuard.tsx` (80 líneas)**: envuelve las rutas del bloque de personal (`App.tsx:163`). Consulta `GET /api/admin/configuracion/onboarding-status` (`use-onboarding.ts:22`). Si `completado` es falso y la ruta no está en la lista exenta (`configuracion-inicial`, `perfil`, `profile`, `demo-setup`, `migration-refeerence`, `configuracion-pagos-completa`, `OnboardingGuard.tsx:29-39`), redirige a `/configuracion-inicial`. Ante cualquier error de la consulta (por ejemplo 403 de un rol sin `SETTINGS.CONFIGURE`) deja pasar (`:50-52,69-70`). Efecto sobre este grupo: mientras el campus no active el asistente, quedan bloqueadas `/catalogo-productos`, `/asignacion-precios`, `/becas`, `/importacion-datos` y `/configuracion`; quedan libres `/configuracion-pagos-completa` y `/configuracion-inicial`.
- **`client/src/components/unavailable-feature.tsx` (10 líneas)**: placeholder estático; usado en `App.tsx:133,190`, `importacion-datos.tsx:472`, `fiscal-contable.tsx:719`.
- **`client/src/components/data-validation-report.tsx` (302 líneas)**: solo se usa en `importacion-datos.tsx:923`. Consulta `GET /api/validation/run` (`:51-55`), permite re-ejecutar y descargar el JSON del reporte en el navegador (`:147-170`). Mezcla datos reales (estudiantes, conceptos) con un bloque estático "Acciones Recomendadas" (`:275-300`) que menciona hallazgos que no provienen del servidor.
- **`client/src/components/training-modal.tsx` (624 líneas)**: no lo importa ninguna vista de este grupo; solo el menú lateral (`sidebar.tsx:5,665`). Su módulo "Configuración Inicial" (`training-modal.tsx:44-65`) enumera pasos que no coinciden con el asistente real (menciona 6 pasos distintos y un "Checklist_Configuracion_Inicial.pdf" que se genera en el cliente como HTML, `:380-407`). Afecta a este grupo solo como documentación desfasada.
- **`client/src/components/staff-candidates-panel.tsx` (193 líneas)**: no afecta a este grupo. Solo se monta en `usuarios-unificado.tsx:442` para super_admin.

---

#### Resumen del grupo

##### Tamaño aproximado de cada vista
| Vista | Líneas | Funcionalidad real aproximada |
|---|---|---|
| `becas.tsx` | 2139 | Alta, edición y suspensión de tipos y asignaciones, importación, motor de reglas: real (~60 %); reportes y documentos: simulados |
| `configuracion-pagos-completa.tsx` | 1947 | Casi toda real (fechas, periodos, recargos, conceptos, Stripe) |
| `configuracion-inicial.tsx` | 1094 | Real (8 pasos, persistencia en `campuses`) |
| `configuracion.tsx` | 929 | Real solo Institución y Diagnóstico (~25 %); 4 pestañas placeholder |
| `importacion-datos.tsx` | 927 | Real solo 2 de 9 plantillas y la validación (~25 %) |
| `catalogo-productos.tsx` | 544 | Real completa |
| `asignacion-precios.tsx` | 366 | Real (aplica cargos), con vista previa que puede diferir del servidor |
| `demo-setup.tsx` | 269 | Real, solo fuera de producción |
| `unavailable-feature.tsx` | 10 | Placeholder |

Total de funciones/acciones documentadas en tablas: 8 (Catálogo) + 6 (Asignación) + 21 (Becas) + 10 (Configuración) + 13 (Pagos) + 8 (Inicial) + 14 (Importación) + 1 (Migración) + 4 (Demo) = 85 filas.

##### Funciones duplicadas dentro del grupo
1. **Importación masiva por archivo** en 3 vistas del grupo (`importacion-datos.tsx`, `configuracion-inicial.tsx` pasos 2-5, `becas.tsx` diálogo) y una cuarta fuera del grupo (`familias.tsx:334-405`); un solo endpoint de servidor con 5 plantillas soportadas.
2. **Datos de la escuela**: `configuracion.tsx` (Institución, `POST /api/institutional-info`) y `configuracion-inicial.tsx` paso 1 (`POST /api/admin/configuracion/escuela`), ambos sobre `institutional_settings`.
3. **Configuración de pagos**: pestañas Pagos y Fiscal de `configuracion.tsx` (placeholder) frente a `configuracion-pagos-completa.tsx` (real) y `fiscal-contable.tsx`.
4. **Catálogo de cobros**: Catálogo de productos (tabla `products`) frente a Conceptos (tabla `concepts`, en `configuracion-pagos-completa.tsx`); el puente por nombre está en `charges.ts:438-449`.
5. **Aplicar un producto a los alumnos**: `asignacion-precios.tsx` frente a `GeneracionDesdeCatalogo` en `cargos-paneles.tsx:64` (usado por `cargos.tsx:428`); dos endpoints (`/api/admin/cargos/desde-catalogo` y `/api/charges/generate`).
6. **Validación previa a operar**: `data-validation-report.tsx` (`/api/validation/run`) frente a `ValidacionStep` (`/api/admin/configuracion/validacion-onboarding`), con reglas distintas.
7. **Mapeo grado -> nivel**: `getAcademicLevel(grado)` en el cliente (`asignacion-precios.tsx:111`) frente a `levelFromNivelEscolar(nivel_escolar)` en el servidor (`charges.ts:485`).
8. **Catálogo de plantillas de importación**: definido dos veces (cliente `importacion-datos.tsx:69-319`, servidor `payments.ts:227-368`) con diferencias.
9. **Endpoint de reglas de becas** `GET /api/becas-auto/reglas` registrado dos veces con el mismo comportamiento (`fiscal.ts:680` y `misc.ts:979`).
10. **Alta de conceptos**: `POST /api/concepts` (`guardian.ts:1336`) frente a `POST /api/admin/concepts` (`charges.ts:56`); la pantalla de configuración usa el primero.

##### Código muerto o inalcanzable hallado
- `becas.tsx:563-676` `becasYDescuentosMock` (declarado, nunca usado), más la rama `empresas_convenio` (`:1511`), `hermanos_inscritos: 0` fijo (`:689`), estados "Automática" y "Pendiente Renovación".
- `configuracion.tsx:34-41` cuatro estados de conceptos sin uso; iconos importados sin uso (`:14`); `campusName`/`setCampusName` sin uso (`:78,81`).
- `App.tsx:193` ruta `/demo-setup` del bloque de personal, sombreada por `App.tsx:226`.
- `App.tsx:133,190` rutas `/migracion` y `/migration-refeerence` (placeholder, sin enlace en ninguna parte).
- `client/src/hooks/use-migration-status.tsx`: no lo importa ningún archivo.
- `importacion-datos.tsx`: 7 de 9 tarjetas de plantilla sin soporte en servidor; "Resumen de Migración" con estado fijo; "Actualizar Status" sin acción; `MigrationDashboard` es un placeholder.
- Servidor: `/api/migration/start` (fabrica un `sessionId`), `/api/migration/status|reset|progress|download`, `/api/validation/report` devuelven 501 o datos inventados y no tienen consumidor visible (`payments.ts:1269-1331,1499`).

##### Hallazgos que conviene probar o decidir (por orden de relevancia)
1. Importación de Datos solo importa 2 de las 9 plantillas que anuncia; las de becas ni siquiera usan el id que reconoce el servidor (`asignaciones_becas` frente a `asignaciones`); 3 plantillas ni se pueden descargar.
2. Mientras el onboarding no se complete, `/configuracion` redirige de vuelta al asistente, y el propio asistente enlaza a `/configuracion` para configurar conceptos (que no están ahí).
3. Pestaña Conceptos de Configuración de Pagos: diálogos de concepto y categoría mal anidados en el JSX (`[NO VERIFICADO en ejecución]`).
4. Permiso `SETTINGS.READ` ausente en `administrador_general` pero exigido por las lecturas de fechas, periodos y recargos (`[NO VERIFICADO en ejecución]`).
5. `/demo-setup` se sirve sin sesión en producción y contiene una contraseña de demo fija; el servidor sí bloquea la acción.
6. Funciones "de cartón" en Becas (documentos, ahorro, auditoría, ACTIVA, reporte PDF/Word que baja un `.txt`) y el toast del motor automático que descarta el mensaje del servidor.
7. `GET /api/institutional-info`, `GET /api/assistant/issue-reports` y `POST /api/assistant/health-check` no tienen permiso de módulo; `scholarship_types` y las reglas automáticas se leen solo por `campus_id`.

##### Lo que no se pudo verificar
- Ningún comportamiento en ejecución (no se corrió la app ni pruebas): los defectos de JSX, permisos por rol y el cálculo de `monto_descuento_centavos` son lecturas estáticas.
- El contenido de `seedDemoData` (`server/seed-demo.ts`) y sus guardas de entorno.
- Si el servidor en producción sirve el SPA para `/api/demo/seed` (respuesta exacta cuando la ruta no existe).
- Efecto real de la validación numérica global (`financial-request-validation.ts:88`) sobre los precios del catálogo.
- Importaciones sin uso por lint (no se ejecutó).

### G5 - Tableros, reportes y notificaciones (EduPay)

Fecha del análisis: 23-dic-2026. Solo lectura del repo; no se ejecutó nada (ni pruebas, ni servidor, ni consultas). Todo lo afirmado lleva archivo:línea; lo que no se pudo confirmar va como [NO VERIFICADO]. Las afirmaciones sobre comportamiento en ejecución (por ejemplo "devuelve 403") salen de leer el código, no de correrlo.

Rutas base citadas: cliente `client/src/...`, servidor `server/...`, compartido `shared/...`.

#### Notas transversales (aplican a todas las vistas del grupo)

- **Ruteo por rol** (`client/src/App.tsx`): existen dos bloques. `super_admin` usa el bloque de las líneas 92-143 (sin `OnboardingGuard`, con comodín `AdminDashboard` en 135). El resto usa el bloque de 150-210 (comodín `NotFound` en 203). **No hay guarda de permiso en el cliente por ruta**: cualquier rol autenticado que escriba la URL carga la pantalla; solo el servidor niega los datos.
- **`super_admin` no tiene las rutas `/dashboard-admisiones` ni `/reportes-admisiones`** (solo existen en el bloque 167 y 186); caen en el comodín `AdminDashboard` (App.tsx:135).
- **Menú lateral** (`components/layout/sidebar.tsx`): se filtra con `hasPermission(rol, módulo, acción)` (sidebar.tsx:334-342). `super_admin` pasa todo (`shared/permissions.ts:416`). **El rol `admisiones` NO usa ese filtro**: tiene una lista fija (sidebar.tsx:297-331) con Dashboard, Estudiantes, Familias, Pagos, "Reportes de Inscripciones" y `/capacitacion` (esta última no existe como ruta en App.tsx; solo el botón "Capacitación" abre un modal, sidebar.tsx:628-634).
- **Filtros globales del encabezado** (Ciclo, Nivel, Período, buscador): `components/layout/header.tsx:41-98` los muestra en TODAS las páginas salvo `/estudiantes` y `/familias` (header.tsx:24). **Solo `admin-dashboard.tsx:141` y `configuracion.tsx` los consumen** (grep `useAcademicFilter`). En las 8 pantallas restantes de este grupo los selectores del encabezado son visibles pero no tienen ningún efecto, y cada reporte trae sus propios filtros locales (con catálogos de nivel distintos entre sí).
- **Filtro por escuela**: los reportes usan `user.campus_id` del JWT como único predicado (por ejemplo `reportes-financiero.ts:107,161`; `reportes-consejo.ts:350`), sin `tenant_id` explícito. Solo `/api/admin/dashboard/:campusId` valida campus contra escuela (`admin.ts:201` -> `shared.ts:299-307`) y el módulo de correo valida `tenant_id` + `campus_id` en cada consulta (`lib/email/pg-repository.ts:8-30,41-44`). Si el JWT de `super_admin` no trae `campus_id` ([NO VERIFICADO] si lo trae), `reportes-antiguedad-saldos.ts:242`, `reportes-riesgo.ts:177` y `reportes-consejo.ts:350` no validan su ausencia (consultarían con `NULL`).
- **Exportación**: todos los exportadores usan `server/lib/report-exporter.ts` (Excel con exceljs y PDF con pdfkit, `report-exporter.ts:1-4`; `exportReport` en 595, `contentTypeFor` 602, `filenameFor` 609). Excel/PDF salen siempre del servidor; ninguna vista del grupo exporta en el cliente.
- **Botones de exportar visibles sin permiso**: ninguna vista consulta `REPORTS.EXPORT` antes de pintar los botones. `auxiliar_contable` y `asistente` tienen `REPORTS.READ` pero no `EXPORT` (`permissions.ts:308`, `368`; el texto de `restrictions` lo confirma en 314 y 380), así que ven los botones y reciben 403 al usarlos.
- **Componentes de la lista que NO importa ninguna vista de este grupo**: `PieChartComponent.tsx` (solo lo importa `pages/pagos.tsx:15,729,738`), `sync-status-banner.tsx` (solo `pages/cargos.tsx:19,303`), `GlobalSearch.tsx` (solo `components/layout/header.tsx:8,97`; consulta `GET /api/search`, GlobalSearch.tsx:43-46). `RoleBasedDashboard.tsx` sí es parte del grupo. `components/notifications/` solo contiene `email-evidence.tsx` y lo usa `notificaciones.tsx:12`.

---

#### Tablero de administración (`client/src/pages/admin-dashboard.tsx`, 701 líneas)
- **Ruta(s)**: `super_admin`: `/` (App.tsx:101), `/admin` (102) y comodín de cualquier ruta desconocida (135). Resto de roles: `/` solo si `RoleBasedDashboard` lo elige (App.tsx:165, `RoleBasedDashboard.tsx:15-36`) y `/admin` directo (166). Para `super_admin` NO pasa por `RoleBasedDashboard`.
- **En menú lateral**: sí, "Dashboard" (href `/`), sección "Principal" (sidebar.tsx:42-50). Permiso del menú `DASHBOARD/READ`: lo tienen `super_admin`, `administrador_general`, `administrador_campus`, `contador_general`, `auxiliar_contable` y `asistente` (permissions.ts:154,217,272,302,359). `admisiones` lo ve por su lista fija, pero su "Dashboard" es otro componente.
- **Permiso de acceso real**: cliente: ninguno por ruta. Servidor: `DASHBOARD/READ` + `checkCampusAccess` (admin.ts:197,201). `administrador_campus` y demás solo pueden pedir su propio campus; solo `super_admin` y `administrador_general` pueden pedir otro (shared.ts:301-306). Excepciones: `PAYMENTS/READ` + `RECEIVABLES/READ` (conciliacion.ts:1800,1805). Descartar: lista fija de roles (conciliacion.ts:1863-1866).
- **Propósito**: tablero financiero del campus (ciclo, periodo, alertas operativas, desglose por nivel y bandeja de excepciones bancarias). Es el inicio de `super_admin`, administración, contabilidad y de la ruta `/admin`.
- **Estructura de la pantalla**: encabezado (institución, ciclo, insignia de nivel, texto "Sistema activo"); tarjeta "Semáforo del ciclo" (4 KPIs + barra de alumnos); tarjeta "Pulso del periodo"; tarjeta "Alertas operativas" (3 botones); tarjeta "Desglose por nivel" (oculta si hay nivel filtrado); tarjeta "Bandeja de excepciones" (8 primeras); diálogo "Descartar excepción".
- **Funcionalidades**:

| Función | Dónde | Endpoint | E/L | Estado | Evidencia |
|---|---|---|---|---|---|
| KPIs del ciclo: facturado, cobrado, por cobrar, vencido, % cumplimiento, alumnos activos/al corriente/con adeudo | Tarjeta "Semáforo del ciclo" | GET `/api/admin/dashboard/:campusId?ciclo&nivel&periodo` | L | funciona | cliente 151-162, 242-321; servidor admin.ts:246-279, 358-369 |
| Pulso del periodo: esperado, cobrado, pendiente, eficiencia (periodo hoy/semana/mes/ciclo del encabezado) | Tarjeta "Pulso" | mismo GET | L | funciona | cliente 324-375; servidor admin.ts:204-243, 282-306, 370-379 |
| Alerta "Sin conciliar" (cuenta = longitud de la lista de excepciones, navega a `/excepciones-conciliacion`) | Alertas operativas | GET `/api/conciliacion/excepciones` | L | funciona | cliente 213, 388-410 |
| Alerta "Vencen en 7 días" (navega a `/cargos`) | Alertas operativas | mismo GET del tablero (`alertas.vencen_semana`) | L | funciona | cliente 413-435; admin.ts:315-321 |
| Alerta "Riesgo alto" = alumnos con saldo vencido >= 60 días (navega a `/cuentas-por-cobrar`) | Alertas operativas | mismo GET (`alertas.alumnos_riesgo`) | L | funciona | cliente 438-460; admin.ts:322-328 |
| Desglose por nivel (facturado, cobrado, vencido, % cumplimiento, alumnos, con adeudo) y fila Total | Tarjeta "Desglose por nivel" | mismo GET (`desglose_nivel`) | L | funciona (la fila Total usa `ciclo_metrics`, no suma las filas) | cliente 466-545; admin.ts:340-356, 386-393 |
| Bandeja: lista las primeras 8 excepciones, tarjetas especiales para crédito familiar y Stripe | Tarjeta "Bandeja" | GET `/api/conciliacion/excepciones` | L | funciona | cliente 586-641; conciliacion.ts:1809-1841 |
| Refrescar bandeja | Botón de icono | mismo GET (refetch) | L | funciona | cliente 559-561 |
| "Aplicar" por excepción | Fila de la bandeja | ninguno (solo `setLocation("/excepciones-conciliacion")`) | - | parcial: no aplica nada, solo navega | cliente 618-622 |
| "Revisar saldo a favor" / "Revisar cobro Stripe" | Bajo cada tarjeta especial | ninguno (navega) | - | parcial: solo navega | cliente 590, 596-598 |
| Descartar excepción (motivo obligatorio; "Otro" exige descripción) | Diálogo "Descartar excepción" | POST `/api/conciliacion/excepciones/:id/resolver` `{accion:"descartar",motivo,nota}` | E | funciona; el botón se muestra a todo rol aunque el servidor solo permite `administrador_general`, `administrador_campus`, `super_admin` (`caja`/`auxiliar_caja` no existen en `UserRole`) | cliente 189-206, 623-627, 644-697; conciliacion.ts:1863-1866 |
| Redirección de `admisiones` a `/dashboard-admisiones` | efecto al montar | ninguno | - | casi muerto: `admisiones` no entra por `/` (usa `DashboardAdmisiones`); solo se activa si escribe `/admin` | cliente 144-148 |
| Texto "· Sistema activo" | Encabezado | ninguno | - | placeholder: fijo, no refleja ningún estado | cliente 237 |

- **Componentes compartidos que usa**: `StripeReviewCard`, `FamilyCreditCard` (incrustados en la bandeja, 589, 595), `useRoleBasedData` (solo `userRole`), `useAcademicFilter`.
- **Solapes detectados**:
  - Bandeja de excepciones: misma lista (`/api/conciliacion/excepciones`) que `pages/excepciones-conciliacion.tsx` (otro grupo) y, con conteo, la insignia del menú lateral (`sidebar.tsx:25`, `conciliacion.ts:1765-1787`). Tres lecturas distintas del mismo dato.
  - El campo `alertas.excepciones_pendientes` que calcula el servidor (admin.ts:309-314, solo `bank_transactions`) NO se usa en la pantalla (la interfaz lo declara en 55; la UI usa la longitud de la lista, 213). Es una cifra que no coincide con la lista (la lista suma Stripe, créditos y reembolsos, conciliacion.ts:1833-1836).
  - Alertas "Vencen en 7 días" y "Riesgo alto" navegan a pantallas que muestran los mismos cargos/alumnos (cargos, cuentas por cobrar). "Riesgo alto" (>= 60 días, admin.ts:327) no es la misma regla que el semáforo de `reporte-riesgo` (score, conciliacion.ts:534-551).
  - Cobrado/pendiente/vencido/% de cobro se recalculan en `reporte-consejo`, `reportes-financieros`, `reporte-antiguedad-saldos` y el Centro de Comandos con definiciones distintas (ver Resumen).
  - El alias `GET /api/admin/dashboard` sin campus (misc.ts:1987-2005) solo lo consume `pages/centro-comandos.tsx:29` (otro grupo); entrega otra forma de los mismos totales.
- **Observaciones para reestructurar (propuesta)**:
  - Este es el único tablero que respeta los filtros del encabezado; si se conserva ese diseño, los reportes deberían leer los mismos filtros (hoy cada uno repite ciclo/nivel con su propio control).
  - `campusId` cae a `48` si el usuario no trae campus (cliente 137). Valor fijo que no pertenece al código de una pantalla multi-escuela; igual que `excepciones-conciliacion.tsx:123` (otro grupo).
  - "Facturado" suma `monto_base_centavos` de todos los cargos del ciclo sin excluir cancelados/condonados/reestructurados ni aplicar beca/recargo (admin.ts:246-252), mientras que "Por cobrar/Vencido" sí salen del saldo neto (portfolio.ts:22-31). Por eso Facturado - Cobrado no es igual a Por cobrar + Vencido. Conviene definir una sola cifra de "facturado".
  - La bandeja de excepciones (con "Aplicar"/"Descartar") duplica la pantalla de conciliación; propuesta: dejar solo el conteo con enlace, o mover la acción a una sola pantalla.
  - El refresco en tiempo real `invalidateQueries({queryKey:['/api/admin/dashboard']})` (use-realtime.tsx:281) no coincide con la llave `['/api/admin/dashboard/<campus>', ciclo, nivel, periodo]` (cliente 152); por la semántica de coincidencia de llaves de TanStack Query el tablero probablemente no se refresca con `payment_update` [NO VERIFICADO en ejecución].
  - Un contador o auxiliar contable ve el botón "Descartar" y recibe 403.

---

#### Tablero de admisiones (`client/src/pages/dashboard-admisiones.tsx`, 542 líneas)
- **Ruta(s)**: `/dashboard-admisiones` (App.tsx:167, solo bloque no `super_admin`). También se muestra en `/` para los roles `admisiones` y `asistente` vía `RoleBasedDashboard` (RoleBasedDashboard.tsx:23-24, 31-33). `super_admin` no tiene la ruta (cae a `AdminDashboard`, App.tsx:135).
- **En menú lateral**: no tiene entrada propia. Se llega por "Dashboard" (`/`): para `admisiones` (lista fija, sidebar.tsx:302) y para `asistente` (`DASHBOARD/READ`, permissions.ts:359). Sin etiqueta específica.
- **Permiso de acceso real**: cliente ninguno. Servidor, según cada consulta: `STUDENTS/READ` (admin.ts:470), `PAYMENTS/READ` (admin.ts:489), `SCHOLARSHIPS/READ` (admin.ts:531), `ADMISSIONS/READ` (reportes-admisiones.ts:204), `CRM/READ` (misc.ts:1016). `admisiones` NO tiene `PAYMENTS/READ` (permissions.ts:325-343); `asistente` sí lo tiene (365).
- **Propósito**: resumen para admisiones y asistente: alumnos, inscripciones, becas y prospectos.
- **Estructura de la pantalla**: encabezado con logo y título por rol (`useRoleBasedData`); insignia "Ciclo Escolar 2025-2026" fija; 4 tarjetas KPI; 4 pestañas: Estudiantes por Nivel, Prospectos, Becas, Inscripciones.
- **Funcionalidades**:

| Función | Dónde | Endpoint | E/L | Estado | Evidencia |
|---|---|---|---|---|---|
| Total Estudiantes (etiqueta "Estudiantes activos") | KPI 1 | GET `/api/students` (todos los alumnos del campus, cualquier estatus) | L | parcial: cuenta todos los estatus pero se rotula "activos" | cliente 34-37, 67, 170; admin.ts:467-484; storage.ts:447-449 |
| Nuevas inscripciones (alumnos `activo` creados en 30 días) | KPI 2 | GET `/api/students` | L | funciona (cálculo en cliente) | cliente 68, 183 |
| Ingresos por inscripción | KPI 3 | GET `/api/reportes/admisiones` (`resumen.inscripciones.monto_centavos`); si no responde, suma pagos de `/api/payments` | L | funciona | cliente 49-53, 69-71; reportes-admisiones.ts:279-295 |
| Becas activas | KPI 4 y pestaña Becas | `/api/reportes/admisiones` (`alumnos_con_beca`) con respaldo `/api/scholarships` | L | funciona, pero ver solape: cuenta alumnos con CUALQUIER beca | cliente 72, 208, 398; reportes-admisiones.ts:234 |
| Alumnos por nivel (Kinder, Primaria, Secundaria, Bachillerato) | Pestaña Estudiantes | GET `/api/students` | L | parcial: clasifica por texto del campo `grado`, no por `nivel_escolar`; "1° Secundaria" contiene "1°" y se cuenta también como primaria | cliente 80-85, 227-267 |
| "Estudiantes recientes" (primeros 5 del arreglo) | Pestaña Estudiantes | GET `/api/students` | L | parcial: no hay orden por fecha en la consulta (storage.ts:447-449), "recientes" es el orden de la base | cliente 277-292 |
| Prospectos: total, conversión, pendientes, lista de 5 | Pestaña Prospectos | GET `/api/crm/prospects` (hasta 200 filas, `SELECT *`) | L | funciona; se compara con `status` `interested/pending/enrolled` | cliente 56-58, 73-76, 299-365; misc.ts:1014-1023 |
| Botón "Contactar" por prospecto | Pestaña Prospectos | ninguno | - | placeholder: sin manejador `onClick` | cliente 355-358 |
| Monto descontado, distribución por tipo de beca | Pestaña Becas | GET `/api/reportes/admisiones` | L | funciona | cliente 380-434; reportes-admisiones.ts:243-266, 297-310 |
| Lista de becas otorgadas (8 primeras activas) | Pestaña Becas | GET `/api/scholarships` | L | funciona | cliente 437-480; admin.ts:525-570 |
| Inscripciones del mes: conteo, ingresos, lista de 5 | Pestaña Inscripciones | GET `/api/payments` (todos los pagos del campus, filtrados en el cliente por concepto "inscripción") | L | funciona para `asistente`; para `admisiones` el endpoint responde 403 (sin `PAYMENTS/READ`) y la pestaña muestra 0 y lista vacía sin aviso | cliente 39-42, 88-92, 484-539; admin.ts:487-503; payment-visibility.ts:15-23 |

- **Componentes compartidos que usa**: `useRoleBasedData` (títulos y filtro de pagos), `lib/payment-visibility.ts`.
- **Solapes detectados**:
  - "Total estudiantes"/"por nivel"/"recientes" duplican la lista de `pages/estudiantes.tsx` (otro grupo, mismo `GET /api/students`) y la distribución por nivel de `reportes-admisiones.tsx:110-117` (esta última por `nivel_escolar`; aquí por `grado`).
  - Becas activas/monto descontado/por tipo: mismo endpoint y datos que `reportes-admisiones.tsx` (resumen y distribución) y la lista duplica `pages/becas.tsx` (otro grupo).
  - Ingresos de inscripción: el KPI usa el reporte de admisiones (por `payment_applications`), la pestaña usa `/api/payments` (por pago): dos fuentes para la misma idea, pueden diferir (cliente 69-71 vs 88-92, 502).
  - Prospectos (CRM): [NO VERIFICADO] si existe otra pantalla de CRM; en este grupo solo aparece aquí (la alta `POST /api/crm/prospects`, misc.ts:1025, no tiene pantalla en este grupo).
- **Observaciones para reestructurar (propuesta)**:
  - "Ciclo Escolar 2025-2026" está fijo (cliente 149-150); hoy (dic-2026) el ciclo vigente es 2026-2027 (`cifras.ts:33-36`).
  - Si el rol `admisiones` no puede ver pagos, la pestaña "Inscripciones" debería leer del reporte de admisiones (que sí tiene permiso) o no mostrarse; hoy muestra ceros sin explicar.
  - La restricción "solo inscripciones" es solo de cliente: `GET /api/payments` devuelve todos los pagos del campus al `asistente` (admin.ts:498-499) y el filtro por concepto se aplica en el navegador (payment-visibility.ts:2-3, 15-23). Si el requisito es que el asistente no vea otros pagos, falta el filtro en el servidor.
  - Candidato a fusionar con `reportes-admisiones` en una sola pantalla "Admisiones" con pestañas (Resumen, Prospectos, Becas, Inscripciones, Alumnos).

---

#### Reportes (`client/src/pages/reportes.tsx`, 575 líneas)
- **Ruta(s)**: `/reportes` (App.tsx:113 y 177).
- **En menú lateral**: sí, "Reportes", sección "Sistema" (sidebar.tsx:190-198). Permiso del menú `REPORTS/READ`: `super_admin`, `administrador_general`, `administrador_campus`, `contador_general`, `auxiliar_contable`, `asistente` (permissions.ts:178,243,279,308,368). `admisiones` no (lista fija).
- **Permiso de acceso real**: cliente ninguno. La única llamada, `GET /api/concepts`, exige `CONCEPTS/READ` (guardian.ts:1310-1314), que solo tienen `administrador_general` y `administrador_campus` (permissions.ts:189,232).
- **Propósito**: pretendía ser un generador universal de reportes; hoy es un índice con 3 enlaces y un formulario que no genera nada.
- **Estructura de la pantalla**: encabezado con insignia "Exportación genérica no disponible"; tarjeta "Reportes disponibles" (3 enlaces); tarjeta "Tipo de Reporte" (selector con 15 tipos base + uno por concepto personalizado); tarjeta "Filtros del Reporte" (aparece al elegir tipo); tarjeta "Generar y Exportar" (3 botones deshabilitados); estado vacío.
- **Funcionalidades**:

| Función | Dónde | Endpoint | E/L | Estado | Evidencia |
|---|---|---|---|---|---|
| Cargar conceptos del campus para armar selectores (refresca cada 30 s, al enfocar la ventana y al volver a la pestaña con toast) | Segundo plano | GET `/api/concepts` | L | funciona (solo alimenta selectores); sin `CONCEPTS/READ` responde 403 y la lista queda vacía sin aviso | 30-33, 36-65; guardian.ts:1310 |
| Enlaces: "Reporte de cobranza" -> `/cargos`, "Antigüedad de saldos" -> `/reporte-antiguedad-saldos`, "Reportes contables" -> `/fiscal-contable` | Tarjeta "Reportes disponibles" | ninguno (navegación) | - | funciona (solo enlaces) | 239-252 |
| Selector de tipo de reporte (ingresos por concepto, listas de alumnos por nivel, "Concepto personalizado") | Tarjeta "Tipo de Reporte" | ninguno | - | solo visual: elegir un tipo no consulta nada | 68-87, 256-358 |
| Filtros (fechas, búsqueda, sección, nivel, concepto, ciclo, formato csv/pdf/txt, limpiar) | Tarjeta "Filtros" | ninguno | - | simulado: solo estado local, ningún dato lo lee | 18-27, 360-530 |
| Generar reporte / Exportar CSV / Exportar PDF | Tarjeta "Generar" | ninguno | - | muerto: los tres botones están `disabled` | 543-554 |

- **Componentes compartidos que usa**: `generateCiclosList`, `getCurrentCiclo` de `use-academic-filter`.
- **Solapes detectados**: "Reporte de cobranza" enlaza a `/cargos`, donde vive la exportación RPT-03 (`cargos.tsx:162-170`, otro grupo); "Antigüedad de saldos" ya está en el menú (`sidebar.tsx:284-292`); "Reportes contables" apunta a `fiscal-contable` (exportación `POST /api/reportes/contable/exportar`, `fiscal-contable.tsx:552-560`, otro grupo). Los tipos "Ingresos por X" y "Lista de estudiantes por nivel" nombran reportes que ya existen en otras pantallas (`reportes-financieros` -> ingresos por concepto; `estudiantes.tsx:627` -> exporta lista de alumnos).
- **Observaciones para reestructurar (propuesta)**: de las 575 líneas solo ~15 hacen algo útil. Propuesta: convertir `/reportes` en un índice real de reportes (cobranza, antigüedad, riesgo, consejo, financiero, admisiones, contable, alumnos) con descripción y permiso de cada uno, y eliminar el formulario muerto, el sondeo cada 30 s y el toast de "Conceptos Actualizados". El mismo índice sustituiría las 4-5 entradas sueltas del menú.

---

#### Reportes financieros (`client/src/pages/reportes-financieros.tsx`, 631 líneas)
- **Ruta(s)**: `/reportes-financieros` (App.tsx:114 y 185). Para `admisiones` el menú la renombra y redirige el enlace a `/reportes-admisiones` (sidebar.tsx:321-328), pero la URL directa sigue abierta.
- **En menú lateral**: sí, "Reportes Financieros", sección "Financiero" (sidebar.tsx:126-134). Permiso `REPORTS/READ` (mismos roles que "Reportes", incluidos `auxiliar_contable` y `asistente`).
- **Permiso de acceso real**: cliente ninguno. Servidor: lectura `REPORTS/READ` (reportes-financiero.ts:101); exportar `REPORTS/EXPORT` (455) (`administrador_general`, `administrador_campus`, `contador_general`, `admisiones`; no `auxiliar_contable` ni `asistente`).
- **Propósito**: ingresos cobrados, cuentas por cobrar, vencido, métodos de pago y tendencia mensual, con exportación Excel/PDF de los pagos del periodo.
- **Estructura de la pantalla**: encabezado con botones "Exportar Excel/PDF"; tarjeta de filtros (Período mensual/trimestral/semestral/anual, Mes, Año, Actualizar); 6 pestañas: Resumen, Ingresos, Pagos, Morosidad, Conciliación, Análisis; diálogo "Exportando Reporte" con barra de progreso. Mientras `loading` la pantalla entera (incluidos filtros) se reemplaza por un spinner (181-194).
- **Funcionalidades**:

| Función | Dónde | Endpoint | E/L | Estado | Evidencia |
|---|---|---|---|---|---|
| Cargar reporte del periodo (envía solo `fecha_desde`/`fecha_hasta`, no `ciclo` ni `concepto`) | Al abrir y al cambiar período/mes/año; botón "Actualizar" | GET `/api/reportes/financiero` | L | funciona; no revisa `response.ok` (un 403 deja todo en cero sin mensaje) | 48-102, 283-286; reportes-financiero.ts:98-441 |
| Resumen: Ingresos totales, Pagos procesados (con "vs mes anterior" real: periodo previo de igual duración) | Pestaña Resumen | GET `/api/reportes/financiero` (`summary.total_income`, `payments_count`, `income_growth`, `payment_growth`) | L | funciona; la etiqueta dice "vs mes anterior" pero compara contra el periodo anterior de igual duración | 306-338; servidor 154-165, 227-272 |
| Resumen: Cuentas por cobrar y Monto vencido | Pestaña Resumen | mismo GET (`cuentas_por_cobrar`, `monto_vencido`) | L | funciona; no respeta el rango de fechas elegido (solo ciclo/concepto, que la pantalla no envía) | 340-368; servidor 167-200 |
| Ingresos por concepto (monto y %) | Pestaña Resumen | mismo GET (`income_by_concept`) | L | funciona | 373-397; servidor 340-360 |
| Métodos de pago (monto y no. de pagos) | Pestaña Resumen | mismo GET (`payment_methods`) | L | funciona | 399-423; servidor 363-377 |
| Tendencia de ingresos por mes (tabla) | Pestaña Ingresos | mismo GET (`monthly_trend`) | L | funciona; ventana de los últimos 12 meses desde hoy, ignora el periodo elegido | 427-465; servidor 379-403 |
| Pestaña "Pagos" (Pagos exitosos, Cargos vencidos, Cargos pendientes) | Pestaña Pagos | mismo GET (`summary`) | L | parcial: repite números de Resumen; sin listado de pagos | 468-501 |
| Pestaña "Morosidad" (Monto vencido, Cuentas vencidas) | Pestaña Morosidad | mismo GET (`summary`) | L | parcial: repite dos tarjetas de Resumen, sin detalle ni %; no hay índice de morosidad | 503-530 |
| Pestaña "Conciliación" (Conciliados / Pendientes) | Pestaña Conciliación | lee `reportData.reconciliation`, campo que el servidor no devuelve | L | muerto/placeholder: siempre 0 | 532-559; respuesta del servidor 405-441 (sin `reconciliation`) |
| Pestaña "Análisis" ("Proyección Mensual" y "Tasa de Cobranza") | Pestaña Análisis | mismo GET | L | parcial: "Proyección mensual" muestra `total_income` (no hay proyección); "Tasa de cobranza" sí viene del servidor | 561-588; servidor 222-225 |
| Exportar Excel / PDF (hasta 5,000 pagos exitosos del periodo: fecha, alumno, concepto, ciclo, método, monto) | Botones del encabezado | POST `/api/reportes/financiero/exportar` | L (genera archivo) | funciona; si el servidor responde error no hay `else`: el diálogo queda abierto en 90 % | 105-156, 207-220; servidor 449-569 (LIMIT 5000 en 515) |
| Diálogo y barra de progreso de exportación | Diálogo | ninguno | - | simulado: el avance es un temporizador de 200 ms, no progreso real | 111-116, 592-628 |

- **Componentes compartidos que usa**: `createAuthenticatedRequest` (lib/authUtils.ts:58 en adelante; no lanza en 403).
- **Solapes detectados**:
  - Cuentas por cobrar y Monto vencido se calculan aquí con SQL propio (bruto, sin descontar pagos parciales; reportes-financiero.ts:167-200) y en `admin-dashboard` (`portfolio.ts` saldo neto), `reporte-consejo` (`portfolio.ts`), `reporte-antiguedad-saldos` (SQL propio con aplicaciones exitosas) y `reporte-riesgo` (`portfolio.ts`). Ver tabla en "Resumen del grupo".
  - "Ingresos totales" = cobrado del periodo, igual en concepto a "Cobrado" del tablero (admin.ts:293-302) y a `kpis.ingresos_mes` de consejo (reportes-consejo.ts:171-178). "Tendencia de ingresos" duplica la gráfica de 12 meses de consejo (reportes-consejo.ts:118-163).
  - "Tasa de cobranza" (reportes-financiero.ts:222-225) es un tercer cálculo distinto de `pct_cumplimiento` del tablero y `tasa_cobro` de consejo.
  - Exportación: el Excel/PDF contiene solo el detalle de pagos, no los KPIs que se ven en pantalla.
- **Observaciones para reestructurar (propuesta)**:
  - Las pestañas Pagos, Morosidad y Análisis no aportan: reusan las mismas tarjetas. Conciliación está vacía. Se pueden eliminar o reemplazar por contenido propio.
  - El endpoint acepta `ciclo` y `concepto` que la pantalla no ofrece; o se agregan los filtros o se quitan del servidor.
  - `admisiones` tiene `REPORTS/READ` y `EXPORT` (permissions.ts:336-337) y el servidor no limita esta consulta a inscripciones: puede leer todo el ingreso del campus, aunque el menú le muestre otra pantalla. [Pendiente decidir si es lo deseado.]
  - Candidata a absorber a `reporte-consejo` y a la cifra de morosidad en una sola pantalla "Financiero" (resumen ejecutivo + detalle).

---

#### Reportes de admisiones (`client/src/pages/reportes-admisiones.tsx`, 591 líneas)
- **Ruta(s)**: `/reportes-admisiones` (App.tsx:186, solo bloque no `super_admin`; `super_admin` cae al comodín `AdminDashboard`, App.tsx:135).
- **En menú lateral**: solo para `admisiones`, con la etiqueta "Reportes de Inscripciones", sección "Administrativo" (sidebar.tsx:321-328; no pasa por filtro de permisos). Los demás roles no tienen entrada, aunque `administrador_campus` y `asistente` tienen `ADMISSIONS/READ`.
- **Permiso de acceso real**: cliente ninguno. Servidor: `ADMISSIONS/READ` (reportes-admisiones.ts:204) para consultar; `REPORTS/EXPORT` + `ADMISSIONS/READ` para exportar (348-356). `ADMISSIONS/READ` lo tienen `administrador_campus`, `admisiones`, `asistente` (permissions.ts:238,335,367); `administrador_general` y `contador_general` NO (a pesar del comentario del encabezado del servidor, línea 27); `super_admin` sí por regla general.
- **Propósito**: control de becas, descuentos e inscripciones por ciclo, con lista de alumnos y exportación.
- **Estructura de la pantalla**: encabezado con insignia "Perfil Admisiones" y botones Excel/PDF; filtros (ciclo, nivel, estado, beca); 3 pestañas: Resumen (4 KPIs, distribución por nivel, distribución por tipo de beca), Estudiantes (tabla), Control de Becas (con beca / sin beca).
- **Funcionalidades**:

| Función | Dónde | Endpoint | E/L | Estado | Evidencia |
|---|---|---|---|---|---|
| Cargar reporte con filtros ciclo (texto libre), nivel (Kinder/Primaria/Secundaria/Bachillerato), estado (activo/inscrito/baja) | Filtros | GET `/api/reportes/admisiones?ciclo&nivel&estado` | L | funciona; el servidor además acepta `fecha_desde`/`fecha_hasta` que la pantalla no ofrece | cliente 65-92; servidor 201-339 |
| Filtro "Beca" (con/sin) | Filtros | ninguno (filtra en el cliente la lista ya recibida) | - | parcial: no afecta KPIs ni la exportación | cliente 69, 97-102, 120-127 |
| KPIs: Total alumnos, Con beca, Monto descontado, Inscripciones pagadas (cantidad y ciclo) | Pestaña Resumen | mismo GET (`resumen`) | L | funciona; el monto de inscripciones (`inscripciones.monto_centavos`) llega pero no se muestra | 292-359; servidor 319-329 |
| Distribución por nivel (total, activos, con beca) | Pestaña Resumen | cálculo en cliente sobre `alumnos` | L | funciona (limitado a 2,000 alumnos del servidor, reportes-admisiones.ts:171) | 109-117, 361-399 |
| Distribución por tipo de beca (cantidad, % promedio) | Pestaña Resumen | mismo GET (`por_tipo_beca`) | L | funciona; no respeta filtros ciclo/nivel/estado (servidor 297-310) | 401-428 |
| Tabla de estudiantes (alumno, nivel, grado/grupo, estado, tutor, correo del tutor, beca, descuento) | Pestaña Estudiantes | mismo GET (`alumnos`) | L | funciona | 431-502 |
| Control de becas: alumnos con beca (motivo, %, monto) y sin beca (primeros 15) | Pestaña Control de Becas | cálculo en cliente | L | funciona | 505-587 |
| Exportar Excel / PDF (lista de alumnos con beca y tutor) | Botones del encabezado | POST `/api/reportes/admisiones/exportar` | L (genera archivo) | funciona; no incluye el filtro "Beca" | 120-164; servidor 342-433 |
| Mensaje de error de carga | Pantalla completa | - | - | funciona | 166-175 |

- **Componentes compartidos que usa**: ninguno propio (usa `Tabs`, `Select`).
- **Solapes detectados**:
  - Mismo `GET /api/reportes/admisiones` que consume `dashboard-admisiones.tsx:51-53`; becas, monto descontado y distribución por tipo aparecen en ambas.
  - "Control de Becas" y su lista duplican `pages/becas.tsx` (otro grupo).
  - "Tabla de estudiantes" duplica `pages/estudiantes.tsx` (otro grupo) y su exportación `POST /api/reportes/estudiantes/exportar` (`estudiantes.tsx:627`, `reportes-estudiantes.ts:212`).
  - "Con beca" cuenta alumnos con cualquier fila en `scholarships` (reportes-admisiones.ts:234-236), sin considerar vigencia ni estado; `consejo` cuenta solo becas vigentes por fecha (reportes-consejo.ts:202-207) y `/api/scholarships` calcula `vigente` (admin.ts:560-565). Tres definiciones de "becas activas".
- **Observaciones para reestructurar (propuesta)**:
  - Es la mitad "reporte" de un mismo tema con `dashboard-admisiones`. Propuesta: una pantalla "Admisiones y becas" con resumen, lista y exportación; la pestaña de lista de alumnos puede vivir en Estudiantes con filtro por beca.
  - Alinear "con beca" a un solo criterio (vigente y activa).
  - Catálogo de niveles fijo en el cliente (241-244) distinto del de otros reportes (ver Resumen).

---

#### Reporte para Consejo Directivo (`client/src/pages/reporte-consejo.tsx`, 432 líneas)
- **Ruta(s)**: `/reporte-consejo` (App.tsx:129 y 199).
- **En menú lateral**: sí, "Reporte Consejo", sección "Contabilidad y riesgo" (sidebar.tsx:275-283, 537-567). Permiso `FINANCIAL/READ`: `super_admin`, `administrador_general`, `administrador_campus`, `contador_general` (permissions.ts:181,249,281).
- **Permiso de acceso real**: cliente ninguno. Servidor: lectura `FINANCIAL/READ` (reportes-consejo.ts:345); exportar `REPORTS/EXPORT` + `FINANCIAL/READ` (375-383).
- **Propósito**: resumen ejecutivo mensual para el consejo: KPIs, cobranza por nivel, resumen financiero, tendencia de 12 meses, top 10 deudores y alertas narrativas.
- **Estructura de la pantalla**: encabezado con selectores de mes y año y botones Excel/PDF; banda con institución y ciclo; 4 tarjetas KPI; tarjeta "Cobranza por nivel educativo"; tarjeta "Resumen ejecutivo"; gráfica "Evolución últimos 12 meses" (recharts); "Top deudores"; panel "Análisis del período".
- **Funcionalidades**:

| Función | Dónde | Endpoint | E/L | Estado | Evidencia |
|---|---|---|---|---|---|
| Carga del reporte del mes (`fecha_desde`/`fecha_hasta`; no envía `ciclo`) | Selectores mes/año | GET `/api/reportes/consejo` | L | funciona | 35-50; servidor 343-370 |
| KPI "Ingresos del mes" y variación vs mes anterior | Tarjeta 1 | mismo GET (`ingresos_mes`, `ingresos_mes_anterior`) | L | funciona | 158-163; servidor 171-178, 218-228, 305-306 |
| KPI "Tasa de cobro" y meta 85 % | Tarjeta 2 | mismo GET (`tasa_cobro`, `meta_cobro`) | L | funciona; meta fija en el servidor | 164-170; servidor 250, 311 |
| KPI "Morosidad" (cartera vencida / facturado del ciclo vigente) | Tarjeta 3 | mismo GET (`mora`, `mora_anterior`) | L | funciona; la variación siempre es 0 porque `mora_anterior` es `null` | 171-178; servidor 247-257, 312-313 |
| KPI "Estudiantes activos" con "nuevos ingresos" | Tarjeta 4 | mismo GET (`estudiantes_activos`, `nuevos_ingresos`) | L | parcial: `nuevos_ingresos` es 0 fijo, y la flecha porcentual muestra ese valor | 179-185; servidor 314-315 |
| Cobranza por nivel (cobrado / total por nivel) | Tarjeta | mismo GET (`por_nivel`) | L | simulado cuando no hay datos: el cliente inventa 3 niveles con 15/45/30 % de los ingresos; además el servidor no filtra pagos por estado exitoso y `total` suma el monto base por cada pago | cliente 218-222; servidor 289-301 |
| Resumen ejecutivo: facturado del mes, cobrado, pendiente, vencido, CFDI emitidos, becas aplicadas, convenios activos | Tarjeta | mismo GET | L | parcial: "CFDI emitidos" es 0 fijo (servidor 316); resto funciona | cliente 249-267; servidor 304-320 |
| Evolución últimos 12 meses (ingresos y tasa de cobro) | Gráfica | mismo GET (`tendencias`) | L | funciona (ignora el mes elegido: siempre los últimos 12 desde hoy) | cliente 273-346; servidor 118-163 |
| Top deudores (10) con familia, alumno, días y adeudo | Tarjeta | mismo GET (`top_deudores`) | L | funciona (estado actual, sin filtro de periodo) | cliente 349-374; servidor 266-285 |
| Análisis del período (reglas NI-01 a NI-05) | Panel narrativo | mismo GET (`insights`) | L | funciona; calculado con SQL propio (ver Solapes) | cliente 377-427; servidor 360-365; lib/narrative-insights.ts |
| Exportar Excel / PDF (solo top deudores + hoja de tendencias de 12 meses; no incluye KPIs) | Botones del encabezado | POST `/api/reportes/consejo/exportar` | L (genera archivo) | funciona; los errores solo van a `console.error`, sin aviso al usuario | cliente 54-79; servidor 373-439 |

- **Componentes compartidos que usa**: `recharts` (ComposedChart), `Progress`, `useInstitution`.
- **Solapes detectados**:
  - Ingresos del mes, pendiente, vencido, tasa de cobro y morosidad se repiten en `admin-dashboard` (admin.ts:246-379), `reportes-financieros` (reportes-financiero.ts:152-225) y el Centro de Comandos (conciliacion.ts:558-600). Consejo y tablero comparten `portfolio.ts`/`cifras.ts`, financieros no.
  - `por_nivel` duplica `desglose_nivel` del tablero (admin.ts:340-356), con otra fuente.
  - `top_deudores` repite la lista de `reporte-riesgo` (mismo `OPEN_BALANCES_SQL` vía `portfolio.ts`; consejo lo escribe a mano en reportes-consejo.ts:266-285, riesgo usa `studentRiskSql`, reportes-riesgo.ts:111).
  - Las reglas narrativas NI-01/02/03/05 usan `charges.estado='pendiente'` y `monto_base_centavos` (bruto, sin beca/recargo ni parciales; narrative-insights.ts:96-104, 136-145, 176-202, 265-281), no `portfolio.ts`. NI-03 declara que su conteo debe coincidir con `resumen.rojo` de `reporte-riesgo` (narrative-insights.ts:10-12), pero la consulta es distinta y además une cargos, pagos y cargos de nuevo (185-201), lo que multiplica filas y por eso `portfolio.ts:56-58` abandonó ese patrón.
  - `convenios_activos` (reportes-consejo.ts:214) sale de `payment_plans`, también visible en `planes-pago.tsx` (otro grupo).
- **Observaciones para reestructurar (propuesta)**:
  - Ciclo fijo "2025-2026": cliente 149 y servidor 319 (`p.ciclo ?? "2025-2026"`); el cliente nunca envía `ciclo`, así que siempre se rotula 2025-2026. Años del selector fijos 2023-2026 (cliente 121).
  - Quitar el relleno simulado de "Cobranza por nivel", y los campos en cero (`nuevos_ingresos`, `cfdi_emitidos`, `mora_anterior`) o conectarlos a datos reales.
  - Decidir si "Consejo" es una vista del mismo reporte financiero (mismo origen de cifras) y exportar los KPIs también.
  - `campusId` (cliente 33) y el icono `Printer` (14) no se usan; no hay botón de imprimir aunque la cabecera usa `print:hidden` (103).

---

#### Antigüedad de saldos (`client/src/pages/reporte-antiguedad-saldos.tsx`, 339 líneas)
- **Ruta(s)**: `/reporte-antiguedad-saldos` (App.tsx:130 y 200). Se enlaza también desde `reportes.tsx:244`.
- **En menú lateral**: sí, "Antigüedad de Saldos", sección "Contabilidad y riesgo" (sidebar.tsx:284-292). Permiso `REPORTS/READ` (incluye `asistente` y `auxiliar_contable`).
- **Permiso de acceso real**: cliente ninguno. Servidor: lectura `REPORTS/READ` (reportes-antiguedad-saldos.ts:238); exportar `REPORTS/EXPORT` (270; no valida además `REPORTS/READ`, a diferencia de riesgo/consejo/admisiones).
- **Propósito**: distribuye la cartera pendiente por tramos de días vencidos (al corriente, 1-30, 31-60, 61-90, 91-120, más de 120) con detalle por cargo.
- **Estructura de la pantalla**: encabezado con botones Excel/PDF; filtros (ciclo, nivel, ID de concepto); total de cartera y conteo de cargos; 6 tarjetas de tramos; tabla de detalle.
- **Funcionalidades**:

| Función | Dónde | Endpoint | E/L | Estado | Evidencia |
|---|---|---|---|---|---|
| Cargar buckets y detalle con filtros ciclo (texto), nivel (select), concepto (ID numérico) | Filtros | GET `/api/reportes/antiguedad-saldos` | L | funciona | cliente 63-80; servidor 235-264 |
| 6 tarjetas de tramo (monto, alumnos, % de la cartera) | Tarjetas | mismo GET (`buckets`) | L | funciona | cliente 213-243; servidor 196-228 |
| Cartera total y número de cargos | Encabezado de contenido | mismo GET (`total_cartera_centavos`, `detalle`) | L | funciona, con reserva: el total se suma de `detalle` truncado a 5,000 filas | cliente 202-210; servidor 168, 186-189 |
| Tabla de detalle por cargo (alumno, nivel, ciclo, concepto, vencimiento, días, saldo, tramo) | Tabla | mismo GET (`detalle`) | L | funciona; incluye cargos con saldo 0 (no filtra `saldo > 0`) | cliente 246-323; servidor 128-169 |
| Exportar Excel / PDF del detalle | Botones del encabezado | POST `/api/reportes/antiguedad-saldos/exportar` | L (genera archivo) | funciona | cliente 87-121; servidor 267-328 |
| Mensaje de error | Pantalla | - | - | parcial: cualquier error (también 500 o red) se muestra como "Sin acceso: tu rol no tiene permiso" | cliente 191-198 |

- **Componentes compartidos que usa**: ninguno propio.
- **Solapes detectados**:
  - "Cartera total" es la cartera pendiente (no la vencida); con su tramo "Al corriente" incluye saldos no vencidos. Se solapa con "Por cobrar + Vencido" del tablero (admin.ts:266-269), `pendiente`/`vencido` de consejo (reportes-consejo.ts:247-249) y `cuentas_por_cobrar` de reportes-financieros (reportes-financiero.ts:167-181). Los tramos 1-30 a "más de 120" sumados equivalen conceptualmente a "Vencido" de esos tres, pero cada uno usa SQL distinto.
  - Cálculo de saldo propio (servidor 139-144, 157-163): descuenta solo aplicaciones de pagos `exitoso`, mientras `portfolio.ts:22-31` descuenta todas las aplicaciones sin mirar el estado del pago. Cifras pueden diferir.
  - Lista por alumno con "días vencido" se solapa con `reporte-riesgo` (adeudo y días vencidos por alumno) y con `cuentas-por-cobrar.tsx` (otro grupo).
  - Antigüedad ya está enlazada desde `reportes.tsx:244` y desde el menú.
- **Observaciones para reestructurar (propuesta)**:
  - Mostrar al lado, en una sola pantalla "Cartera", la antigüedad (esta), el riesgo por alumno (`reporte-riesgo`) y los totales de tablero; hoy son 3 entradas del menú con cifras construidas por separado.
  - El límite de 5,000 cargos corta también los totales; debería calcularse el agregado en SQL.
  - Catálogo de niveles propio (preescolar, kinder, primaria, secundaria, preparatoria, cliente 166-170) distinto de riesgo (sin kinder) y del encabezado (Bachillerato).

---

#### Riesgo de cobranza (`client/src/pages/reporte-riesgo.tsx`, 300 líneas)
- **Ruta(s)**: `/reporte-riesgo` (App.tsx:131 y 201). `/semaforo-riesgo` redirige aquí (App.tsx:125 y 195).
- **En menú lateral**: sí, "Riesgo", sección "Contabilidad y riesgo" (sidebar.tsx:248-256). Permiso `RECEIVABLES/READ`: `super_admin`, `administrador_general`, `administrador_campus`, `contador_general`, `auxiliar_contable` (permissions.ts:187,230,278,307).
- **Permiso de acceso real**: cliente ninguno. Servidor: lectura `RECEIVABLES/READ` (reportes-riesgo.ts:173); exportar `REPORTS/EXPORT` + `RECEIVABLES/READ` (213-219).
- **Propósito**: puntaje de riesgo por alumno con semáforo (rojo/amarillo/verde), filtros y exportación. Absorbió al antiguo "Semáforo de Riesgo" (cabecera del archivo, líneas 1-8).
- **Estructura de la pantalla**: encabezado con Excel/PDF; 3 tarjetas por color (alumnos y monto); filtros (ciclo, nivel, grado, grupo, semáforo); tabla (semáforo, score, alumno/familia, nivel-grado-grupo, adeudo, días vencido, historial 6 meses).
- **Funcionalidades**:

| Función | Dónde | Endpoint | E/L | Estado | Evidencia |
|---|---|---|---|---|---|
| Cargar reporte con filtros ciclo, nivel, grado, grupo, semáforo | Filtros | GET `/api/reportes/riesgo` | L | funciona; el semáforo se filtra en JS tras calcular el score, y la consulta trae como máximo 500 alumnos (por adeudo descendente) | cliente 85-104; servidor 76-144, 185-187; `portfolio.ts:101` |
| Tarjetas de resumen por color (conteo y monto) | Tarjetas | mismo GET (`resumen`) | L | funciona; se recalculan sobre el filtro aplicado y sobre los 500 máximos | cliente 154-175; servidor 148-163 |
| Tabla con score 0-100, adeudo, días vencido, tasa de pago 6 meses | Tabla | mismo GET (`detalle`) | L | funciona | cliente 216-297; fórmula conciliacion.ts:534-551 |
| Exportar Excel / PDF | Botones del encabezado | POST `/api/reportes/riesgo/exportar` | L (genera archivo) | funciona; error genérico en toast | cliente 110-129; servidor 210-283 |

- **Componentes compartidos que usa**: `Progress`, `Badge`; lógica `computeRiesgoScore` (servidor, `conciliacion.ts:534`).
- **Solapes detectados**:
  - Endpoint `GET /api/riesgo/semaforo/:campusId` (conciliacion.ts:603-639) calcula la misma lista con la misma fórmula y `studentRiskSql`; **no existe ningún consumidor en el cliente** (grep sin resultados en `client/src`) [código de servidor sin pantalla].
  - Alerta "Riesgo alto" del tablero (admin.ts:322-328, >= 60 días) y reglas NI-03/NI-05 de consejo (narrative-insights.ts:176-202, 265-281) son otras definiciones de "alumno en riesgo".
  - Adeudo y días por alumno coinciden con `top_deudores` de consejo y con el detalle de antigüedad (conceptualmente).
- **Observaciones para reestructurar (propuesta)**:
  - Mismo usuario necesita ver "riesgo" y "antigüedad" juntos; unificar en "Cartera" con pestañas (Antigüedad, Riesgo por alumno).
  - El servidor devuelve `total_adeudo_centavos` (reportes-riesgo.ts:193) que la pantalla no usa.
  - El 500 máximo trunca el reporte sin avisar.

---

#### Notificaciones por correo (`client/src/pages/notificaciones.tsx`, 450 líneas)
- **Ruta(s)**: `/notificaciones` (App.tsx:112 y 176).
- **En menú lateral**: sí, "Notificaciones", sección "Sistema" (sidebar.tsx:181-189). Permiso del menú `SYSTEM/READ`: solo `super_admin`, `administrador_general`, `administrador_campus` (permissions.ts:194,247).
- **Permiso de acceso real**: cliente ninguno (el componente lee `canProcess` de la configuración, cliente 232). Servidor: **no** usa `SYSTEM`; usa `RECEIVABLES/READ` para consultar y `RECEIVABLES/PROCESS` para preparar, confirmar y cerrar (`routes/notifications.ts:23-24`, `email-notifications.ts:23-26`). `administrador_general` y `administrador_campus` pueden leer y procesar; `contador_general` y `auxiliar_contable` pueden leer (permisos de `RECEIVABLES/READ`) pero el menú no se los muestra; solo `RECEIVABLES/PROCESS` es de administración. Además exige `tenant_id`, `campus_id` e `id` positivos en el usuario (email-notifications.ts:27-29), por lo que un `super_admin` sin campus recibiría 403 [NO VERIFICADO si su JWT trae campus].
- **Propósito**: preparar, auditar y revisar lotes de correo (recordatorio de vencimiento, aviso de mora, cargo emitido). La propia pantalla y el servidor declaran que el worker de envío está detenido.
- **Estructura de la pantalla**: encabezado (Actualizar, "Preparar correo"); tarjeta de estado del worker/configuración; 4 contadores (Pendientes, En proceso, Inciertos, Errores); resumen de evidencia del proveedor; tarjeta "Lotes recientes"; tarjeta "Canales" (Correo, SMS y WhatsApp deshabilitados); panel "Revisión de lote"; diálogo "Vista previa de correo"; diálogo de confirmación.
- **Funcionalidades**:

| Función | Dónde | Endpoint | E/L | Estado | Evidencia |
|---|---|---|---|---|---|
| Estado de configuración (`configured`, `canProcess`, `workerEnabled`) | Tarjeta de estado | GET `/api/notifications/email/config` | L | funciona; `workerEnabled` está fijo en `false` en el servidor | cliente 160, 279-282; service.ts:15 |
| Contadores de estados y evidencia del proveedor | 4 tarjetas + resumen | GET `/api/notifications/email/stats` | L | funciona; solo se muestran 4 de los estados | cliente 161, 283-296; pg-repository.ts:132 |
| Subtítulos "Aceptación del proveedor, no entrega" / "Solo si existe evidencia" | Tarjetas | ninguno | - | muerto: se condicionan a las llaves `aceptado`/`entregado`, que no están en la lista de tarjetas (solo `pendiente`, `enviando`, `incierto`, `error`) | cliente 284, 291-292 |
| Historial de lotes (últimos 100) | "Lotes recientes" | GET `/api/notifications/email/history` | L | funciona | cliente 162, 302-326; pg-repository.ts:124-127 |
| Revisar lote (destinatarios, evidencia, errores; se refresca cada 2 s mientras hay pendientes) | Panel de revisión | GET `/api/notifications/email/batches/:id` | L | funciona | cliente 168-183, 340-346; pg-repository.ts:112-123 |
| Preparar vista previa (tipo, alcance masivo o individual, candidatos con casilla) | Diálogo | GET `/api/notifications/email/candidates?tipo=`, POST `/api/notifications/email/preview` | L + E (crea una "intención" de 15 min) | funciona; requiere correo configurado; `preview` escribe en `email_notification_intents` | cliente 163-167, 185-193, 348-421; service.ts:31-60; pg-repository.ts:55-80 |
| Confirmar creación de lote | Diálogo de confirmación | POST `/api/notifications/email/confirm` | E | funciona para registrar el lote; **no envía correo** (worker detenido) | cliente 194-209, 422-431; service.ts:63-74; pg-repository.ts:88-108 |
| Preparar reenvío de un lote | Botón en cada lote | GET `.../batches/:id` luego POST `.../preview` con `resendOf` | E | funciona hasta crear lote; bloquea si hay destinatarios inciertos | cliente 210-214, 246-261; service.ts:38-42 |
| Cerrar estado incierto sin reenvío | Detalle del lote | POST `/api/notifications/email/recipients/:id/resolve` `{decision:"cerrar_sin_reenvio"}` | E | funciona (marca `error`) | cliente 215-229; pg-repository.ts:134-143 |
| Canales SMS / WhatsApp | Tarjeta "Canales" | ninguno | - | placeholder: textos "No disponible por ahora", deshabilitados | cliente 333-335, 387-389 |
| Envío real de correo | - | - | - | **no existe en producción**: ningún código de producción importa `lib/email/pg-worker.ts` ni `lib/email/worker.ts` (solo pruebas y el propio archivo); el comentario de `runtime.ts:9-10` lo confirma | grep del repo; runtime.ts:9-10 |
| Evidencia por evento firmado del proveedor (entrega, rebote, queja, supresión, fallo, demora) | Componente `email-evidence` | ninguno directo (usa datos de batches/stats) | L | funciona como presentación; depende de los eventos del webhook | email-evidence.tsx:1-52; ruta `email-webhooks.ts:26` |
| Huella de sesión por token (`tokenFingerprint`) y recarga cada 1 s | Contenedor | ninguno | - | funciona; fuerza re-montar el componente al cambiar de sesión; sondeo local cada 1 s | cliente 48-53, 436-450 |

- **Componentes compartidos que usa**: `components/notifications/email-evidence.tsx` (`EmailEvidenceSummary`, `RecipientEventEvidence`, `hasVerifiedEmailState`), tipos de `@shared/email-evidence`, `apiRequest`.
- **Solapes detectados**:
  - Candidatos "pendientes" (cargos `pendiente`/`parcial`, con vencimiento relativo a hoy; `pg-repository.ts:8-30`) son otra definición de "con adeudo" distinta de `portfolio.ts` (cuentas por cobrar, tablero). El aviso de mora y "Vencidos" del tablero/antigüedad pueden listar conjuntos distintos.
  - Rutas heredadas `GET /api/notifications`, `GET /api/notifications/stats`, `GET /api/notifications/pending-students`, `POST /api/notifications/send` (410) siguen en servidor (email-notifications.ts:52,69-75); la pantalla no las usa [código de compatibilidad].
  - "Notificaciones" también es el nombre de las notificaciones de aprobaciones (`GET /api/approvals/notifications`, `notifications.ts:644`; usadas en `pages/aprobaciones.tsx:133`, otro grupo) y de las de credenciales (`components/credential-notifications.tsx:62`): tres funciones distintas con el mismo nombre, solo esta está en el menú como "Notificaciones".
- **Observaciones para reestructurar (propuesta)**:
  - Mientras el worker esté detenido, la pantalla permite crear lotes que nadie envía; considerar mostrarla como "Comunicación" solo cuando haya envío, o dejar claro en el menú que es de preparación.
  - El permiso del menú (`SYSTEM/READ`) no coincide con el del servidor (`RECEIVABLES`): alinear.
  - Los avisos de mora y recordatorios son consecuencia de la cartera; podrían lanzarse desde "Cuentas por cobrar" (el servidor ya depende de la cartera) en vez de ser una pantalla aparte.

---

#### Selector por rol: `RoleBasedDashboard` (`client/src/components/RoleBasedDashboard.tsx`, 37 líneas)
- **Ruta(s)**: solo `/` en el bloque no `super_admin` (App.tsx:146-148, 165).
- **Qué hace** (RoleBasedDashboard.tsx:10-37): `super_admin`, `administrador_general`, `administrador_campus`, `contador_general`, `auxiliar_contable` y cualquier rol no listado -> `AdminDashboard`. `admisiones` y `asistente` -> `DashboardAdmisiones`. `super_admin` nunca entra por aquí.
- **Estado**: funciona; el caso `administrador_campus` (19-21) repite exactamente el de `administrador_general`, y `default` también devuelve `AdminDashboard` (35-36).
- **Observación**: un `asistente` ve el tablero de admisiones, pero su permiso `DASHBOARD/READ` (permissions.ts:359) corresponde al tablero financiero; el tablero financiero queda inaccesible para él salvo por la URL `/admin`.

---

#### Resumen del grupo

##### Métricas repetidas y su fuente

| Métrica | Vistas donde aparece | Fuente (endpoint / función) | Coinciden |
|---|---|---|---|
| Cobrado del periodo/mes | Tablero (`mes_metrics.cobrado`), Consejo (`ingresos_mes`), Financieros (`total_income`) | Tablero: `payments exitoso`, `fecha_pago::date` en el rango, joins por cargo/alumno (admin.ts:293-302). Consejo: igual con `COBRADO_SQL`/`FECHA_PAGO_SQL` (reportes-consejo.ts:171-178). Financieros: `p.estado='exitoso'` con `fecha_pago` y `+T23:59:59` (reportes-financiero.ts:154-165, 55-63) | Probablemente sí para el mismo rango (misma condición); el tablero admite nivel, los otros no. [NO VERIFICADO con datos] |
| Cobrado del ciclo | Tablero (`ciclo_metrics.cobrado`) | pagos exitosos de cargos del ciclo, sin fecha (admin.ts:255-262) | n/a (solo tablero) |
| Facturado | Tablero (`facturado`), Consejo (`total_facturado`), Financieros (solo como denominador interno) | Tablero: suma `monto_base_centavos` de cargos del ciclo, sin excluir cancelados (admin.ts:246-252). Consejo: suma `monto_base` de cargos CREADOS en el mes, sin excluir estados (reportes-consejo.ts:182-187). Financieros: `monto_base` sin cancelados/reestructurados y sin rango de fecha (reportes-financiero.ts:203-211) | **No** (tres criterios distintos de ventana y de exclusión) |
| Tasa de cobro / % de cumplimiento | Tablero (`pct_cumplimiento`, `eficiencia`), Consejo (`tasa_cobro`, tendencia mensual), Financieros (`collection_rate`), Centro de Comandos | Tablero: cobrado ciclo / facturado ciclo (admin.ts:365) y cobrado mes / esperado por vencimiento (378), entero. Consejo: ingresos del mes / facturado de cargos creados en el mes (reportes-consejo.ts:250), entero. Financieros: ingresos del rango / facturado sin rango, un decimal (reportes-financiero.ts:222-225). Comandos: cobrado mes / (cobrado + pendiente) (conciliacion.ts:574) | **No**; cuatro definiciones distintas con el mismo nombre. `cifras.ts:27` define una función `tasaCobro`, pero las usan solo tablero y consejo |
| Cartera pendiente / por cobrar | Tablero (`por_cobrar`), Consejo (`pendiente`), Financieros (`cuentas_por_cobrar`), Antigüedad (`total_cartera`), Riesgo (`adeudo`) | Tablero: `portfolioTotalsSql` con ciclo y nivel (admin.ts:266-269). Consejo: `portfolioTotalsSql()` de todo el campus, sin ciclo (reportes-consejo.ts:247-248). Financieros: SQL propio bruto (monto-beca+recargo), estados pendiente/parcial/vencido, sin restar pagos (reportes-financiero.ts:167-181). Antigüedad: SQL propio con aplicaciones de pagos `exitoso`, incluye saldos 0 (reportes-antiguedad-saldos.ts:128-169). Riesgo: `studentRiskSql` -> `OPEN_BALANCES_SQL` (portfolio.ts:63-101) | Tablero y consejo coinciden solo si el ciclo es el único con saldo; **financieros difiere** cuando hay pagos parciales; antigüedad puede diferir de `portfolio.ts` por el estado del pago |
| Cartera vencida / Mora ($) | Tablero (`vencido` y por nivel), Consejo (`vencido`), Financieros (`monto_vencido`), Antigüedad (tramos de 1 día en adelante), Riesgo (adeudo con `dias_vencido > 0`), narrativas NI-02 | Tablero: `OVERDUE_SQL` sobre saldo neto con ciclo (admin.ts:266, portfolio.ts:46-47). Consejo: igual sin ciclo. Financieros: bruto `fecha_vencimiento < hoy` (reportes-financiero.ts:185-199). NI-02: `monto_base` de cargos `pendiente` con más de 90 días (narrative-insights.ts:136-145) | **No** entre financieros y los demás; NI-02 usa otra base y otro umbral |
| Índice de morosidad (%) | Consejo (`mora`) | `indiceMorosidad(vencido total, facturado del ciclo vigente)` (reportes-consejo.ts:257); ignora el ciclo del filtro | Solo en consejo; el Centro de Comandos usa otra fórmula de `mora` (conciliacion.ts:575) |
| Alumnos con adeudo | Tablero (`alumnos_con_adeudo`, por nivel), Antigüedad (alumnos por tramo), Riesgo (conteos por color) | Tablero: `COUNT(DISTINCT student)` con saldo > 0 y ciclo (portfolio.ts:48). Antigüedad: alumnos distintos por tramo (servidor 200-228). Riesgo: alumnos con cargos en `studentRiskSql` (requireCharges) hasta 500 | Distintas poblaciones: ciclo vs todo el campus vs "con cargos" |
| Alumnos en riesgo / semáforo rojo | Tablero (`alumnos_riesgo` >= 60 días), Riesgo (score < 50), Consejo NI-03 (score) y NI-05 (> $5,000 y > 60 días), top deudores | Tablero: saldos con vencimiento <= hoy - 60 días (admin.ts:322-328). Riesgo: `computeRiesgoScore` (conciliacion.ts:534-551). NI-03: SQL propio con joins múltiples y adeudo bruto (narrative-insights.ts:176-202) | **No** coinciden por diseño (tres reglas); NI-03 afirma coincidir con Riesgo pero usa otra consulta |
| Alumnos activos | Tablero (`alumnos_activos`), Consejo (`estudiantes_activos`), Admisiones (KPI "Total Estudiantes", Total alumnos) | Tablero y consejo: `students.status='activo'` del campus (admin.ts:271, reportes-consejo.ts:197). Dashboard admisiones: todos los estatus (`/api/students`, admin.ts:479). Reporte admisiones: todos salvo filtro `estado` (reportes-admisiones.ts:231-241) | **No**: dashboard de admisiones dice "activos" pero cuenta todos |
| Becas activas / alumnos con beca | Dashboard admisiones, Reportes admisiones, Consejo (`becas_aplicadas`) | Admisiones: `COUNT(DISTINCT student)` con cualquier beca (reportes-admisiones.ts:234). Consejo: vigencia por fecha, excluye `vigencia_fin` nula (reportes-consejo.ts:202-207). `/api/scholarships`: calcula `vigente` por fecha y estado (admin.ts:560-565) | **No** (tres criterios) |
| Excepciones bancarias pendientes | Tablero (`alertas.excepciones_pendientes` sin uso, longitud de lista), Menú lateral (insignia) | Tablero: `bank_transactions` pendientes (admin.ts:310-314, sin `tenant_id`). Lista: banco + Stripe + créditos + reembolsos (conciliacion.ts:1833-1841). Conteo: igual que lista (1778-1787) | Lista y conteo sí; el campo del tablero no (no se usa) |
| Inscripciones cobradas | Dashboard admisiones (KPI e pestaña), Reportes admisiones (conteo) | KPI y reporte: `payment_applications` de conceptos `%inscripci%` del ciclo (reportes-admisiones.ts:279-295). Pestaña: pagos de `/api/payments` con concepto "inscripción" del mes (dashboard-admisiones.tsx:88-92) | Pueden diferir (aplicaciones vs pagos, ciclo vs mes) |
| Distribución por nivel | Tablero (`desglose_nivel`), Consejo (`por_nivel`), Reportes admisiones (cliente), Dashboard admisiones (por `grado` en texto) | Tablero: facturado, cobrado, vencido por nivel con `OPEN_BALANCES_SQL` (admin.ts:340-356). Consejo: cobrado/total por pago sin filtrar estado (reportes-consejo.ts:289-299). Admisiones: cuenta alumnos | **No** |
| Top deudores / adeudo por alumno | Consejo, Riesgo, Antigüedad (detalle por cargo) | Consejo: consulta a mano con `OPEN_BALANCES_SQL` (reportes-consejo.ts:266-285). Riesgo: `studentRiskSql` | Equivalentes en saldo; distinto nombre del alumno (`CONCAT(nombres, apellido_paterno)` vs `nombre_completo`) |

##### Funciones duplicadas con otros grupos

- Bandeja de excepciones bancarias del tablero vs `excepciones-conciliacion.tsx` y la insignia del menú (admin-dashboard.tsx:547-641; sidebar.tsx:25).
- Centro de Comandos (`centro-comandos.tsx:24-29`, otro grupo) calcula "tasa de cobro" y "mora" con fórmulas propias (conciliacion.ts:571-575), distintas de tablero y consejo; consume el alias `GET /api/admin/dashboard` (misc.ts:1987).
- Lista de alumnos y por nivel (dashboard/reportes de admisiones) vs `estudiantes.tsx` y su exportación `POST /api/reportes/estudiantes/exportar` (`estudiantes.tsx:627`).
- Becas (dashboard/reportes de admisiones) vs `becas.tsx`.
- Reporte de cobranza (RPT-03): la ruta `GET /api/reportes/cobranza` (reportes-cobranza.ts:195) no tiene lectura en pantalla en este grupo (solo `POST .../exportar` en `cargos.tsx:162-170`); `reportes.tsx:241` lo enlaza a `/cargos`.
- Reporte contable (RPT-06): `reportes.tsx:248` enlaza a `fiscal-contable`, que exporta `POST /api/reportes/contable/exportar` (`fiscal-contable.tsx:552-560`).
- Cargos que vencen en 7 días y alumnos en riesgo del tablero vs `cargos.tsx` y `cuentas-por-cobrar.tsx` (destinos de los botones).
- Planes de pago: `convenios_activos` en consejo (reportes-consejo.ts:214) vs `planes-pago.tsx`.

##### Código muerto o inalcanzable detectado

- `reportes.tsx`: formulario de filtros, selector de tipos y botones deshabilitados (líneas 18-27, 68-183, 256-558); solo el sondeo de conceptos y los 3 enlaces hacen algo.
- `reportes-financieros.tsx` pestaña Conciliación (532-559): lee `reportData.reconciliation` que el servidor no devuelve. Barra de progreso de exportación simulada (111-116).
- `admin-dashboard.tsx`: `alertas.excepciones_pendientes` (declarado en 55, calculado en admin.ts:309-314, no leído); redirección de `admisiones` (144-148); texto fijo "Sistema activo" (237).
- `dashboard-admisiones.tsx`: botón "Contactar" sin acción (355-358); ciclo fijo "2025-2026" (149-150).
- `reporte-consejo.tsx`: relleno simulado de "Cobranza por nivel" (218-222); `nuevos_ingresos`, `cfdi_emitidos` y `mora_anterior` devueltos como constantes (reportes-consejo.ts:313,315,316); `campusId` e icono `Printer` sin uso (33, 14).
- `notificaciones.tsx`: subtítulos de `aceptado`/`entregado` inalcanzables (291-292); envío real inexistente en producción (worker no se arranca desde código de producción).
- Servidor: `GET /api/riesgo/semaforo/:campusId` (conciliacion.ts:603) sin consumidor en `client/src`; rutas heredadas de notificaciones (email-notifications.ts:52,69-75).
- Menú lateral: ruta `/capacitacion` en la lista de `admisiones` (sidebar.tsx:307) sin ruta en App.tsx.
- `PieChartComponent.tsx`: no lo usa ninguna vista del grupo (solo `pagos.tsx`).

##### Tamaño aproximado de cada vista

| Vista | Líneas | Endpoints distintos que consume | Líneas efectivas (estimadas) |
|---|---|---|---|
| admin-dashboard.tsx | 701 | 3 (dashboard, excepciones, resolver) | ~650 |
| dashboard-admisiones.tsx | 542 | 5 | ~520 |
| reportes.tsx | 575 | 1 (`/api/concepts`) | ~60 útiles; el resto sin función |
| reportes-financieros.tsx | 631 | 2 | ~480 |
| reportes-admisiones.tsx | 591 | 2 | ~560 |
| reporte-consejo.tsx | 432 | 2 | ~410 |
| reporte-antiguedad-saldos.tsx | 339 | 2 | ~330 |
| reporte-riesgo.tsx | 300 | 2 | ~290 |
| notificaciones.tsx (+ email-evidence.tsx 52) | 450 (+52) | 9 | ~480 |
| RoleBasedDashboard.tsx | 37 | 0 | 37 |

Total del grupo: 9 vistas + 1 componente selector; 84 funciones/bloques funcionales documentados en las tablas (13 + 11 + 5 + 12 + 9 + 11 + 6 + 4 + 13).

##### Hallazgos prioritarios para la reorganización (propuesta)

1. Cuatro definiciones de "tasa de cobro" y tres de "facturado"; la cartera vencida de `reportes-financieros` usa un SQL bruto distinto del de `portfolio.ts` usado por tablero, consejo y riesgo (cifras que pueden no cuadrar).
2. Seis pantallas de cartera/cobranza (tablero, financieros, consejo, antigüedad, riesgo, Centro de Comandos) que podrían agruparse en dos: "Resumen financiero" y "Cartera" (antigüedad + riesgo + top deudores).
3. `reportes.tsx` es casi todo código sin función; puede ser un índice de reportes por permiso.
4. Filtros de ciclo/nivel/periodo del encabezado visibles pero inertes en 8 de las 9 pantallas del grupo.
5. Dashboard y reportes de admisiones comparten endpoint y datos; fusionar en "Admisiones y becas".
6. Permisos y roles: botones de exportar y de "Descartar" visibles sin el permiso; menú de Notificaciones con permiso distinto al del servidor; `admisiones` con acceso a `reportes-financieros` por API; `GET /api/payments` entrega todos los pagos al asistente aunque la pantalla solo muestre inscripciones.

##### No verificado

- Contenido real de datos (no se consultó ninguna base): no se pudo comprobar numéricamente cuánto difieren las cifras de las distintas pantallas.
- Si el JWT de `super_admin` trae `campus_id` (afecta a los reportes y a Notificaciones para ese rol).
- Si el refresco en tiempo real del tablero (use-realtime.tsx:281) realmente no invalida la consulta (inferido por la forma de las llaves).
- Si existe otra pantalla de CRM/prospectos fuera de este grupo (`POST /api/crm/prospects` no tiene pantalla en el grupo).
- Valores reales de `students.status` (por ejemplo "inscrito" que ofrece el filtro de admisiones) y de `crm_prospects.status`.
- Componentes `StripeReviewCard` y `FamilyCreditCard` y `lib/email/*` fuera de lo citado: solo se leyó lo necesario para el alcance.

### G6 - Acceso y portal de padres (tutores): inventario de funcionalidad real

Alcance: `login.tsx`, `guardian-login.tsx`, `sso-callback.tsx`, `magic-link-redirect.tsx`, `portal-padres-3clics.tsx`, `checkout.tsx`, `not-found.tsx` y componentes relacionados. Análisis de solo lectura; no se ejecutó nada. Rutas relativas a `C:\Users\TECHTAILOR\Documents\EduPay`. Todos los ejemplos son ficticios.

Convenciones: "Estado" = funciona (conectado a endpoint real), parcial, placeholder, simulado, muerto (sin ruta o sin importador). `[NO VERIFICADO]` = no pude confirmarlo en el código.

#### 0. Estado real de SSO_ONLY (contexto para todo el grupo)

- Servidor: `SSO_ONLY` se lee de la variable de entorno y está **apagado por defecto** (`server/lib/sso-only.ts:1-3, 19-21`). `ssoOnlyGate()` responde 403 `LOGIN_DISABLED` solo si está encendido (`server/lib/sso-only.ts:44-50`). Está aplicado a `POST /api/auth/guardian-login` (`server/routes/auth.ts:197`), `POST /api/admin/magic-link` (`auth.ts:238`), `GET /api/auth/magic/:token` (`auth.ts:324`) y `GET /api/admin/magic-link/history/:guardianId` (`auth.ts:427`). `POST /api/auth/login` no usa la compuerta: revisa dentro del handler (`auth.ts:39-51`); con `SSO_ONLY` y sin `EMERGENCY_LOGIN_ENABLED` responde 403; con emergencia solo deja pasar a `is_super_admin` con `twofa_secret` (`server/lib/sso-only.ts:52-54`), a los demás les responde 401 "Credenciales inválidas".
- Valor en producción: **[NO VERIFICADO]**. `docs/DESPLIEGUE-CLOUD-RUN.md:53` dice que el login propio "sigue abierto" y que cerrarlo es una etapa posterior; `docs/qa/linea-base-2026-12-17.md:40` dice "SSO_ONLY está apagado" en esa medición y `:63` aclara que no se consultó producción. `docs/qa/plan-correcciones-2026-11.md:16` también lo da por apagado.
- Cliente: `client/src/lib/sso-only.ts:16-22` decide `normal | emergency | redirect | blocked` a partir de `GET /api/auth/sso/config` (`server/routes/sso.ts:69-79`, público). `LoginGate` (`client/src/components/login-gate.tsx:8-45`) envuelve únicamente a `<Login />` (`App.tsx:79`).
- Conclusión de alcanzabilidad (con evidencia):

| Pantalla | SSO_ONLY apagado (default) | SSO_ONLY encendido |
|---|---|---|
| `login.tsx` | Alcanzable: cualquier ruta sin sesión que no sea `/sso`, `/acceso-padres`, `/demo-setup`, `/pagar/:token` cae en `AuthenticatedRoutes` y muestra `<LoginGate><Login/></LoginGate>` (`App.tsx:223-229, 77-80`). | Solo se muestra en `/acceso-emergencia` y solo si el servidor anuncia `emergency_login` (`sso-only.ts:19`, `login-gate.tsx:28`). En cualquier otra ruta redirige al Dashboard (`login-gate.tsx:16`). No es código muerto: es la ruta de emergencia. |
| `guardian-login.tsx` | Alcanzable y funcional (`App.tsx:225`; `POST /api/auth/guardian-login`). | Alcanzable por URL pero **inoperante**: el servidor responde 403 `LOGIN_DISABLED`; al enviar el formulario `redirectWhenLoginDisabled` manda al Dashboard (`guardian-login.tsx:28`, `sso-only.ts:38-44`). No pasa por `LoginGate` (`App.tsx:225`). Funcionalmente se vuelve una pantalla de paso. |
| `magic-link-redirect.tsx` | Alcanzable y funcional (`App.tsx:227`). | Alcanzable por URL pero inoperante: 403 `LOGIN_DISABLED` y redirección al Dashboard (`magic-link-redirect.tsx:26`). Sus botones "Iniciar sesión" navegan a `/login` (`:86, :105`), ruta que **no existe** en `App.tsx` (cae al catch-all). |
| `sso-callback.tsx` | Funcional (`App.tsx:224`). | Funcional: es el único camino de entrada normal. |

#### Login de personal (`client/src/pages/login.tsx`, 244 líneas)

- **Ruta(s)**: no tiene ruta propia. Se renderiza como respuesta por defecto a cualquier ruta sin sesión (`App.tsx:77-80`, dentro de `AuthenticatedRoutes`, catch-all en `App.tsx:228`). Ruta de emergencia reconocida por el cliente: `/acceso-emergencia` (`client/src/lib/sso-only.ts:8`). Tras iniciar sesión, si la ruta es `/acceso-emergencia` redirige a `/` (`App.tsx:82`).
- **En menú lateral**: no.
- **Permiso de acceso real**: público. Cliente: ninguna comprobación de módulo/acción. Servidor: `POST /api/auth/login` público con límite 10/15 min (`server/routes.ts:85`); credenciales + TOTP si el usuario tiene `twofa_secret` (`server/routes/auth.ts:44-65`). No filtra por escuela: el usuario se busca por correo (`storage.getUserByEmail`, `auth.ts:44`) y el token lleva `tenant_id`/`campus_id` (`auth.ts:67, 81`).
- **Propósito**: formulario de acceso con contraseña y segundo factor para personal (hoy, en la práctica, acceso de emergencia del superadministrador cuando `SSO_ONLY` está activo).
- **Estructura de la pantalla**: dos columnas. Izquierda: marca "Edupay" y lista decorativa de 7 roles administrativos (`login.tsx:53-61, 77-92`). Derecha: tarjeta con paso 1 (correo + contraseña con botón mostrar/ocultar, `:113-171`) o paso 2 (código TOTP o de respaldo, aviso de app autenticadora, botón "Volver al inicio de sesión", `:173-228`); pie con "Conexión segura y cifrada" y "© 2024 Edupay SaaS" (`:233-239`).

| Función | Dónde | Endpoint | Escritura/lectura | Estado | Evidencia |
|---|---|---|---|---|---|
| Iniciar sesión con correo y contraseña | Paso 1, botón "Ingresar al Sistema" | POST `/api/auth/login` | Escritura (emite JWT; no escribe BD salvo auditoría de emergencia) | Funciona | `login.tsx:24-51, 156-169`; `hooks/use-auth.tsx:109-139`; `server/routes/auth.ts:30-85` |
| Segundo factor (TOTP) | Paso 2 | POST `/api/auth/login` (mismo, con `totp_code`) | Lectura/validación | Funciona | `login.tsx:173-217`; `auth.ts:55-65` |
| Código de respaldo en lugar de TOTP | Paso 2 (campo hasta 35 caracteres) | POST `/api/auth/login` | Escritura: `consumeBackupCode` gasta el código | Funciona | `login.tsx:185-197`; `auth.ts:60-61` |
| Mostrar/ocultar contraseña | Paso 1 | - | Solo UI | Funciona | `login.tsx:140-152` |
| Volver al paso 1 | Paso 2 | - | Solo UI | Funciona | `login.tsx:218-226` |
| Registro de uso de emergencia | (automático, servidor) | INSERT en `audit_log` con `tenant_id` | Escritura | Funciona; solo si el usuario tiene escuela | `auth.ts:69-79` |
| Lista de roles administrativos | Columna izquierda | - | Texto fijo | Placeholder/decorativo (no refleja `ROLE_PERMISSIONS`) | `login.tsx:53-61` |
| Pie "© 2024" | Pie | - | Texto fijo | Dato fijo desactualizado | `login.tsx:238` |

- **Componentes compartidos que usa**: `useAuth().login` (`hooks/use-auth.tsx`), `useToast`, componentes `ui/*`; lo envuelve `LoginGate`.
- **Solapes detectados**: el paso TOTP duplica la lógica del paso TOTP de `sso-callback.tsx:123-151` (mismo propósito, dos implementaciones: aquí acepta códigos de respaldo hasta 35 caracteres `login.tsx:190`; allá solo 6 dígitos `sso-callback.tsx:139`). Si el canje SSO acepta códigos de respaldo: **[NO VERIFICADO]**. `client/src/lib/auth.ts:22-42` (`authService.login`) repite la llamada a `/api/auth/login`, pero `authService` no tiene importadores (`grep` de `lib/auth"` y `authService` solo devuelve su propia definición) y usa la clave `token` en vez de `auth_token` (`auth.ts:39`): código muerto.
- **Observaciones para reestructurar (propuesta)**: (1) renombrarla de forma explícita como "Acceso de emergencia" y servirla solo en `/acceso-emergencia`, retirando la lista de roles y el pie de 2024, que ya no tienen sentido sin login propio; (2) unificar el paso TOTP en un componente compartido con `sso-callback`; (3) eliminar `lib/auth.ts` si se confirma sin uso.

#### Acceso de padres (`client/src/pages/guardian-login.tsx`, 48 líneas)

- **Ruta(s)**: `/acceso-padres` (`App.tsx:225`). Constante `GUARDIAN_LOGIN_PATH` en `lib/guardian-session.ts:1`; a esa ruta mandan `redirectGuardianToLogin()` (`guardian-session.ts:3-9`) y `queryClient.ts:21-25` cuando un tutor con token no-SSO recibe 401/403.
- **En menú lateral**: no.
- **Permiso de acceso real**: público. Servidor: `POST /api/auth/guardian-login` con `ssoOnlyGate()` y límite 10/15 min (`auth.ts:197`, `routes.ts:86`). Verifica familia activa (`auth.ts:209-214`). El token lleva `tenant_id` y `campus_id` del tutor (`auth.ts:216-227`).
- **Propósito**: login con correo y contraseña del tutor (vía heredada, previa al SSO).
- **Estructura de la pantalla**: tarjeta única "Acceso de padres": mensaje de sesión terminada (leído de `sessionStorage`), correo, contraseña, botón "Ingresar al portal de padres" (`guardian-login.tsx:32-47`).

| Función | Dónde | Endpoint | Escritura/lectura | Estado | Evidencia |
|---|---|---|---|---|---|
| Iniciar sesión del tutor | Botón "Ingresar al portal de padres" | POST `/api/auth/guardian-login` | Escritura (emite JWT 24 h) | Funciona con `SSO_ONLY` apagado; con encendido devuelve 403 y redirige al Dashboard | `guardian-login.tsx:19-31`; `use-auth.tsx:144-163`; `auth.ts:197-233` |
| Mostrar motivo de cierre de sesión | Encabezado del formulario | - (sessionStorage) | Lectura local | Funciona | `guardian-login.tsx:17, 37`; `guardian-session.ts:3-5` |
| Redirigir al Dashboard si el login está deshabilitado | Tras error | GET `/api/auth/sso/config` | Lectura | Funciona | `guardian-login.tsx:28`; `sso-only.ts:38-55` |
| Si ya hay sesión de tutor, ir a `/` | Efecto al montar | - | Solo UI | Funciona | `guardian-login.tsx:18` |

- **Componentes compartidos que usa**: `useAuth().guardianLogin`, `lib/guardian-session.ts`, `lib/sso-only.ts`, `ui/*`.
- **Solapes detectados**: misma finalidad (autenticar tutor y guardar `auth_token/auth_type/auth_user`) que `magic-link-redirect.tsx:32-34` y `sso-callback.tsx:77-79`: tres pantallas escriben las mismas tres claves de `localStorage`. Los tres JWT de tutor se firman en sitios distintos con duración distinta: 24 h aquí (`auth.ts:226`), `GUARDIAN_TOKEN_SECONDS` = 4 h en la liga (`auth.ts:405`; `server/lib/guardian-session-limits.ts:2`) y `ssoTokenSeconds` en SSO (`server/lib/sso/service.ts:180`). Además `guardian-login` no escribe `session_started_at` (`auth.ts:216-224`), mientras que liga y SSO sí; `guardianSessionStart` cae a `iat` (`guardian-session-limits.ts:6-8`).
- **Observaciones para reestructurar (propuesta)**: pantalla sustituible por la entrada SSO; si el tutor ya solo entra por el Dashboard (nota de `PUT /api/guardian/profile/password` retirado, `server/routes/users.ts:220-226`), puede retirarse junto con `/api/auth/guardian-login`, `GUARDIAN_LOGIN_PATH` y la redirección de `redirectGuardianToLogin` (que habría que apuntar al Dashboard). Decisión de producto pendiente porque depende de que `SSO_ONLY` se encienda y de la app móvil (`docs/qa/plan-correcciones-2026-11.md:19, 38`).

#### Entrada desde el Dashboard (`client/src/pages/sso-callback.tsx`, 175 líneas)

- **Ruta(s)**: `/sso` (`App.tsx:224`). La aserción viaja en el fragmento `#a=<jwt>` (`sso-callback.tsx:30-37`).
- **En menú lateral**: no (la abre el Dashboard externo).
- **Permiso de acceso real**: público. Servidor: `POST /api/auth/sso/exchange` sin JWT; la aserción se verifica con la llave pública (`server/routes/sso.ts:83-97`), límite 10/15 min (`routes.ts:88`). El filtro por escuela lo hace `exchangeAssertion` mediante `external_identities` (`server/lib/sso/service.ts:42-75`): rechaza escuela no habilitada, no vinculada, cuenta desactivada y tutor sin familia activa (códigos en `sso.ts:12-26`).
- **Propósito**: canjear la aserción firmada por una sesión de EduPay (personal o tutor) y mandar a la persona a su pantalla.
- **Estructura de la pantalla**: tarjeta con 4 fases: `loading` (spinner), `totp` (código de 6 dígitos), `success` ("¡Acceso confirmado!"), `error` (mensaje + botón "Volver al Dashboard") (`sso-callback.tsx:116-171`).

| Función | Dónde | Endpoint | Escritura/lectura | Estado | Evidencia |
|---|---|---|---|---|---|
| Canje de la aserción | Automático al montar | POST `/api/auth/sso/exchange` | Escritura (marca la aserción como usada, actualiza `last_login_at`, audita `sso.login`) | Funciona | `sso-callback.tsx:62-95, 97-105`; `sso.ts:83-97`; `service.ts:150-192` |
| Segundo factor del personal en el canje | Fase `totp` | POST `/api/auth/sso/exchange` con `totp_code` | Lectura/validación | Funciona (solo 6 dígitos) | `sso-callback.tsx:74, 88, 123-150` |
| Guardar sesión y URL del Dashboard | Tras éxito | GET `/api/auth/sso/config` | Lectura; escribe `localStorage` (`auth_*`, `sso_dashboard_url`) | Funciona | `sso-callback.tsx:77-82`; `lib/dashboard-link.ts:19-33` |
| Redirigir según tipo | Tras éxito | - | Navegación completa a `/portal-3clics` (tutor) o `/` (personal) | Funciona | `sso-callback.tsx:85` |
| Mensajes amigables por código de error | Fase `error` | - | Solo UI | Parcial: cubre 7 de los códigos del servidor | `sso-callback.tsx:19-27` frente a `sso.ts:12-26` (faltan `SSO_TENANT_MISMATCH`, `SSO_FORBIDDEN_ROLE`, `SSO_SESSION_ENDED`, `SSO_INVALID_REQUEST`, `SSO_ALREADY_LINKED`; cae a `data.message`, `:89`) |
| Botón "Volver al Dashboard" | Fase `error` | GET `/api/auth/sso/config` | Lectura | Funciona | `sso-callback.tsx:48-60, 165-169` |

- **Componentes compartidos que usa**: `lib/sso-session.ts` (`markSsoActivity`), `lib/dashboard-link.ts` (`rememberDashboardUrl`), `ui/button`, `ui/input`.
- **Solapes detectados**: consulta `GET /api/auth/sso/config` dos veces en la misma pantalla (`:50` y `:82`) y la misma consulta existe en `lib/sso-only.ts:48`, `lib/dashboard-link.ts:36`, `LoginGate` y `BackToDashboardButton`: cinco puntos del cliente llaman al mismo endpoint. Paso TOTP duplicado con `login.tsx` (ver arriba).
- **Observaciones para reestructurar (propuesta)**: consolidar en un único módulo cliente "config de SSO" (una consulta cacheada) que usen `sso-callback`, `LoginGate`, `BackToDashboardButton` y `logout`; completar el mapa de mensajes.

#### Liga de pago por correo/mensaje (`client/src/pages/magic-link-redirect.tsx`, 114 líneas)

- **Ruta(s)**: `/pagar/:token` (`App.tsx:227`). Redirige a `/portal-3clics` por recarga completa (`magic-link-redirect.tsx:39`).
- **En menú lateral**: no.
- **Permiso de acceso real**: público. Servidor: `GET /api/auth/magic/:token` con `ssoOnlyGate()` y límite 10/15 min (`auth.ts:324`, `routes.ts:87`). Canje atómico con tope de 3 usos y 72 h, filtra por `tenant_id` del token y verifica familia activa (`auth.ts:347-396`).
- **Propósito**: canjear una liga de acceso de un solo propósito (pago) que el personal generó para un tutor.
- **Estructura de la pantalla**: tarjeta "Portal de Pagos / Instituto JFR" con estados `loading`, `success`, `expired` (410) y `error`, con botón a `/login` en los dos últimos (`magic-link-redirect.tsx:44-111`).

| Función | Dónde | Endpoint | Escritura/lectura | Estado | Evidencia |
|---|---|---|---|---|---|
| Canje de la liga | Automático al montar | GET `/api/auth/magic/:token` | Escritura (incrementa `uses`; un GET gasta un uso) | Funciona con `SSO_ONLY` apagado; cerrado con encendido | `magic-link-redirect.tsx:19-42`; `auth.ts:324-422` |
| Redirección al Dashboard si el login está deshabilitado | Tras 403 | GET `/api/auth/sso/config` | Lectura | Funciona | `magic-link-redirect.tsx:26` |
| Botones "Iniciar sesión" | Estados `expired`/`error` | - | Navega a `/login` | Roto en la práctica: `/login` no está en `App.tsx`; cae al catch-all y muestra el login de personal (o redirige con `SSO_ONLY`). El tutor no tiene ahí un acceso propio | `magic-link-redirect.tsx:86, 105`; `App.tsx:223-229` |
| Texto "Instituto JFR" y "72 horas" | Encabezado y estado `expired` | - | Texto fijo | Dato fijo: nombre de escuela embebido, no multi-escuela | `magic-link-redirect.tsx:52, 76` |

- **Componentes compartidos que usa**: `lib/sso-only.ts`, `ui/button`.
- **Solapes detectados**: guarda `auth_token/auth_type/auth_user` igual que `guardian-login` y `sso-callback`. El lado emisor de la liga vive en otra vista: `estudiantes.tsx:55` (POST `/api/admin/magic-link`) y `:81-83` (historial), ambos con `ssoOnlyGate` (`auth.ts:238, 427`).
- **Observaciones para reestructurar (propuesta)**: es el candidato más claro a retirar junto con `POST /api/admin/magic-link`, su historial y la tabla `magic_link_tokens`, si se confirma `SSO_ONLY`. Mientras tanto: quitar el nombre fijo de escuela y apuntar los botones a algo que exista.

#### Checkout heredado (`client/src/pages/checkout.tsx`, 48 líneas)

- **Ruta(s)**: ninguna en `App.tsx`. Solo lo importa `components/payment-modal.tsx:1`; y `PaymentModal` **no tiene ningún importador** en `client/src` (búsqueda de `PaymentModal`/`payment-modal` fuera del propio archivo sin resultados).
- **En menú lateral**: no.
- **Permiso de acceso real**: ninguno; no llama a la API.
- **Propósito**: modal que resume un cargo y reenvía al portal con `?cargo=<id>`.
- **Estructura de la pantalla**: modal fijo con concepto, alumno, monto, botón "Continuar al pago seguro" (si hay `VITE_STRIPE_PUBLISHABLE_KEY`) o mensaje "no disponible", y botón "Cerrar" (`checkout.tsx:20-46`).

| Función | Dónde | Endpoint | Escritura/lectura | Estado | Evidencia |
|---|---|---|---|---|---|
| Resumen del cargo y enlace a `/portal-3clics?cargo=` | Modal | Ninguno | Solo UI | Muerto (sin ruta ni importador alcanzable) | `checkout.tsx:24-34`; `payment-modal.tsx:1, 21-27` |
| Aviso de pago de tarjeta no disponible | Modal | Ninguno | Solo UI | Muerto | `checkout.tsx:18, 35-39` |

- **Componentes compartidos que usa**: `ui/card`, `ui/button`; envuelto por `PaymentModal`.
- **Solapes detectados**: el enlace `?cargo=` lo procesa el portal (`portal-padres-3clics.tsx:226-236`), que es la única función realmente viva de este flujo.
- **Observaciones para reestructurar (propuesta)**: eliminar `checkout.tsx` y `payment-modal.tsx`. `docs/PORTAL-PADRES-RUTAS.md:11` los lista como parte del inventario del portal; esa fila quedaría obsoleta.

#### Página no encontrada (`client/src/pages/not-found.tsx`, 21 líneas)

- **Ruta(s)**: catch-all `<Route component={NotFound} />` del bloque de personal no superadmin (`App.tsx:203`). El superadmin usa `AdminDashboard` como catch-all (`App.tsx:135`); el tutor nunca la ve (`App.tsx:87-89`).
- **En menú lateral**: no.
- **Permiso de acceso real**: cualquier personal con sesión; sin llamadas a API.
- **Propósito**: mostrar 404.
- **Estructura de la pantalla**: tarjeta con icono y texto en inglés "404 Page Not Found / Did you forget to add the page to the router?" (`not-found.tsx:11-16`), texto de plantilla de desarrollo sin traducir.

| Función | Dónde | Endpoint | Escritura/lectura | Estado | Evidencia |
|---|---|---|---|---|---|
| Mensaje 404 | Pantalla | Ninguno | Solo UI | Funciona, pero con texto de plantilla en inglés y sin enlace de regreso | `not-found.tsx:4-20` |

- **Componentes compartidos que usa**: `ui/card`.
- **Solapes detectados**: ninguno de función. Inconsistencia de comportamiento: el superadmin ve el Dashboard en lugar de un 404 (`App.tsx:135`).
- **Observaciones para reestructurar (propuesta)**: traducir, agregar botón "Ir al inicio" y usar el mismo criterio para superadmin y personal.

#### Portal de padres - "Mi Portal de Pagos" (`client/src/pages/portal-padres-3clics.tsx`, 999 líneas)

- **Ruta(s)**: para un tutor autenticado se muestra **en cualquier ruta**, sin evaluar `Switch` (`App.tsx:86-89`). Para personal existe `/portal-3clics` (`App.tsx:187`), pero no aparece en el menú ni en `permissions.ts` (sin coincidencias de "portal"/"guardian"/"tutor" en `shared/permissions.ts`). El personal que la abra por URL recibirá 403 en `/api/guardian/dashboard` porque `authenticateGuardian` exige `type === "guardian"` (`server/routes/shared.ts:179`): ruta alcanzable pero rota para personal. Destino de `sso-callback` y `magic-link-redirect` para tutores (`sso-callback.tsx:85`, `magic-link-redirect.tsx:39`) y del enlace `?cargo=` (`checkout.tsx:33`).
- **En menú lateral**: no (el tutor no tiene sidebar ni header; `App.tsx:87-89` devuelve solo el portal). No hay botón de "Cerrar sesión" ni acceso a perfil para el tutor: `logout` solo se usa en `sidebar.tsx:656`, `initial-password-change.tsx:44`, `required-two-factor.tsx:56` (búsqueda de `logout`).
- **Permiso de acceso real**: cliente, solo `guardian` presente en `useAuth` (`App.tsx:87`). Servidor, `authenticateGuardian` (JWT tipo tutor, no expirado, `password_version` vigente) en las tres rutas (`shared.ts:173-193`). Filtro por escuela: `dashboard` exige `tenant_id`, verifica el tutor con `getGuardianScoped` y filtra alumnos, cargos y pagos por `tenant_id` (`server/routes/admin.ts:141-155`); `pagar` compara el tenant del cargo con el del token (`server/routes/guardian.ts:478-483`); `spei-intent` valida pertenencia por `getChargeByGuardian` y consulta el saldo con `tenant_id` y `campus_id` (`guardian.ts:259-276`); `institutional-info` consulta con `g.id` y `g.tenant_id` del JWT (`server/routes/guardian-institution.ts:14-20`). Observación: `getChargeByGuardian` en sí no filtra por tenant (`server/storage.ts:334-346`); lo compensan los chequeos posteriores.
- **Propósito**: que el tutor vea sus cargos pendientes y saldo a favor, y los pague (SPEI o tarjeta) en un flujo móvil de 3 pasos; ver pagos recientes.
- **Estructura de la pantalla** (`:897-988`): (1) encabezado con botón "Dashboard", título, nombre de la escuela; (2) "pestañas" Pagar / Historial; (3) indicador de pasos 1 Seleccionar → 2 Método → 3 Confirmar (oculto en éxito y SPEI pendiente); (4) tarjeta de contenido que muestra según `step`: `select`, `pay`, `confirm`, `spei-pending`, `card-pending`, `success`; (5) debajo, solo en el paso `select`, la lista "Pagos recientes". Métodos de pago ofrecidos: Transferencia SPEI, Tarjeta de crédito/débito, Pago en OXXO (`:514-518`).

| Función | Dónde | Endpoint | Escritura/lectura | Estado | Evidencia |
|---|---|---|---|---|---|
| Cargar cargos pendientes, saldo, historial | Al montar | GET `/api/guardian/dashboard` | Lectura | Funciona. Devuelve además `students` y `paymentMethods` que la vista no usa | `portal:223-225`; `admin.ts:136-185`; uso de campos en `portal:232-981` (solo `pendingCharges`, `totalPendingBalance`, `saldo_a_favor_centavos`, `paymentHistory`) |
| Mostrar nombre de la escuela | Encabezado | GET `/api/guardian/institutional-info` | Lectura | Funciona (el logo se pide pero no se muestra) | `portal:204-207, 904-906`; `guardian-institution.ts:6-27` |
| Botón "Dashboard" | Encabezado | Ninguno (usa URL guardada en `localStorage`) | Navegación | Funciona solo si el tutor entró por SSO (la URL se guarda en `sso-callback.tsx:82`) | `portal:902`; `back-to-dashboard-button.tsx:21-37`; `dashboard-link.ts:25-33` |
| Tarjeta "Pendiente" y "A tu favor" | Paso `select` | (dato del dashboard) | Lectura | Funciona; el saldo a favor es solo informativo ("La escuela lo aplicará a tu próximo cargo") | `portal:380-398`; `admin.ts:164-183` |
| Lista de cargos con selección múltiple, badge "Vencido", recargo | Paso `select` | (dato del dashboard) | Solo UI | Funciona | `portal:400-465`; `vencido` calculado en servidor `admin.ts:178-179` |
| Preselección por `?cargo=<id>` | Al montar | (dato del dashboard) | Solo UI | Funciona (una sola vez) | `portal:226-236` |
| "Pagar seleccionados" / "Pagar todo" | Paso `select` | Ninguno aún | Navegación al paso `pay` con método `spei` por defecto | Funciona | `portal:371-376, 467-487` |
| Elegir método (SPEI / tarjeta / OXXO) | Paso `pay` | Ninguno | Solo UI | SPEI y tarjeta: funcionan. **OXXO: simulado/inoperante** (ver abajo) | `portal:514-541` |
| Pago con tarjeta: tokenizar con Stripe `CardElement` y cobrar | Paso `confirm` | Stripe JS `createPaymentMethod` + POST `/api/guardian/pagar` | Escritura (PaymentIntent confirmado, `payments`, `payment_applications`, `charges`) | Funciona. Un cargo por iteración; no admite pagos parciales | `portal:291-336, 244-250, 664-679`; `guardian.ts:463-615` |
| Pago por SPEI: crear PaymentIntent y mostrar `PaymentElement` | Paso `confirm` | POST `/api/guardian/spei-intent` + Stripe `confirmPayment` | Escritura (PaymentIntent y filas `payments` en estado `pendiente`) | Funciona; la acreditación final llega por webhook | `portal:338-362, 584-611, 136-197`; `guardian.ts:232-448` |
| Opción de tarjeta dentro del `PaymentElement` del flujo SPEI | Paso `confirm` (SPEI) | (mismo `spei-intent`) | Escritura | Parcial/inconsistente: el PI admite `customer_balance` y `card` (`guardian.ts:346`) y la pantalla va a "Estamos confirmando tu transferencia" aunque se pague con tarjeta | `portal:176-181, 164, 608`; `guardian.ts:346, 416-424` (registra `metodo='spei'`) |
| Resumen del pago | Paso `confirm` | (dato del dashboard) | Solo UI | Funciona | `portal:633-661` |
| Pago en OXXO | Paso `pay`/`confirm` | POST `/api/guardian/pagar` con `metodo_pago: "oxxo"` | Ninguna (rechazada) | Placeholder: el servidor solo acepta `"tarjeta"` y responde 422 "Pago con tarjeta no disponible por ahora" | `portal:331-334, 516-517, 716`; `guardian.ts:475-477` |
| Tarjetas de prueba (4242...) | Paso `confirm` | Ninguno | Solo UI | Solo con `import.meta.env.DEV`; no sale en producción | `portal:32-36, 681-702` |
| Pantalla de éxito con folio y UUID CFDI | Paso `success` | (respuesta de `/pagar`) | Solo UI | Parcial: el folio funciona; el UUID CFDI nunca se muestra porque el servidor siempre devuelve `cfdi: null` | `portal:806-824`; `guardian.ts:496, 589` |
| Pantalla "Pago pendiente de confirmación" | Paso `card-pending` | invalida `/api/guardian/dashboard` | Lectura | Funciona | `portal:255-257, 964-976` |
| Pantalla "Estamos confirmando tu transferencia" | Paso `spei-pending` | invalida `/api/guardian/dashboard` | Lectura | Funciona (no hay sondeo; el tutor debe volver) | `portal:754-781` |
| Historial "Pagos recientes" | Debajo del paso `select` | (dato del dashboard) | Lectura | Funciona; muestra todos los estados con insignia verde fija | `portal:843-885, 872-877, 980-986` |
| Pestañas "Pagar" / "Historial" | Encabezado | Ninguno | Solo UI | Placeholder: ambas solo hacen `setStep("select")`; "Historial" no abre un historial separado | `portal:912-929` |
| Indicador de pasos | Encabezado | Ninguno | Solo UI | Funciona | `portal:932-956` |
| Mapeo de errores de Stripe a español | Toasts | Ninguno | Solo UI | Funciona | `portal:52-91` |
| Texto "Pago seguro con encriptación SSL" | Paso `confirm` | Ninguno | Texto fijo | Texto fijo | `portal:719-722` |

- **Componentes compartidos que usa**: `BackToDashboardButton`, `ui/card|button|badge`, `useToast`, `useAuth`, `apiRequest`/`queryClient`, `@shared/payment-confirmation` (`isConfirmedCardPaymentResponse`), `@shared/school-date`. Stripe: `@stripe/react-stripe-js`. Los subcomponentes (`SelectCharges`, `PaymentMethod`, `SpeiPending`, `PaymentSuccess`, `PaymentHistory`) están definidos dentro del componente (`:365, 493, 754, 784, 843`) y se recrean en cada render.
- **Solapes detectados**:
  - Nombre de la escuela: la misma consulta `GET /api/guardian/institutional-info` se hace aquí (`:204-207`) y en `InstitutionProvider` global (`hooks/use-institution.tsx:19-34`), con claves de caché distintas: dos peticiones idénticas por carga. El nombre del provider (valor por defecto "Instituto JFR", `use-institution.tsx:24`) no se usa aquí.
  - Pago en tarjeta/SPEI del tutor frente al pago manual del personal: `POST /api/admin/charges/:id/pagar-manual` (usado en `planes-pago.tsx`, y por el asistente `assistant-actions.ts:1108`) y `POST /api/payments/manual` (opciones en `caja-conciliacion.tsx:204`). Son rutas distintas con el mismo efecto contable (aplicar pago a cargo); la lógica de saldo `chargeBalance` se reutiliza en servidor (`guardian.ts:282, 534`; `admin.ts:162`).
  - Saldo a favor: se muestra aquí (solo lectura) y se administra en `familias.tsx`, `credit-refunds-panel.tsx`, `family-credit-card.tsx` y `admin-dashboard.tsx` (búsqueda de `saldo_a_favor`).
  - Historial de pagos del tutor frente a Pagos del personal (`/pagos`): mismos datos (`payments`) con filtro distinto (por tutor vs por escuela/campus).
  - Dos caminos de tarjeta: `CardElement` + `/pagar` (PaymentIntent confirmado en servidor) y `PaymentElement` + `/spei-intent` (confirmación en cliente, ledger por webhook). La documentación de `guardian.ts:230` dice "Tarjeta conserva el flujo existente".
- **Observaciones para reestructurar (propuesta)**:
  - Quitar OXXO de la lista mientras el servidor no lo soporte, o implementarlo.
  - Decidir un único camino de tarjeta y limitar el `PaymentElement` de SPEI a `customer_balance`, o reflejar el estado correcto si se paga con tarjeta.
  - "Historial" debería ser una pestaña real (hoy se duplica como lista al pie del paso 1).
  - Añadir "Cerrar sesión" y un acceso a perfil o aviso de que el perfil se edita en el Dashboard (`profile.tsx:81-82` tiene ramas de tutor que hoy son inalcanzables, porque el tutor nunca llega a `/profile`: `App.tsx:87-89`).
  - Dejar de pedir `students` y `paymentMethods` en el dashboard del tutor (`admin.ts:174, 184`) si no se van a mostrar, o mostrarlos (por ejemplo lista de hijos).
  - Sacar los subcomponentes del cuerpo del componente.
  - Corregir `docs/PORTAL-PADRES-RUTAS.md`: cita `pages/parent-portal.tsx` (`:8`) y `components/layout/mobile-header.tsx` (`:10`), que ya no existen en el repo (listado de `client/src/pages` y búsqueda de `mobile-header` solo devuelve CSS), y omite `GET /api/guardian/institutional-info` en la fila del portal (aunque sí la cubre en `:9`).

#### Componentes de acceso y sesión relacionados

##### LoginGate (`client/src/components/login-gate.tsx`, 45 líneas)
- Hace `GET /api/auth/sso/config` (vía `fetchLoginDecision`, `sso-only.ts:46-55`). Muestra el login si la decisión es `normal`/`emergency`; si es `redirect` va al Dashboard con aviso "EduPay ya no tiene inicio de sesión propio"; si es `blocked` muestra solo texto (`login-gate.tsx:21-44`). Solo envuelve a `Login`, no a `GuardianLogin` ni a `MagicLinkRedirect`. Estado: funciona. Lectura pública.

##### SessionExpiryWarning (`client/src/components/session-expiry-warning.tsx`, 109 líneas)
- Montado globalmente en `App.tsx:231` (también para tutores con sesión SSO). Sin llamadas directas: "Continuar en EduPay" llama `extendSsoSession()` (POST `/api/auth/sso/renew`, `sso.ts:103-122`) y "Salir ahora" llama `endSsoSession()` (`session-expiry-warning.tsx:48-54, 98-103`). Diálogo modal de inactividad (2 min) y aviso no modal del tope de 8 h del personal (10 min) (`:19-25, 58-79`). El aviso del tope no aplica a tutores (`lib/sso-session.ts`, `sessionCapDeadlineMs` exige `type === "user"`). Estado: funciona. Detalle fino de `extendSsoSession` y del vigilante: **[NO VERIFICADO]** (leí solo el inicio de `sso-session.ts`).

##### PaymentModal (`client/src/components/payment-modal.tsx`, 28 líneas)
- Envoltorio que solo renderiza `Checkout`. Sin importadores. Estado: muerto.

##### FamilyCreditCard (`client/src/components/family-credit-card.tsx`, 75 líneas)
- Tarjeta de saldo a favor para personal. Dos acciones: "Aplicar como sugiere" (POST `/api/admin/family-credits/aplicar-propuesta`) y "Asignar a la familia" (POST `/api/admin/family-credits/asignar-familia`, motivo obligatorio) (`family-credit-card.tsx:31-39`). Servidor: `authenticateToken` + `PAYMENTS.PROCESS`, con `tenant_id` y `campus_id` del usuario (`server/routes/family-credits.ts:10-15`). Se usa en `admin-dashboard.tsx:589` (sin `canApply`, solo vista previa con enlace) y `excepciones-conciliacion.tsx:248` (con `canApply`). Estado: funciona. Hay otro endpoint de aplicar saldo a favor, `POST /api/admin/family-credits/:creditId/aplicar` (`server/routes/admin.ts:1047`): dos rutas para la misma idea, se desconoce cuál usa `familias.tsx` en detalle **[NO VERIFICADO]**.

##### StripeReviewCard (`client/src/components/stripe-review-card.tsx`, 91 líneas)
- Tarjeta de "Cobro Stripe por revisar" con dos resoluciones: "Resuelto fuera del sistema" o "Registrar como saldo a favor", cada una con doble confirmación y justificación (`:33-57, 59-89`). POST `/api/conciliacion/excepciones/stripe/:id/resolver` con `PAYMENTS.PROCESS` y filtro por `tenant_id` (`server/routes/stripe-review.ts:9-27`). Se usa en `admin-dashboard.tsx:595` y `excepciones-conciliacion.tsx:255`. Estado: funciona. Es de personal; no pertenece al portal de padres, aunque se agrupó aquí.

#### Asistente flotante y encabezado

##### AssistantWidget (`client/src/components/AssistantWidget.tsx`, 1099 líneas)
- Dónde vive: se monta en el layout del superadmin y en el del resto del personal (`App.tsx:140, 208`); no existe para tutores ni para usuarios sin sesión. Se abre con el evento `assistant:toggle` que dispara el botón "Asistente" del header (`header.tsx:103-111`; `AssistantWidget.tsx:632-644`). Su estado se reinicia al cambiar de cuenta (`:599-621`).
- Qué hace (UI): chat con mensajes en Markdown; sugerencias de navegación; tarjetas de resultado de consultas; botones de ir a un alumno (`/estudiantes?studentId=`, `:850-852`); resultados de diagnóstico con botón de corrección automática; tarjeta de exportación; tarjeta de acción sugerida con confirmación (`SuggestActionCard`). Etiquetas de páginas actuales en `PAGE_LABELS` (`:142-165`).
- Endpoints que llama:

| Función | Endpoint | Permiso en servidor | Evidencia |
|---|---|---|---|
| Conversación y navegación (envía `message`, `currentPath`, `history`) | POST `/api/assistant/chat` | `authenticateToken`; exige `tenant_id` y `campus_id` de sesión; rechaza campus ajeno y mensajes de más de 500 caracteres; permisos por intención (`hasPermissionForUser` en exportación, becas y acciones) | `AssistantWidget.tsx:793-801`; `server/routes/assistant.ts:154-190, 204, 287-333, 370-373` |
| Diagnóstico de módulo | POST `/api/assistant/diagnose` | `SETTINGS.READ` o `SETTINGS.CONFIGURE`; reparación automática exige `SETTINGS.CONFIGURE` | `AssistantWidget.tsx:687-690`; `assistant.ts:40-42, 500-524` |
| Reparación automática | POST `/api/assistant/diagnose` con `autoFixConfirmed: true` | `SETTINGS.CONFIGURE` | `AssistantWidget.tsx:740-743`; `assistant.ts:522-524` |
| Descarga de reporte (señal de exportación) | POST al `endpoint` que indique el servidor: `/api/reportes/{financiero,estudiantes,admisiones,cobranza,consejo,contable,antiguedad-saldos,riesgo}/exportar` | permiso propio de cada reporte; el asistente exige `FINANCIAL.READ` (financiero/cobranza) o `REPORTS.READ` (resto) antes de ofrecerlo | `AssistantWidget.tsx:208-227`; `assistant-knowledge.ts:1198-1261`; `assistant.ts:198-209` |
| Acción sugerida con confirmación (pago manual, resolver excepción bancaria, asignar beca, cancelar plan de pagos) | POST al `endpoint` de la señal: `/api/admin/charges/:id/pagar-manual`, `/api/conciliacion/excepciones/:id/resolver`, `/api/admin/students/:id/beca`, `/api/planes-pago/:id/cancelar` | permiso propio de cada endpoint (no revisado uno por uno) **[NO VERIFICADO]** | `AssistantWidget.tsx:286-296`; `assistant-actions.ts:1108, 1220, 1295, 1375` |

- Solapes: el widget ejecuta las mismas escrituras que las pantallas de Caja/Conciliación, Planes de pago y Becas (pago manual, resolución de excepción, beca, cancelación de plan) y las mismas exportaciones que las pantallas de reportes: es una segunda vía de entrada a funciones ya existentes. Las llamadas se hacen con `fetch` crudo y token de `localStorage` (`:213, 286`), no con `apiRequest`, así que no pasan por `notifyInvalidSession` (`queryClient.ts:6-33`). El cliente manda `history` pero el servidor usa su propio historial confiable (`assistant.ts:154-156, 376`; el `history` del cuerpo solo se usa para la heurística de seguimiento contextual `assistant.ts:44-52`).
- Observación (propuesta): el asistente no está disponible para tutores; no hay ayuda equivalente en el portal. `PAGE_LABELS` omite rutas existentes (`/reporte-riesgo`, `/reporte-consejo`, `/reporte-antiguedad-saldos`, `/centro-comandos`, `/dashboard-admisiones`, `/reportes-admisiones`, entre otras), solo afecta el saludo.

##### Header (`client/src/components/layout/header.tsx`, 156 líneas)
- Se renderiza para personal y superadmin (`App.tsx:97, 154`); nunca para tutores, por lo que sus ramas `guardian` (`header.tsx:19, 122, 136, 145`) son código inalcanzable.
- Contenido y funciones:

| Función | Endpoint | Evidencia |
|---|---|---|
| Filtros globales Ciclo, Nivel, Período (estado en `useAcademicFilter`; los consumen `admin-dashboard`, `catalogo-productos`, `estudiantes`, `familias`) | Ninguno propio | `header.tsx:41-94`; `hooks/use-academic-filter.tsx` |
| Se ocultan en `/estudiantes` y `/familias` porque tienen filtros propios | - | `header.tsx:23-24` |
| Buscador universal (`GlobalSearch`, mínimo 3 caracteres, debounce de 300 ms) | GET `/api/search?q=` con `authenticateToken`; alumnos, tutores, pagos y cargos; filtra por `tenant_id`, y por `campus_id` salvo `super_admin` y `administrador_general`; sin chequeo de módulo/acción propio | `header.tsx:97`; `GlobalSearch.tsx:38-60`; `server/routes/misc.ts:1666-1686` |
| Botón "Dashboard" (con `allowFetch`) | GET `/api/auth/sso/config` si no hay URL guardada | `header.tsx:101`; `back-to-dashboard-button.tsx:19-26` |
| Botón "Asistente" | Evento `assistant:toggle` | `header.tsx:103-111` |
| Botón de perfil (correo y etiqueta de rol) a `/profile` | Ninguno | `header.tsx:113-152` |

- Lo que **no** hay: no hay campana de avisos/notificaciones ni menú desplegable de usuario ni "Cerrar sesión" en el header (`logout` vive en el sidebar, `sidebar.tsx:656`). La etiqueta de rol solo conoce 6 roles y muestra "Administrador" para `super_admin` (`header.tsx:139-145`).
- Solapes: `/profile` también es accesible desde el sidebar **[NO VERIFICADO]** (no leí `sidebar.tsx` completo); el buscador solapa funcionalmente con los buscadores propios de Estudiantes y Familias, que obligan a ocultar los filtros del header (`header.tsx:23-24`). El superadmin cuenta con la ruta `/perfil` y `/profile` (`App.tsx:119-120`) mientras el resto solo `/profile` (`App.tsx:192`).
- Propuesta: mover Ciclo/Nivel/Período a las pantallas que los usan (hoy solo cuatro), y agregar el menú de usuario con "Cerrar sesión" para consolidar acceso a perfil y salida.

#### Resumen del grupo

##### Funciones duplicadas dentro del grupo
1. Escritura de la sesión en `localStorage` (`auth_token`, `auth_type`, `auth_user`) en cuatro sitios: `use-auth.tsx:119-121, 154-156`, `magic-link-redirect.tsx:32-34`, `sso-callback.tsx:77-79`.
2. Tres entradas distintas para el mismo tutor con duraciones de token distintas: contraseña 24 h (`auth.ts:226`), liga 4 h (`auth.ts:405`; `guardian-session-limits.ts:2`), SSO configurable (`service.ts:180`).
3. Paso TOTP en `login.tsx` y en `sso-callback.tsx`.
4. `GET /api/auth/sso/config` consultado desde 5 puntos del cliente (sso-callback dos veces, sso-only.ts, dashboard-link.ts, LoginGate, BackToDashboardButton).
5. `GET /api/guardian/institutional-info` consultada dos veces en el portal (página + `InstitutionProvider`).
6. Dos rutas de tarjeta en el portal (`CardElement`+`/pagar` y `PaymentElement`+`/spei-intent`).
7. `lib/auth.ts` repite `login`/`guardianLogin` de `use-auth.tsx`.

##### Duplicadas con otros grupos
- Pago de cargo: portal de tutor (`/api/guardian/pagar`, `/api/guardian/spei-intent`) frente a pago manual del personal en Caja/Conciliación (`/api/payments/manual`, `caja-conciliacion.tsx:204`) y Planes de pago (`/api/admin/charges/:id/pagar-manual`), más el asistente.
- Saldo a favor: `portal-padres-3clics.tsx:394` (lectura) frente a `familias.tsx`, `admin-dashboard.tsx`, `excepciones-conciliacion.tsx`, `credit-refunds-panel.tsx`.
- Historial de pagos del tutor frente a `/pagos` del personal.
- Emisión de liga mágica (`estudiantes.tsx:55`) y su canje (`magic-link-redirect.tsx`): dos extremos de una función que se cerraría con `SSO_ONLY`.
- Asistente: pago manual, resolución de excepción, beca y exportaciones repiten funciones de Caja, Becas, Planes de pago y Reportes.
- `FamilyCreditCard` y `StripeReviewCard` aparecen en `admin-dashboard.tsx` y `excepciones-conciliacion.tsx` (mismo componente en dos vistas).

##### Código muerto o inalcanzable hallado
- `client/src/pages/checkout.tsx` y `client/src/components/payment-modal.tsx`: sin ruta ni importador vivo.
- `client/src/lib/auth.ts` (`authService`): sin importadores; además usa clave `token` distinta.
- Ramas de tutor en `header.tsx` (`:19, 122, 136, 145`) y en `profile.tsx` (`:81-82`): el tutor nunca ve Header ni `/profile` (`App.tsx:87-89`).
- Ruta `/portal-3clics` para personal (`App.tsx:187`): alcanzable por URL pero inútil (403 en `/api/guardian/dashboard`).
- Opción OXXO del portal: seleccionable pero siempre rechazada (`guardian.ts:475-477`).
- Pestaña "Historial" del portal: sin comportamiento propio (`portal:923-928`).
- UUID CFDI en la pantalla de éxito: nunca llega (`guardian.ts:496`).
- Condicional por `SSO_ONLY` encendido: `guardian-login.tsx` y `magic-link-redirect.tsx` pasan a ser pantallas de redirección (no código muerto hoy, sí lo serían tras encender la bandera). `login.tsx` sigue vivo como acceso de emergencia.
- Botones a `/login` en `magic-link-redirect.tsx:86, 105`: la ruta no está definida.
- Documentación obsoleta: `docs/PORTAL-PADRES-RUTAS.md` cita `parent-portal.tsx` y `mobile-header.tsx`, inexistentes.

##### Tamaño aproximado (líneas)
| Vista / componente | Líneas |
|---|---|
| portal-padres-3clics.tsx | 999 |
| AssistantWidget.tsx | 1099 |
| login.tsx | 244 |
| sso-callback.tsx | 175 |
| header.tsx | 156 |
| magic-link-redirect.tsx | 114 |
| session-expiry-warning.tsx | 109 |
| stripe-review-card.tsx | 91 |
| family-credit-card.tsx | 75 |
| checkout.tsx | 48 |
| guardian-login.tsx | 48 |
| login-gate.tsx | 45 |
| payment-modal.tsx | 28 |
| not-found.tsx | 21 |

##### Conteo de funcionalidades documentadas
- Vistas: 7. Filas de funcionalidad en las tablas de vistas: login 8, guardian-login 4, sso-callback 6, magic-link 4, checkout 2, not-found 1, portal 21 = 46. Más componentes (LoginGate, SessionExpiryWarning, PaymentModal, FamilyCreditCard, StripeReviewCard), AssistantWidget (5) y Header (6).

##### Hallazgos de seguridad y robustez para revisar (no se cambió nada)
- `POST /api/guardian/spei-intent` no tiene limitador propio; el limitador de pagos solo cubre `/api/guardian/pagar` (`server/routes.ts:96`). Además `financialRequestValidation` lista `/api/guardian/pagar` pero no `/api/guardian/spei-intent` (`server/lib/financial-request-validation.ts:15`).
- Cualquier 403 que reciba un tutor (por ejemplo "el cargo no pertenece a tus alumnos", `guardian.ts:262`) activa `redirectGuardianToLogin()` y borra la sesión, incluso en sesiones SSO, porque el bloque SSO de `notifyInvalidSession` solo corta si el 401 o `Token inválido` (`client/src/lib/queryClient.ts:13-25`). Es consecuencia de la lógica cliente leída; no se reprodujo.
- `GET /api/auth/magic/:token` consume un uso en un GET (`auth.ts:347-356`); ya señalado en `docs/qa/inventario-2026-11-D-portal-reportes-asistente.md:96`.
- `GET /api/search` solo exige `authenticateToken` (sin módulo/acción) y filtra por tenant/campus según rol (`misc.ts:1666-1700`).
- `docs/qa/inventario-2026-11-D-portal-reportes-asistente.md` (H-D03) indica que el JWT de la liga no lleva `campus_id`; hoy sí lo lleva (`auth.ts:403` y comentario `:402`). El inventario QA está desactualizado en ese punto.

##### No verificado
- Valor real de `SSO_ONLY`/`EMERGENCY_LOGIN_ENABLED` en producción.
- Soporte de códigos de respaldo en el canje SSO.
- Detalle completo de `lib/sso-session.ts` (`extendSsoSession`, `endSsoSession`) y de `sidebar.tsx`.
- Permisos de cada endpoint de acción sugerida del asistente y de los endpoints de exportación.
- Comportamiento en ejecución (ninguna prueba ni servidor se ejecutó).
