# Puente Firebase a EduPay: datos personales del tutor

Decisión de Karla (8-dic-2026): para los padres de familia y tutores, el Dashboard es la **única fuente** de los datos personales. EduPay los muestra bloqueados y solo se cambian en el Dashboard. Los datos complementarios del tutor que paga se capturan en EduPay y **no se mandan al Dashboard**.

## Qué manda el Dashboard

Elemento de `tutores` del payload de `puenteEduPayLectura` (proyecto del Dashboard). Los campos nuevos son opcionales: un Dashboard que todavía no los envía sigue siendo válido.

| Campo en el payload | Columna en EduPay | Notas |
|---|---|---|
| `nombre`, `primerApellido`, `segundoApellido` | `nombres`, `apellido_paterno`, `apellido_materno`, `nombre_completo` | Ya se enviaban. |
| `email` | `email` y `correo_institucional_familiar` | Ya se enviaba. |
| `telefono` | `celular` | Ya se enviaba. Solo llena si EduPay no tiene celular (ver política). |
| `telefonoCasa` | `telefono_casa_oficina` | Ya se enviaba. Solo llena si está vacío en EduPay. |
| `curp` (nuevo) | `curp` | 18 caracteres, formato oficial (`CURP_RE`). Inválida: se ignora y se cuenta `curpTutorInvalidaEnPuente`. |
| `tipoTutor` (nuevo) | `tipo_guardian` | `padre`, `madre` u `otro` (`tutor` equivale a `otro`). Otro valor: se ignora y se cuenta `tipoTutorInvalidoEnPuente`. |

Los nombres de campo del lado Firestore los decide quien modifica la función; solo importa que el payload use estos nombres. [NO VERIFICADO] Cómo se llaman en la colección `usuarios` del Dashboard y si ahí existe el dato de tipo de tutor.

## Qué se edita en EduPay (no viene del Dashboard)

RFC, calle, número exterior e interior, colonia, código postal, municipio, estado, contacto de emergencia (nombre, teléfono y relación). La sincronización nunca los lee, los pisa ni los borra.

## Política de aplicación: el Dashboard manda

- Tutor nuevo: nace con los datos del Dashboard (CURP y tipo incluidos si son válidos; sin tipo se crea como `tutor`).
- Tutor ya enlazado por uid: cada valor **no vacío y distinto** del Dashboard reemplaza al de EduPay. Un dato vacío en el Dashboard **no borra** el de EduPay.
- Teléfonos (decisión de Karla): el Dashboard **solo llena un teléfono vacío**. Si EduPay ya tiene uno distinto, se conserva y se cuenta `telefonoTutorDistinto` para que la escuela decida cuál mantener. `+52 4421234567` y `4421234567` son el mismo (se comparan los últimos diez dígitos). Cuando el celular difiere, el del Dashboard se guarda en `guardians.celular_dashboard` (migración 0014) y el formulario de Familias pregunta cuál mantener (`POST /api/admin/families/guardians/:id/celular-dashboard`, acciones `usar_dashboard` o `mantener_edupay`). Limitación: si se elige mantener el de EduPay y el Dashboard sigue trayendo el otro número, la siguiente sincronización vuelve a preguntar. El teléfono de casa solo se cuenta, sin selector.
- Si la CURP o el correo del Dashboard ya los tiene otro tutor de EduPay, ese dato no se aplica y se cuenta (`curpTutorEnUsoPorOtro`, `correoTutorEnUsoPorOtro`); alguien decide.
- El reporte del simulacro trae `guardiansToUpdate` (tutores con cambios). Sin `--apply` solo simula.
- Sigue sin borrar nada y sin tocar dinero, vínculos alumno-tutor ni responsables de pago.

## Bloqueo en EduPay

Un tutor está "del Dashboard" si tiene una identidad de Firebase enlazada (`external_identities`, proveedor `firebase`).

- **Formulario de Familias:** los inputs de nombre, apellidos, CURP, correo y el tipo de tutor aparecen deshabilitados. Los teléfonos siguen editables. Los demás siguen editables. La lista `GET /api/families/:campusId` entrega `dashboard_vinculado` por tutor.
- **Servidor:** `PATCH /api/admin/families/:id` descarta esos campos para tutores del Dashboard (no responde error: simplemente no se cambian) y sigue exigiendo el celular del tutor principal; si el Dashboard no trae número, EduPay lo registra. Lista única en `shared/dashboard-managed-fields.ts`.
- **Perfil propio del tutor** (`PUT /api/guardian/profile`): para un tutor del Dashboard rechaza cambiar nombre y correo (409); el teléfono sí puede cambiarlo.
- **Tutores sin ficha en el Dashboard:** quedan con todos los campos editables.
- Alumnos: sin cambio (sigue "solo llenar vacíos"; la alta y edición ya están cerradas).

## Verificación

- Pruebas aisladas: `server/safety-tests/tutores-dashboard.test.ts` (TD-01 a TD-15).
- [NO VERIFICADO] Con PostgreSQL real: las consultas SQL nuevas (carga del estado local y `UPDATE guardians`) no se ejecutaron contra ninguna base.
- [NO VERIFICADO] Contra la función real del Dashboard: no está en este repositorio; falta un simulacro en producción una vez que envíe `curp` y `tipoTutor`.
- No se probó en navegador.
