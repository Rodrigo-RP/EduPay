# Puente Firebase a EduPay: datos personales del tutor

Decisión de Karla (8-dic-2026): para los padres de familia y tutores, el Dashboard es la **única fuente** de los datos personales. EduPay los muestra bloqueados y solo se cambian en el Dashboard. Los datos complementarios del tutor que paga se capturan en EduPay y **no se mandan al Dashboard**.

## Qué manda el Dashboard

Elemento de `tutores` del payload de `puenteEduPayLectura` (proyecto del Dashboard). Los campos nuevos son opcionales: un Dashboard que todavía no los envía sigue siendo válido.

| Campo en el payload | Columna en EduPay | Notas |
|---|---|---|
| `nombre`, `primerApellido`, `segundoApellido` | `nombres`, `apellido_paterno`, `apellido_materno`, `nombre_completo` | Ya se enviaban. |
| `email` | `email` y `correo_institucional_familiar` | Ya se enviaba. |
| `telefono` | `celular` | Ya se enviaba. |
| `telefonoCasa` | `telefono_casa_oficina` | Ya se enviaba. |
| `curp` (nuevo) | `curp` | 18 caracteres, formato oficial (`CURP_RE`). Inválida: se ignora y se cuenta `curpTutorInvalidaEnPuente`. |
| `tipoTutor` (nuevo) | `tipo_guardian` | `padre`, `madre` u `otro` (`tutor` equivale a `otro`). Otro valor: se ignora y se cuenta `tipoTutorInvalidoEnPuente`. |

Los nombres de campo del lado Firestore los decide quien modifica la función; solo importa que el payload use estos nombres. [NO VERIFICADO] Cómo se llaman en la colección `usuarios` del Dashboard y si ahí existe el dato de tipo de tutor.

## Qué se edita en EduPay (no viene del Dashboard)

RFC, calle, número exterior e interior, colonia, código postal, municipio, estado, contacto de emergencia (nombre, teléfono y relación). La sincronización nunca los lee, los pisa ni los borra.

## Política de aplicación: el Dashboard manda

- Tutor nuevo: nace con los datos del Dashboard (CURP y tipo incluidos si son válidos; sin tipo se crea como `tutor`).
- Tutor ya enlazado por uid: cada valor **no vacío y distinto** del Dashboard reemplaza al de EduPay. Un dato vacío en el Dashboard **no borra** el de EduPay.
- Teléfonos: `+52 4421234567` y `4421234567` se consideran el mismo (se comparan los últimos diez dígitos).
- Si la CURP o el correo del Dashboard ya los tiene otro tutor de EduPay, ese dato no se aplica y se cuenta (`curpTutorEnUsoPorOtro`, `correoTutorEnUsoPorOtro`); alguien decide.
- El reporte del simulacro trae `guardiansToUpdate` (tutores con cambios). Sin `--apply` solo simula.
- Sigue sin borrar nada y sin tocar dinero, vínculos alumno-tutor ni responsables de pago.

## Bloqueo en EduPay

Un tutor está "del Dashboard" si tiene una identidad de Firebase enlazada (`external_identities`, proveedor `firebase`).

- **Formulario de Familias:** los inputs de nombre, apellidos, CURP, correo, celular, teléfono de casa y el tipo de tutor aparecen deshabilitados. Los demás siguen editables. La lista `GET /api/families/:campusId` entrega `dashboard_vinculado` por tutor.
- **Servidor:** `PATCH /api/admin/families/:id` descarta esos campos para tutores del Dashboard (no responde error: simplemente no se cambian) y **no exige el celular** del tutor principal si es del Dashboard, para poder guardar sus datos complementarios. Lista única en `shared/dashboard-managed-fields.ts`.
- **Perfil propio del tutor** (`PUT /api/guardian/profile`): para un tutor del Dashboard rechaza cambiar nombre, correo y teléfono (409).
- **Tutores sin ficha en el Dashboard:** quedan con todos los campos editables.
- Alumnos: sin cambio (sigue "solo llenar vacíos"; la alta y edición ya están cerradas).

## Verificación

- Pruebas aisladas: `server/safety-tests/tutores-dashboard.test.ts` (TD-01 a TD-15).
- [NO VERIFICADO] Con PostgreSQL real: las consultas SQL nuevas (carga del estado local y `UPDATE guardians`) no se ejecutaron contra ninguna base.
- [NO VERIFICADO] Contra la función real del Dashboard: no está en este repositorio; falta un simulacro en producción una vez que envíe `curp` y `tipoTutor`.
- No se probó en navegador.
