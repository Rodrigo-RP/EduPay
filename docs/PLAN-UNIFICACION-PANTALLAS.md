# Plan de unificación de pantallas

**Estado:** propuesta de trabajo, 28-dic-2026. Rama `puente-firebase`. **No cambia código.**
**Para qué sirve:** definir cómo las 39 vistas actuales del personal se agrupan en unas 10 pantallas, una por categoría de tarea, con las funciones relacionadas como pestañas y sin funciones repetidas. Se basa en `docs/INVENTARIO-VISTAS.md` (estado y evidencia por vista) y en las decisiones de Karla del 28-dic-2026 (sección 8 del inventario).

**Alcance y límites**
- **Fuera de alcance: el portal de padres** (`portal-padres-3clics`, `guardian-login`, `acceso-padres`, `magic-link-redirect`, `/api/guardian/*`, sesión del tutor). No se modifica nada hasta que Karla revise cada función.
- Todo se leyó en la rama `puente-firebase`. Qué versión corre en producción y cuáles de estas funciones usa la escuela cada día [NO VERIFICADO]; antes de retirar una función conviene confirmar con el cliente (`docs/PREGUNTAS-PARA-EL-CLIENTE.md`).
- Los estados (funciona, parcial, maqueta, muerto) son los del inventario: salen de leer código, no de ejecutarlo.

## 1. Cómo se hace sin romper nada

Hallazgo que simplifica el plan: cada pantalla es un componente que se exporta solo y se dibuja dentro del mismo diseño (menú lateral, encabezado y `main`), registrado en dos bloques de rutas de `client/src/App.tsx` (superadmin, líneas 92-143, y personal, líneas 150-209). Por eso la primera unión **no reescribe pantallas**: un contenedor con pestañas muestra los componentes actuales, y las rutas viejas redirigen a la pestaña que les corresponde.

Reglas de ejecución:
1. Una pestaña solo aparece si el rol tiene el permiso de la pantalla original. El permiso del servidor no cambia.
2. Cada ruta vieja sigue funcionando con una redirección (`/cargos` va a `/cobranza?tab=cargos`). Así no se rompen enlaces guardados, el asistente flotante ni las pruebas e2e que navegan por URL.
3. Se monta solo la pestaña activa, para no duplicar consultas.
4. Se unifica en un solo lugar el registro de rutas del superadmin y del personal; hoy el superadmin no tiene seis rutas que el personal sí.
5. El rol `admisiones` tiene hoy un menú fijo propio; se mantiene y se apunta a las pantallas nuevas.
6. Primero se agrupa; después, ya dentro de cada pantalla, se retiran maquetas y duplicados con pruebas. Nada de esto toca cifras ni esquema.

## 2. Menú resultante

De 27 opciones a 10 (9 por rol, más el botón de Capacitación que ya existe):

| Pantalla | Pestañas | Quién la ve (permiso de la pestaña original) |
|---|---|---|
| Inicio | Tablero por rol (con el bloque del contador) | Todos |
| Personas | Estudiantes, Familias, Personal | Estudiantes y Familias: según su permiso; Personal: `USERS.READ` |
| Cobranza | Cargos, Cuentas por cobrar, Planes de pago | `CHARGES.READ`, `RECEIVABLES.READ` |
| Caja y banco | Caja, Conciliación, Excepciones, Pagos (solo lectura) | `RECEIVABLES.READ`, `PAYMENTS.READ` |
| Fiscal | Facturación (CFDI), Calendario fiscal | `FISCAL.READ` |
| Catálogo y precios | Productos, Conceptos, Asignación de precios, Becas | `CONCEPTS.READ`, `SCHOLARSHIPS.ASSIGN` |
| Reportes | Índice por permiso: Resumen financiero, Cartera, Admisiones | `REPORTS.READ`, `FINANCIAL.READ` |
| Admisiones | Resumen, Reportes (solo para admisiones y asistente) | Rol `admisiones` y `asistente` |
| Configuración | Escuela, Pagos y recargos, Importación, Seguridad y diagnóstico | `SETTINGS.CONFIGURE`, `SYSTEM.IMPORT` |
| Sistema | Aprobaciones, Historial de auditoría | `SYSTEM.APPROVE`, `SECURITY.READ` |

Fuera del menú: Perfil (queda en el encabezado), Configuración inicial (asistente de primer uso, lo lanza `OnboardingGuard`), Notificaciones (oculta, decisión 3; la ruta se conserva sin menú).

## 3. Cada pantalla: qué reúne, qué se conserva y qué se retira

Las siglas D-xx son las funciones repetidas de la sección 4 del inventario; P-xx son preguntas de `PREGUNTAS-PARA-EL-CLIENTE.md`.

