# Fase 6: cargos y captura de pagos

Fecha: 9-dic-2026. Rama `puente-firebase`. Esta fase unifica la generación de cargos, su lectura y la captura de
pagos en efectivo. Los inventarios y reportes de QA anteriores (noviembre 2026) son fotos de su fecha: no se
reescriben; cada uno lleva una nota que remite a este documento.

## Resumen de decisiones

1. Una sola pantalla de cargos: Emisión de cargos se fusionó en Cargos. `/emision-cargos` redirige a `/cargos`.
2. Una sola función de cobro manual: `registrarCobroEfectivo` (`server/lib/cash-payment.ts`).
3. Caja es la única pantalla que cobra en efectivo. Pagos es solo lectura.
4. Un solo endpoint de lectura de cargos: `GET /api/admin/charges`.
5. Ningún monto se inventa: una emisión con un concepto sin monto positivo se rechaza completa.

## Cargos: pantallas y endpoints

| Antes | Ahora |
|---|---|
| Pantallas Cargos y Emisión de cargos (`emision-cargos.tsx`, con su ruta registrada dos veces en `App.tsx`) | Solo Cargos, con pestañas Lista, Generar, Cargos extraordinarios y Recargos y mora. `/emision-cargos` redirige a `/cargos` |
| Colegiaturas del mes, catálogo y recargos en Emisión, con selector de periodo fijo en enero a marzo de 2025 y dos botones sin efecto | Componentes propios en `client/src/components/cargos-paneles.tsx`; el periodo parte del mes escolar actual; se quitaron los botones sin efecto |
| Cargo extraordinario solo a un nivel o a todos | Admite además un alumno puntual, con selector con buscador |
| `POST /api/admin/charges/bulk` | Retirado (sin consumidores en cliente ni e2e) |
| `GET /api/charges`, `GET /api/admin/cargos` y `GET /api/admin/charges` | Solo `GET /api/admin/charges` |
| `test_login.html` con credencial de demostración fija | Borrado |

Se conserva `POST /api/admin/cargos/generar-mensual` como vía de las colegiaturas del mes (idempotente por periodo,
concepto según el nivel de cada alumno) y `POST /api/charges/generate` para concepto, catálogo y extraordinarios.
No se fusionaron porque `generar-mensual` asigna el concepto de cada nivel con idempotencia por periodo (Q-37 y Q-38). [NO VERIFICADO] si `generate` cubre ambas cosas.

### Generación sin montos inventados

- `generar-mensual` rechaza con 422, antes de crear nada, si algún concepto de colegiatura no tiene monto positivo
  (`conceptos_sin_monto`). Se quitó el respaldo `|| 450000` ahí y en `estadisticas`.
- `generar-mensual` y `extraordinario` guardan el ciclo escolar completo (`cicloEscolarActual()`), no solo el año.

### Lectura única: `GET /api/admin/charges`

- Filtra por campus y escuela de la sesión (`s.campus_id` y `s.tenant_id`); 400 si el token no trae ambos.
- Devuelve `concepto_nombre` y `concepto_tipo`.
- `?limit=` de 1 a 5000 (por omisión 2000). El encabezado `X-Total-Count` trae el total real.
- Corrige el corte silencioso en 500 filas: con 555 alumnos activos, la primera emisión mensual lo rebasaba. La
  pantalla Cargos usa el total real y avisa si hay más cargos que filas.
- `storage.getChargesByCampus` quedó sin uso en rutas; se puede retirar en la limpieza de la fase 7.

## Captura de pagos

Los tres cobros manuales escriben por `registrarCobroEfectivo`, que bloquea el cargo filtrando por escuela y campus
de la sesión, calcula el saldo real (`chargeBalance`), inserta el pago y su aplicación, y actualiza el estado.
Debe llamarse dentro de una transacción abierta, con el candado y el corte de caja ya revisados por la ruta.

| Ruta | Modo | Particularidades |
|---|---|---|
| `POST /api/caja/pago-efectivo` | con cambio | Llave de idempotencia opcional; el excedente queda como saldo a favor de la familia; elige el cargo más antiguo si no se indica uno |
| `POST /api/payments/manual` | exacto | Llave obligatoria; un monto mayor al saldo responde 409. Ninguna pantalla la usa; se conserva como API y se revisa en la fase 7 |
| `POST /api/admin/charges/:chargeId/pagar-manual` | saldo completo | Cobra todo el saldo; usado por Planes de pago para sus cuotas |

