# Línea base y nueva medición del QA (fases 0 y 1 de la ruta a producción)

Fecha: 17-dic-2026. Código medido: commit `8ba1a44` de la rama `puente-firebase`, más tres cambios sin commit en `qa/` descritos abajo. Todo corrió en la PC de desarrollo contra la base desechable `edupay_ci` (PostgreSQL 18 en Docker, datos ficticios, claves efímeras). No se tocó producción, Stripe ni ningún servicio externo.

Este documento no corrige defectos. Mide, clasifica y deja las decisiones para Karla.

## 1. Resultado en una página

| Prueba | Resultado |
|---|---|
| Tipos (`npm run check`) | sin errores |
| Rutas del cliente contra el registro (`check:routes`) y política de migraciones | OK |
| Suite de seguridad (`vitest.safety`) | 62 archivos, 1492 pruebas, 0 fallas (con variables efímeras; sin ellas, 3 archivos no cargan por entorno) |
| Suite unitaria completa (`vitest.config`, contra servidor y base desechable) | 175 archivos, 1583 pasan, 1 omitida, 0 fallas. Incluye la matriz de permisos por módulo (`module-guards`) |
| Suites `qa/` (Playwright) | ver sección 2 |

Conclusión de dinero: tras reparar el fixture obsoleto, **34 de 36 pruebas de los flujos de dinero pasan, y las 2 restantes no son defectos de cobro** (una es un código HTTP distinto, otra depende de la fecha). La cartera pendiente coincide con la base en antigüedad de saldos, reporte de consejo y dashboard (11 577 000 centavos en las tres).

Defectos reales que siguen abiertos con evidencia de hoy: **Q-05, Q-31, Q-32** (sección 3), más los grupos de decisión pendiente Q-11, Q-15 y las ligas mágicas Q-13, Q-46 y Q-47.

## 2. Comparación con noviembre, por suite

| Suite | Noviembre (código del 26 y 27-nov) | Hoy | Notas |
|---|---|---|---|
| `fase1-acceso` | 83 pruebas: 47 pasan, 36 fallan | 56 pruebas: 51 pasan, 5 fallan | El total difiere del informe de noviembre; no verifiqué por qué (pudo cambiar la composición de la suite). Las 5 fallas: Q-01 y Q-05 |
| `fase3-datos` | 52: 35 / 17 | 52: 44 / 8 | 5 de las 8 son el alta de alumnos retirada (410) |
| `fase4-dinero` | 33: 17 / 16 | 36: 34 / 2 | Con el fixture sin reparar, 27 fallaban solo por el 410 |
| `fase5-portal` | 23: 15 / 8 | 23: 20 / 3 | Las 3 son ligas mágicas |
| `fase6-reportes` | 44: 33 / 11 | 44: 43 / 1 | La falla es una ruta retirada |
| `verif-hallazgos` | no estaba en los informes | 27: 16 / 11 | 7 son expectativas viejas de permisos, ver sección 4 |
| `fase2-roles` | no afirma | 7 recorridos completos | Deja la matriz de pantallas por rol |

## 3. Defectos reales confirmados hoy

- **Q-05, mantenimiento de la base de datos:** `POST /api/admin/cleanup-database`, `/optimize-database` y `/database-maintenance` responden 500 al administrador general. Causa vista en el registro del servidor: `relation "sessions" does not exist` en `server/optimize-database.ts:156`. El informe de noviembre también señalaba una columna `tablename` inexistente en `optimize-database`; hoy no la volví a aislar. Decisión previa (del plan): reparar o retirar el mantenimiento manual.
- **Q-32, `update-school-status`:** responde éxito sin cambiar la fila del tenant (la respuesta devuelve el registro idéntico).
- **Q-31, validación de integridad antes de activar:** en el campus 2 marca el error bloqueante "7 becas asignadas a alumnos que no pertenecen a este campus", que cuenta becas de otro campus de la misma escuela.
- **Q-11, permisos de Configuración de Pagos y Becas:** el administrador general recibe 403 en las tres lecturas de `payment-config` y en `/api/scholarships`; el contador general también en becas. Además puede asignar becas pero no verlas. Es una decisión pendiente (plan, decisión previa de P11).
- **Q-15, enlaces del menú que abren pantallas con errores (P11):** la matriz de roles de hoy lista 15 combinaciones rol-pantalla donde el enlace existe y la pantalla recibe 403 en sus propias llamadas (por ejemplo `/cargos` y `/reportes` para contador, auxiliar y asistente por `GET /api/concepts`; `/becas` para administración general y contador; `/comandos-contador` para contador y auxiliar; el inicio y `/pagos` de admisiones por `GET /api/payments`).
- **Q-13, Q-46 y Q-47, ligas mágicas:** el token de la liga no lleva `campus_id`; asistente y admisiones pueden emitir ligas de pago (200); un GET de previsualización gasta usos de la liga. En esta medición `SSO_ONLY` está apagado (es su valor por defecto), así que las ligas funcionan. **Si en producción `SSO_ONLY=true`, estas tres quedan cerradas por la propia bandera; ese valor no lo verifiqué [NO VERIFICADO].**
- **Q-01, cierre de sesión:** `POST /api/auth/logout` sigue respondiendo 404: la ruta no existe y el token no se revoca. Decisión vigente de Karla: todavía no.

