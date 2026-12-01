#!/usr/bin/env bash
# Borra todos los recursos del proyecto para no consumir créditos después de la evaluación.
set -euo pipefail
export PATH="$HOME/bin:$PATH"
cd "$(dirname "$0")/infra"
terraform destroy -input=false -auto-approve
echo "Recursos eliminados. Revisa en Facturación que el consumo diario baje a 0."
