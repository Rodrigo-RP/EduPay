# Puente Firebase a EduPay: datos personales del alumno

Contrato de campos que `puenteEduPayLectura` (proyecto del Dashboard, `escuelas-235df`) debe agregar a cada elemento de `alumnos` para que EduPay muestre CURP, fecha de nacimiento y correo institucional.

## Campos nuevos (todos opcionales)

| Campo en el payload | Formato | Columna en EduPay | Validación en EduPay |
|---|---|---|---|
| `curp` | texto, 18 caracteres | `students.curp` | Mayúsculas, sin espacios, patrón oficial (`CURP_RE`). Si es inválida se ignora y se cuenta `curpInvalidaEnPuente`. |
| `fechaNacimiento` | `"AAAA-MM-DD"` (se acepta fecha ISO con hora; se recorta) | `students.fecha_nacimiento` | Fecha real, de 1990 a hoy. Si no, se ignora y se cuenta `fechaNacimientoInvalidaEnPuente`. |
| `correoInstitucional` | correo | `students.correo_institucional` | Minúsculas y formato válido. Si no, se ignora y se cuenta `correoInstitucionalInvalidoEnPuente`. |

Un Dashboard que todavía no envía estos campos sigue siendo válido: el esquema los acepta ausentes o nulos.

Ejemplo de un elemento de `alumnos`:

```json
{
  "uid": "abc123", "estado": "activo", "idEscuela": "ESC_X",
  "nivel": "primaria", "grado": "4to.", "grupo": "A", "turno": "Matutino",
  "nombre": "Nombre", "primerApellido": "Apellido", "segundoApellido": "Apellido",
  "curp": "AAAA000101HDFXXX00", "fechaNacimiento": "2015-03-02", "correoInstitucional": "alumno@colegio.example"
}
```

Los nombres de campo del lado Firestore son decisión de quien modifica la función; solo importa que el payload use los tres nombres de la tabla.

## Política de aplicación: solo llenar vacíos

- Alumno nuevo: nace con los datos que traiga.
- Alumno ya enlazado: el campo se llena solo si en EduPay está vacío.
- Si EduPay ya tiene un valor distinto, no se pisa; se cuenta `datoPersonalDistinto` en el reporte para que alguien decida.
- La sincronización sigue sin borrar y sin tocar dinero. Se puede revisar en simulacro (sin `--apply`): el reporte trae `studentsPersonalDataToFill`.

## Verificación

- Unitarias del plan: `server/safety-tests/firebase-bridge-sync.test.ts` (DP-01 a DP-06).
- Integración con PostgreSQL real: `server/tests/firebase-bridge-personal-data.test.ts` (PD-01 a PD-05).
- [NO VERIFICADO] Contra la función real del Dashboard: no está en este repo; falta correr un simulacro en producción una vez que envíe los campos.
