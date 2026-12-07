# Decisiones sobre las cifras financieras de EduPay

**Fecha de la decisión:** 07-dic-2026
**Decidió:** Karla Moya (equipo de desarrollo), a partir de una propuesta de Claude.
**Estado:** acordado internamente. **Pendiente de revisar con el cliente** (la escuela). Este documento existe para que el cliente pueda pedir ajustes sin tener que reconstruir qué se decidió y por qué.

## Para qué sirve este documento
Hoy EduPay muestra las palabras "cobrado", "mora" y "tasa de cobro" en varias pantallas, y cada pantalla las calcula distinto. El mismo mes puede dar cifras diferentes según dónde se mire. Se decidió que **cada palabra signifique una sola cosa en todo el sistema**. Abajo están las definiciones elegidas, qué cambia para quien usa el sistema y qué se puede ajustar.

## Qué ya estaba decidido antes (30-nov-2026, "paquete P8")
Estas definiciones ya están en el código (`server/lib/portfolio.ts`) y no se vuelven a discutir aquí, salvo que el cliente lo pida:

| Término | Definición |
|---|---|
| **Cargo abierto** | Un cargo cuyo estado no es pagado, cancelado, reestructurado ni condonado. |
| **Saldo de un cargo** | Monto base, menos la beca, más el recargo, menos lo ya aplicado. Nunca es negativo. |
| **Cartera pendiente** | Suma del saldo de todos los cargos abiertos. |
| **Cartera vencida** | La parte de la cartera pendiente cuyo vencimiento es anterior a hoy (fecha de México). Un cargo con pago parcial cuenta solo por lo que falta. |
| **Alumno con adeudo** | Alumno con saldo pendiente mayor a cero, haya vencido o no. |

## Lo que se decidió el 07-dic-2026

### 1. Cobrado
**Cobrado es la suma de los pagos con estado "exitoso" dentro del periodo que se consulta, contados por la fecha en que se pagó (fecha de México).**

- Un pago parcial cuenta por lo que se pagó, aunque el cargo siga abierto.
- Un cargo marcado "pagado" no suma por sí solo: suma el dinero que realmente entró.
- Un pago fallido o pendiente no suma.

*Por qué:* es lo que más se parece a "dinero que entró a caja" y es lo que ya usan Reportes financieros, el reporte del consejo y el centro de comandos.

*Alternativa descartada:* contar los cargos en estado "pagado" (lo que hoy hace el dashboard del administrador). Ignora pagos parciales, becas y recargos, y puede no coincidir con lo que entró a caja.

### 2. Mora y tasa de cobro
Se separan tres cifras que antes se mezclaban:

| Cifra | Cómo se calcula | Se muestra como |
|---|---|---|
| **Mora (pesos)** | Cartera vencida (definición P8) | Monto en pesos |
| **Índice de morosidad (%)** | Cartera vencida entre lo facturado del ciclo | Porcentaje |
| **Tasa de cobro (%)** | Cobrado entre lo facturado del mismo periodo | Porcentaje |

Se retiran dos fórmulas que llevaban el nombre "mora" pero no medían mora:
- "100 menos la tasa de cobro" (reporte del consejo).
- "Pendiente entre (cobrado más pendiente)" (centro de comandos).

*Por qué:* "100 menos la tasa de cobro" cuenta como mora el dinero que simplemente aún no vence. Una cuota que vence el día 10 aparecía como mora el día 1.

*Alternativa descartada:* mostrar mora solo en pesos y quitar los porcentajes. Es más simple, pero el consejo suele pedir un porcentaje.

## Qué verá el usuario
- Las cifras de cobrado, mora y tasa de cobro serán **las mismas en todas las pantallas** para el mismo periodo.
- **Algunas cifras cambiarán de valor** respecto a lo que se ve hoy. Es esperado: las anteriores usaban fórmulas distintas. Conviene avisar a quien use esos reportes antes de publicar el cambio.
- El porcentaje de "mora" del reporte del consejo y del centro de comandos bajará en general, porque ya no cuenta lo que aún no vence.

## Cosas que el cliente puede ajustar
Estas son las decisiones donde el cliente podría tener otra preferencia. Cambiarlas es un cambio de reglas, no de pantallas.

1. **Qué cuenta como "cobrado".** ¿Solo pagos exitosos o también pagos pendientes de conciliar (por ejemplo una transferencia que aún no se concilia)? Hoy se propone solo exitosos.
2. **Con qué se compara la mora en porcentaje.** Se propone lo facturado del ciclo. Otra opción razonable es lo facturado hasta hoy (solo lo que ya venció o debió cobrarse).
3. **Si se muestra el índice de morosidad en porcentaje o solo en pesos.**
4. **Qué pasa con las becas y los recargos en "facturado".** Hoy el saldo descuenta la beca y suma el recargo; hay que confirmar que "facturado" use el mismo criterio.
5. **Pagos en efectivo.** La regla de excedente (pagar de más) sigue sin cerrarse y afecta cuánto se considera cobrado.

