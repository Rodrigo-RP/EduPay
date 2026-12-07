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
Pendiente. Está en la Fase 4 del plan de unificación. Antes de empezar, el equipo debe hacer commit de los cambios sin guardar en `server/routes/reportes-contable.ts` y `server/routes/reportes-antiguedad-saldos.ts`, que la fase modificará.

Pantallas que cambiarán (identificadas por revisión de código, sin probar):
- Dashboard del administrador (`server/routes/admin.ts`): hoy cobrado = cargos "pagado".
- Reporte del consejo (`server/routes/reportes-consejo.ts`): hoy mora = 100 menos tasa de cobro.
- Centro de comandos (`server/routes/misc.ts`): hoy mora = pendiente entre cobrado más pendiente.
- Reportes financieros, antigüedad de saldos, dashboard del contador, cargos, cuentas por cobrar y portal del tutor: por revisar y alinear.

## Historial
| Fecha | Cambio |
|---|---|
| 30-nov-2026 | Paquete P8: definiciones de cartera pendiente, vencida y alumno con adeudo. |
| 07-dic-2026 | Se definen cobrado, mora e índice de morosidad, y tasa de cobro. Pendiente de revisar con el cliente. |