Defectos del plan de noviembre que hoy **ya pasan** en las pruebas: los de saldo único y beca en todos los canales, idempotencia de cobros, cierre de caja, recargos, convenios, condonaciones, aprobaciones, validaciones de monto, aislamiento por campus y escuela, y las cifras de reportes (salvo la ruta retirada de la sección 4). Q-62 (`/cuentas` pública con cifras inventadas) también: su prueba pasa.

## 4. Fallas que son pruebas o fixtures obsoletos, no defectos

No cambié ninguna de estas aserciones. Necesitan una decisión de Karla para actualizarlas con un motivo escrito (regla del plan: nunca se debilita una prueba).

1. **Alta y edición manual de alumnos retiradas (410).** El commit `c323b21` hizo de EduPay un lector de alumnos; el servidor responde 410 en `POST` y `PUT /api/admin/students`. Afecta 6 pruebas: B-03, B-04 (dos), B-05 y B-55 en `fase3-datos`, y "editar apellido" en `verif-hallazgos`. Propuesta: reemplazarlas por una prueba que afirme el 410 y el mensaje.
2. **Dashboard del contador retirado.** `GET /api/dashboard/contador` se eliminó en `ed7eade` (un solo dashboard por rol). Da 404 en 3 pruebas: las dos de `verif-hallazgos` (asistente y admisiones) y la prueba de cartera de `fase6`, que la usa como cuarta fuente y por eso cuenta dos valores distintos aunque las otras tres coinciden con la base.
3. **Permisos de asistente y admisiones sobre cargos, prospectos y dashboard.** 5 pruebas de `verif-hallazgos` esperan 403 para `/api/admin/charges` (asistente y admisiones), `/api/crm/prospects` (ambos) y `/api/admin/dashboard` (asistente); la matriz vigente del CI (`server/tests/module-guards.test.ts`, MG-02) permite explícitamente esas lecturas a asistente y admisiones según las decisiones del plan de P6. Es una expectativa de antes de esa decisión.
4. **Cargo cancelado: 422 en vez de 409.** Sí se rechaza el pago; solo cambió el código HTTP.

Dos observaciones que no son fallas del producto pero conviene decidir:

- **`generar-mensual` responde 422** con `INVALID_CONFIGURATION` ("La fecha de vencimiento configurada es anterior a la fecha de emisión") cuando se genera el mes después de su día de vencimiento (la prueba corrió un 17 de diciembre). La prueba depende de la fecha. Falta decidir si la escuela debe poder emitir tarde sin cambiar la configuración.
- **Fixture reparado.** Las suites `fase3`, `fase4` y `fase5` daban de alta alumnos por la API retirada, por lo que 27 de 36 pruebas de dinero no probaban nada. Cambié solo el helper de alta en cada una para insertar el alumno directo en la base desechable (con el campus y escuela del rol). Archivos con cambios sin commit: `qa/fase3-datos.spec.ts`, `qa/fase4-dinero.spec.ts`, `qa/fase5-portal.spec.ts`.

## 5. Lo que esta medición no cubre

- Stripe (tarjeta, SPEI, webhook, devoluciones), Facturapi y CFDI, correo y conciliación bancaria con archivos reales. Las pruebas actuales los omiten o los simulan.
- La validación de entradas en pantalla (campos del cliente). Las suites prueban casi todo por API; el recorrido de formularios es la fase 2 de la ruta.
- Producción: no se consultó. No verifiqué `SSO_ONLY`, `TOKEN_ROTADO` en texto plano en Cloud Run ni el estado de las revisiones.
- Contenido visual de PDF y Excel: solo se valida que existan y su estructura.
- Los 3 archivos de seguridad que no cargan en la PC sin variables de entorno: con variables efímeras pasan todos, pero la referencia oficial sigue siendo el CI (CI #162 en verde sobre `8ba1a44`).

## 6. Cómo repetirlo

1. Iniciar Docker Desktop (el contenedor `edupay-pg18` ya existe).
2. `bash qa/levantar-entorno.sh` (recrea la base desde cero; deja el servidor en el puerto 5000).
3. En otra terminal: `source qa/.env.qa.sh`, `unset CI`, `npx playwright test -c qa/playwright.qa.config.ts qa/<suite>.spec.ts`, una suite a la vez.
4. La suite unitaria y la de seguridad contra esa misma base ensucian los datos: después de correrlas hay que recrear el entorno antes de volver a correr las suites `qa/`.
