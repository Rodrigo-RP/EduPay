#!/bin/bash
# Imprime el código de 6 dígitos de 2FA para el entorno local de pruebas. Ver qa/codigo-2fa.ts.
#   bash qa/codigo-2fa.sh <correo | código manual>
cd "$(dirname "$0")/.." || exit 1
source qa/.env.qa.sh
CI=true NODE_OPTIONS="$NEON" node --import tsx qa/codigo-2fa.ts "$@"