### Cambios de comportamiento

- `pagar-manual` exige `PAYMENTS.PROCESS` (SA, AG, AC y CG), igual que Caja; antes exigía `CHARGES.UPDATE`. Por eso
  `contador_general` ahora puede usarlo. `auxiliar_contable` y `asistente` siguen sin acceso.
- `pagar-manual` valida el método contra la lista cerrada `efectivo`, `transferencia`, `spei` y `tarjeta`
  (400 en otro caso) y valida el id del cargo.
- Códigos unificados: cargo pagado 409, cancelado o reestructurado 422, saldo cero 409 (en Caja era 422), cargo
  inexistente o ajeno 404.

### Pantallas

- **Pagos:** ya no captura pagos ni genera recibos nuevos (se retiraron el diálogo de registro, la consulta de
  opciones, la mutación y la generación y compartición de recibos). El botón es un enlace "Cobrar en Caja". Se
  conserva la consulta, el detalle y la descarga de recibos de pagos existentes.
- **Caja:** emite el recibo del cobro y ahora tiene vista previa del recibo.
- **Selector de alumno con buscador** (`client/src/components/student-combobox.tsx`) en Cargos (alumno puntual) y
  Caja. Filtra por nombre, grado, grupo o matrícula sin distinguir acentos. Avisa si la carga falla o si la lista
  viene vacía.
- La lista de Caja sale de `GET /api/payments/manual-options`, que solo trae alumnos con un cargo con saldo
  pendiente. Con 0 cargos abiertos Caja no tiene a quién mostrar; no es un defecto. Se verificó en producción el
  9-dic-2026: 555 alumnos activos y 0 cargos abiertos.

## Pruebas

Nuevas en `server/safety-tests/fase6-cargos.test.ts` (F6-01 a F6-10). Convertidas sin debilitar:

| Prueba | Cambio |
|---|---|
| `charges-guard` CHG-01 a CHG-04 y CHG-28 | De `charges/bulk` a `cargos/extraordinario` (mismo permiso `CHARGES.CREATE`); `getCharges` lee `/api/admin/charges` |
| `tenant-http` T2 | La generación mensual de la escuela B ignora el `campus_id` del cuerpo y no crea cargos en la escuela A |
| `charges-create-update-role-guard` | CLG-02 con `auxiliar_contable`; nuevas CLG-13 (`contador_general` sí cobra) y CLG-14 (método inválido responde 400) |
| `charges-by-campus-concept-join` | Comprueba `concepto_nombre` en `/api/admin/charges` |
| e2e 07 | `/api/admin/charges` sin autenticación |
| e2e 23 (PM-01) | Reescrita para el cobro en Caja: reintento idempotente, recibo y persistencia; verifica que Pagos no ofrece captura |
| e2e 27 (EM-02) | Extraordinario desde la pantalla Cargos |
| `barrido-simulados` y `data-read-boundary` | `/api/admin/cargos` pasa a `/api/admin/cargos/resumen` en la lista de lecturas degradadas |

## Sin verificar

- No se ejecutó ninguna prueba contra PostgreSQL: `charges-guard`, `tenant-http`, `charges-by-campus-concept-join`,
  `charges-create-update-role-guard`, `pagar-manual`, `payment-concurrency`, `cash-close-integrity`,
  `charge-balance-channels` y `audit-catch-sites`. Pueden fallar por los cambios de mensaje y de código de estado.
- No se ejecutaron los e2e 07, 23, 24 y 27, ni se revisaron las pantallas en navegador.
- La lista de métodos de `pagar-manual` es una decisión de implementación; confirmar si se necesita otro (cheque,
  depósito).
- Pendiente en la fase 7: decidir si se retira `POST /api/payments/manual`, y revisar el resto de endpoints sin
  pantalla (`payment-rules`, `migration/*`). Otros selectores de alumno con la misma limitación (`planes-pago`,
  `becas`, `asignacion-precios`) no se cambiaron.