### 3.1 Inicio
- **Reúne:** tablero de administración, tablero de admisiones (variante por rol) y Centro de Comandos (decisión 4, bloque del tablero del contador).
- **Se conserva:** semáforo del ciclo, pulso del mes, desglose por nivel, alertas reales.
- **Se retira o corrige:** bandeja de excepciones copiada del tablero (queda una tarjeta con el contador y un enlace a Caja y banco, D-09); "Sistema activo" fijo; ceros fijos del Centro de Comandos (D-22); el manejador viejo `GET /api/dashboard/comandos/:campusId` de `conciliacion.ts`; filtros Ciclo, Nivel y Período del encabezado donde no tienen efecto (D-26).
- **Depende de:** P-03, P-08 y las cifras de la fase 2.

### 3.2 Personas
- **Reúne:** Estudiantes, Familias y Usuarios.
- **Se conserva:** lista, detalle, importación de alumnos, tutores y responsable de pago.
- **Se unifica:** una sola lista con filtros, resumen y exportación (D-16); un solo lugar para editar al responsable de pago (D-17, propuesta: en el alumno; Familias solo lo muestra); un solo selector de alumno (D-30); un solo catálogo de permisos para altas de personal (D-18).
- **Se retira:** unas 1,050 líneas muertas de Familias; "Vincular estudiantes" simulado; botones de exportación repetidos; columnas que salen vacías (saldo, responsable, P-14); "Enviar email" y "Exportar lista" de Usuarios (sin acción).
- **Depende de:** P-14, P-15, P-16.

### 3.3 Cobranza
- **Reúne:** Cargos, Cuentas por Cobrar y Planes de Pago.
- **Se unifica:** un solo formulario de emisión con tres orígenes (concepto, catálogo, extraordinario; D-01, D-02, D-03); la parte "Desde catálogo" de Asignación de Precios se absorbe aquí; una sola definición de moroso (D-14).
- **Se retira o corrige:** pestaña Reportes simulada de Cuentas por Cobrar (los reportes viven en Reportes); "Iniciar cobranza" (filtro "Vencido" contra "VENCIDO"); "Marcar pagada" de Planes de Pago, que duplica el cobro de efectivo de Caja (D-10); botones de escritura visibles para roles que reciben 403.
- **Depende de:** P-08, P-11, P-12 y la decisión 2 ya tomada.

### 3.4 Caja y banco
- **Reúne:** Caja y Conciliación, Excepciones bancarias y Pagos (decisión 1: pestaña de solo lectura).
- **Se unifica:** un solo botón y un solo endpoint de conciliación automática (D-08); un solo recibo, generado donde se cobra (D-11); una sola presentación de la conciliación (D-12); la bandeja de excepciones solo aquí (D-09).
- **Se retira o corrige:** KPIs, gráficas, pestaña Conciliación de cifras fijas y recibo "timbrado" con RFC y folio inventados de Pagos; "Generar reporte" sin acción; tarjetas "Transferencias" y "Total del día" que muestran acumulados del campus; los roles `caja` y `auxiliar_caja` inexistentes en `conciliacion.ts`.
- **Depende de:** P-06, P-12.

### 3.5 Fiscal
- **Reúne:** Fiscal y Contable y Calendario Fiscal (decisión 2).
- **Se retira:** 4 pestañas de relleno, `ReportesSAT` muerto, regenerar y cancelar CFDI sin botón y con 503 fijo; una sola tarjeta de estado del PAC (D-23).
- **Pendiente:** la edición y eliminación de eventos del calendario no existen hoy.

### 3.6 Catálogo y precios
- **Reúne:** Catálogo de Productos, Conceptos (hoy dentro de Configuración de Pagos), Asignación de Precios y Becas.
- **Se retira:** datos de ejemplo de Becas (~110 líneas); Documentos, Ahorro, Auditar y reportes PDF/Word simulados (P-13).
- **Pendiente técnico:** productos y conceptos son dos tablas que se unen por nombre (D-04). Fusionarlas es un cambio de modelo con migración y requiere autorización de Karla; la primera etapa solo las agrupa.

### 3.7 Reportes
- **Reúne:** Reportes Financieros, Consejo, Antigüedad de Saldos, Riesgo y, para admisiones, Reportes de Admisiones.
- **Forma:** un índice de reportes reales por permiso, con "Resumen financiero" (Consejo y Financieros) y "Cartera" (Antigüedad, Riesgo y top deudores).
- **Se retira:** la pantalla Reportes actual (todo salvo el sondeo de conceptos está deshabilitado); "Cobranza por nivel" con datos inventados; `nuevos_ingresos`, `cfdi_emitidos` y `mora_anterior` constantes del Consejo.
- **Depende de:** P-01, P-02, P-03, P-07, P-08, P-17 (cifras antes que fusión).

### 3.8 Admisiones
- **Reúne:** Dashboard y Reportes de Admisiones, que usan el mismo endpoint (D-15).
- **Se corrige:** el ciclo "2025-2026" fijo; el botón "Contactar" sin acción; "activos" que cuenta todos los estatus; "1° Secundaria" contado como primaria.