## Qué no está verificado
- [NO VERIFICADO] Cuánto cambiarán las cifras reales con la nueva definición: no se ha contrastado con datos de producción.
- [NO VERIFICADO] Que el estado "exitoso" sea el único que el sistema escribe para un pago cobrado en todos los caminos de captura (efectivo, transferencia, tarjeta). Se revisó el camino principal, no los demás.
- [NO VERIFICADO] Que "facturado del ciclo" tenga el mismo significado en todas las pantallas que lo usan.
- Nada de esto está implementado todavía. Este documento describe la decisión, no el código.

## Estado de la implementación
**Hecha el 07-dic-2026** (sin commit al escribir esto). Las definiciones viven en `server/lib/cifras.ts` y la cartera en `server/lib/portfolio.ts`.

Pantallas ya migradas:
- **Dashboard del administrador** (`admin.ts`): el cobrado del ciclo, del periodo y por nivel sale de pagos exitosos, no de cargos en estado "pagado".
- **Reporte del consejo** (`reportes-consejo.ts`): ingresos de pagos exitosos por fecha de pago; morosidad = cartera vencida entre facturado del ciclo vigente.
- **Centro de comandos** (`misc.ts`): "Facturado este mes" ahora muestra lo facturado (antes mostraba los cobros con esa etiqueta); tasa de cobro y mora con las definiciones nuevas.
- **Dashboard del contador** (`system.ts`): la tasa de cobro usa la misma función (entero, tope 100).
- **Cargos** (`charges.ts`, `cargos.tsx`): las tarjetas Pendientes, Vencidos y Monto pendiente salen de un resumen de cartera del servidor (`GET /api/admin/cargos/resumen`). Antes se sumaba la lista en pantalla sin restar pagos y se contaban cargos en estado "vencido", un estado que probablemente nadie escribe.
- **Cuentas por cobrar** (`storage.ts`): los días vencidos se calculan en SQL con la fecha escolar de México, no con el reloj UTC del servidor.
- **Portal del tutor** (`admin.ts`, `portal-padres-3clics.tsx`): "Vencido" lo decide el servidor con la fecha escolar, no el reloj del navegador.
- **Reportes financieros**: sin cambio; ya contaba solo pagos exitosos y ya trata `fecha_pago` como día escolar.

Cambios visibles que conviene avisar al cliente:
1. **El reporte del consejo ya no tiene la línea de mora mensual** en la gráfica de 12 meses ni la columna "Mora (%)" en la exportación. No existe una foto histórica de la cartera vencida mes por mes, así que no se puede calcular sin inventarla.
2. **La tarjeta de Morosidad del consejo ya no muestra variación contra el mes anterior** (mismo motivo).
3. **Centro de comandos:** "Facturado este mes" cambia de valor porque antes mostraba cobros.
4. **Cargos:** las tarjetas de Pendientes, Vencidos y Monto pendiente cambian de valor.
5. **Los porcentajes se limitan a 100** y las cifras sin facturado salen en 0.

## Inconsistencias que siguen abiertas
1. **"Facturado del periodo" no significa lo mismo en todas partes.** El dashboard del administrador usa los cargos con **vencimiento** en el periodo; el consejo y el centro de comandos usan los cargos **emitidos** (fecha de creación). Hay que elegir una para que la tasa de cobro del mes coincida entre pantallas. Es el punto 4 de "Cosas que el cliente puede ajustar".
2. **Antigüedad de saldos** calcula el saldo restando solo las aplicaciones de pagos exitosos, mientras que la cartera (`portfolio.ts`) resta todas las aplicaciones. No se modificó porque hay que comprobar antes si existen aplicaciones de pagos que no sean exitosos; si existen, las cifras de ambos difieren y la cartera debería ajustarse. Es un cambio al corazón de las cifras y requiere decisión.
3. **Tarjetas de la lista de Cargos:** el borde rojo de cada cargo vencido todavía usa el reloj del navegador. Solo afecta el color.

## Qué no se probó de lo implementado
- [NO VERIFICADO] Las consultas SQL nuevas no se ejecutaron contra ninguna base (no hay PostgreSQL disponible en este entorno). Solo se comprobó que el código compila, que pasan pruebas sobre el texto del código y sobre las funciones de cálculo, y que el cliente se compila.
- [NO VERIFICADO] Que las cifras de las pantallas cuadren entre sí con datos reales. La prueba con base de datos `server/tests/portfolio-consistency.test.ts` existe pero no se pudo correr.
- [NO VERIFICADO] Cómo se ve cada pantalla en el navegador.

## Un error propio que se corrigió
`payments.fecha_pago` ya guarda el día escolar. La primera versión le aplicó la conversión de zona horaria y habría mostrado el día anterior. Se corrigió con `FECHA_PAGO_SQL` (`fecha_pago::date`) y hay una prueba que impide volver a usar la conversión sobre esa columna.

## Historial
| Fecha | Cambio |
|---|---|
| 30-nov-2026 | Paquete P8: definiciones de cartera pendiente, vencida y alumno con adeudo. |
| 07-dic-2026 | Se definen cobrado, mora e índice de morosidad, y tasa de cobro. Pendiente de revisar con el cliente. |
| 07-dic-2026 | Implementado: dashboard del administrador, consejo, comandos, dashboard del contador, cargos, cuentas por cobrar y portal del tutor. |
