# Instrucciones para el Dashboard: enviar CURP y tipo de tutor a EduPay

Para: quien mantiene la función `puenteEduPayLectura` del Dashboard.
Contexto completo del lado de EduPay: `docs/PUENTE-DATOS-TUTOR.md`.

## Qué se pide

En cada elemento de `tutores` del payload, agregar dos campos **opcionales**:

| Campo | Formato | Notas |
|---|---|---|
| `curp` | texto de 18 caracteres | La CURP del padre, madre o tutor. EduPay la pasa a mayúsculas y le quita espacios. Si no es una CURP con formato oficial, EduPay la ignora y la cuenta como advertencia. |
| `tipoTutor` | `"padre"`, `"madre"` u `"otro"` | `"tutor"` también se acepta y equivale a `"otro"`. Cualquier otro valor se ignora y se cuenta como advertencia. |

Si un tutor no tiene el dato, envíen `null` o no incluyan el campo. **No inventen ni completen valores.** Si en el Dashboard no existe un dato de tipo de tutor (por ejemplo, un campo de parentesco) o la CURP del tutor, avísennos antes de implementar: lo decidimos con la escuela.

Los demás campos del tutor no cambian de nombre ni de formato: `uid`, `estado`, `rol`, `idEscuela`, `nombre`, `primerApellido`, `segundoApellido`, `email`, `telefono`, `telefonoCasa`. Los nombres de campo de Firestore de donde lean `curp` y `tipoTutor` son decisión suya; solo importa que el payload use estos dos nombres.

Ejemplo de un elemento de `tutores` (datos ficticios):

```json
{
  "uid": "abc123", "estado": "activo", "rol": "Padre de familia", "idEscuela": "ESC_X",
  "nombre": "Nombre", "primerApellido": "Apellido", "segundoApellido": "Apellido",
  "email": "tutor@correo.example", "telefono": "4420000000", "telefonoCasa": null,
  "curp": "AAAA000101HDFXXX00", "tipoTutor": "madre"
}
```

## Qué cambia para el Dashboard (importante)

El Dashboard pasa a ser la **única fuente** de los datos personales del tutor. En cada sincronización, EduPay reemplaza su valor por el del Dashboard para: nombre, apellidos, correo, CURP y tipo de tutor. En EduPay esos campos aparecen bloqueados y ya no se editan allá.
- **Teléfonos (`telefono`, `telefonoCasa`):** el Dashboard solo los usa para llenar un teléfono vacío en EduPay. Si EduPay ya tiene un número distinto, se conserva el de EduPay y se reporta el conflicto (`telefonoTutorDistinto`) para que la escuela decida cuál prefiere. Si el Dashboard no trae teléfono, EduPay puede registrar uno propio para mantener la comunicación.

- Un dato **vacío o ausente** en el Dashboard **no borra** el de EduPay.
- Un dato distinto y no vacío **sí reemplaza** el de EduPay. Por eso conviene que los datos del Dashboard estén correctos antes de la primera sincronización con escritura.
- Si la CURP o el correo de un tutor ya los tiene otro tutor en EduPay, EduPay no aplica ese dato y lo reporta. No hace falta que ustedes lo resuelvan en el código.
- EduPay conserva por su cuenta RFC, domicilio y contacto de emergencia del tutor. **No se mandan al Dashboard ni los pidan.**

## Qué no cambia

- Solo se sincronizan los tutores con `rol` igual a `"Padre de familia"`, de la escuela habilitada y vinculados a un alumno, como hasta ahora.
- La función sigue siendo invocable solo por la cuenta de servicio de EduPay.
- Agregar los campos no rompe a la versión actual de EduPay: el esquema acepta campos extra. **El orden de despliegue no importa.**

## Privacidad

La CURP es un dato personal. No la escriban en registros (logs), mensajes de error ni respuestas de depuración, y no cambien la restricción de quién puede invocar la función. Para pruebas usen solo datos ficticios.

## Cómo comprobarlo

1. Desplieguen la función con los dos campos.
2. EduPay corre el simulacro (sin escribir nada) y comparte con ustedes el reporte, que incluye:
   - `guardiansToUpdate`: cuántos tutores cambiarían.
   - Advertencias: `curpTutorInvalidaEnPuente`, `tipoTutorInvalidoEnPuente`, `curpTutorEnUsoPorOtro`, `correoTutorEnUsoPorOtro` y `telefonoTutorDistinto`.
3. Un número alto de `curpTutorInvalidaEnPuente` o `tipoTutorInvalidoEnPuente` indica un problema de formato en el origen. Un número alto de `guardiansToUpdate` es esperable la primera vez.
4. Solo después de revisar el simulacro con la escuela se aplica la sincronización con escritura (es una decisión de EduPay, no de ustedes).

## Qué necesitamos de vuelta

- Confirmación de los nombres de campo del payload (`curp`, `tipoTutor`).
- De dónde sale cada dato en el Dashboard y cómo se traduce el tipo de tutor a `padre`, `madre` u `otro`.
- Cuándo queda desplegada la función.