### 3.9 Configuración
- **Reúne:** Configuración (Institución y Diagnóstico), Configuración de Pagos (sin Conceptos, que pasan a Catálogo), Configuración Inicial (se conserva como asistente de primer uso) e Importación.
- **Se unifica:** datos de la escuela en un solo formulario y un solo endpoint (D-06); una sola importación con las 2 plantillas reales (decisión 5, D-05).
- **Se retira:** 4 pestañas de relleno (Pagos y Fiscal duplicaban pantallas reales, D-07); 3 de las 4 pantallas de importación; 7 de las 9 plantillas anunciadas.
- **Depende de:** P-10, P-11.

### 3.10 Sistema
- **Reúne:** Aprobaciones e Historial de auditoría.
- **Se retira de producción (decisión 7):** `demo-setup`, `demo-aprobaciones`, `/migracion` y `/migration-refeerence`.
- **Se corrige:** `GET /api/audit-log` registrado dos veces (D-21); filtro "Usuario" de Historial.
- **Pendiente:** Aprobaciones no recibe solicitudes desde ninguna pantalla (`POST /api/approvals/request` sin consumidor); ver P-20.

## 4. Etapas

| Etapa | Qué se hace | Riesgo | Requiere |
|---|---|---|---|
| 0 | Retirar archivos sin uso (hecha el 28-dic: 6 archivos) | Nulo | Hecha |
| 1 | Contenedores con pestañas, redirecciones, menú nuevo y registro único de rutas. Sin tocar el interior de las pantallas ni el servidor | Bajo | Pruebas e2e de rutas; confirmar encabezados duplicados |
| 2 | Retirar maquetas y código muerto dentro de cada pantalla unida; corregir lo que engaña (filtros inertes, ceros fijos, botones sin permiso) | Medio | Pruebas por pantalla; respuestas de la sección B de las preguntas |
| 3 | Unificar formularios y endpoints repetidos (D-01 a D-08, D-16, D-17) | Medio a alto | Pruebas del servidor; autorización para migraciones si hay cambio de esquema |
| 4 | Alinear permisos de menú, cliente y servidor | Medio | Matriz de roles (P-12) |

Orden de pantallas en la etapa 1: Caja y banco, Cobranza, Catálogo y precios, Reportes, Inicio, Personas, Fiscal, Configuración, Sistema. Las dos primeras concentran el dinero y son las que más valor dan; Reportes e Inicio esperan a que se cierren las cifras (P-01 a P-03).

## 5. Riesgos conocidos
- Las pruebas e2e (`e2e/`) navegan por URL; las redirecciones las protegen, pero pueden cambiar selectores si dos encabezados quedan juntos. No se debilita ninguna prueba: si una falla, se ajusta el código o se documenta por qué cambia el contrato.
- Pantallas con pestañas propias (Cuentas por Cobrar, Fiscal) quedarían con pestañas dentro de pestañas; se resuelve en la etapa 2.
- Las dos listas de rutas (superadmin y personal) hoy difieren; unificarlas cambia lo que ve el superadmin y conviene cotejarlo con las capturas de su sesión, que siguen pendientes.
- Cambiar nombres visibles del menú afecta al asistente flotante y a la capacitación (`TrainingModal`); hay que revisarlos.
- Antes de retirar una función "parcial" en producción, confirmar que nadie la use.

## 6. Dónde queda cada vista actual

| Vista actual | Destino |
|---|---|
| Dashboard (administración) | Inicio |
| Dashboard de Admisiones, Reportes de Admisiones | Admisiones |
| Centro de Comandos | Inicio (bloque del contador) |
| Estudiantes, Familias, Usuarios | Personas |
| Perfil | Encabezado (sin cambio de pantalla) |
| Cargos, Cuentas por Cobrar, Planes de Pago | Cobranza |
| Caja y Conciliación, Excepciones bancarias, Pagos | Caja y banco |
| Fiscal y Contable, Calendario Financiero | Fiscal |
| Catálogo de Productos, Asignación de Precios, Becas | Catálogo y precios |
| Reportes Financieros, Consejo, Antigüedad de Saldos, Riesgo | Reportes |
| Reportes (maqueta) | Se retira; lo reemplaza el índice de Reportes |
| Configuración, Configuración de Pagos, Importación de Datos | Configuración |
| Configuración Inicial | Asistente de primer uso (sin menú) |
| Aprobaciones, Historial | Sistema |
| Notificaciones | Oculta, sin menú |
| Demo Aprobaciones, Demo Setup | Se retiran de producción |
| Login, Login de tutores, Canje SSO, Enlace mágico, Portal de Padres, No encontrado | Sin cambio (portal de padres fuera de alcance) |
