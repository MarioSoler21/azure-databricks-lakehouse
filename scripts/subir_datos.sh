#!/usr/bin/env bash
# Sube ./datos al contenedor landing. Auto Loader no vuelve a procesar archivos que ya leyó.
set -euo pipefail
cd "$(dirname "$0")/.."
CUENTA="$(terraform -chdir=infra output -raw storage_account)"
az storage blob upload-batch --account-name "$CUENTA" --auth-mode login \
  --destination landing --source datos --overwrite true -o none
echo "Datos en $CUENTA/landing"
