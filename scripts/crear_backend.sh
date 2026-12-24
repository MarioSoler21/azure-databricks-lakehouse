#!/usr/bin/env bash
# Crea (una sola vez) el storage donde Terraform guarda su state y escribe infra/backend.hcl.
set -euo pipefail
cd "$(dirname "$0")/.."

REGION="${1:-northcentralus}"
RG="rg-tfstate"
SUB="$(az account show --query id -o tsv)"
CUENTA="sttf$(printf '%s' "$SUB" | sha256sum | cut -c1-16)"

az provider register --namespace Microsoft.Storage --wait
az provider register --namespace Microsoft.Databricks --wait
az group create -n "$RG" -l "$REGION" -o none
az storage account create -n "$CUENTA" -g "$RG" -l "$REGION" --sku Standard_LRS \
  --min-tls-version TLS1_2 --allow-blob-public-access false --allow-shared-key-access false -o none
az role assignment create --assignee-object-id "$(az ad signed-in-user show --query id -o tsv)" \
  --assignee-principal-type User --role "Storage Blob Data Contributor" \
  --scope "/subscriptions/$SUB/resourceGroups/$RG/providers/Microsoft.Storage/storageAccounts/$CUENTA" -o none

echo "Esperando a que Azure propague el permiso..."
for i in $(seq 1 20); do
  if az storage container create -n tfstate --account-name "$CUENTA" --auth-mode login -o none 2>/dev/null; then
    cat > infra/backend.hcl <<HCL
resource_group_name  = "$RG"
storage_account_name = "$CUENTA"
container_name       = "tfstate"
key                  = "lakehouse.tfstate"
use_azuread_auth     = true
HCL
    echo "Listo: infra/backend.hcl"
    exit 0
  fi
  sleep 15
done
echo "El permiso no se propagó a tiempo. Corre el script otra vez." >&2
exit 1
