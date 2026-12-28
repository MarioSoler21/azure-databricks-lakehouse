# Guía de despliegue

Todo se corre en [Azure Cloud Shell](https://shell.azure.com/bash), que ya trae `terraform`, `az` y `python3`. Entra con la cuenta que tiene Azure for Students.

## 1. Sube el repo a GitHub y clónalo en Cloud Shell
```bash
git clone https://github.com/MarioSoler21/azure-databricks-lakehouse
cd azure-databricks-lakehouse
```

## 2. Prepara el state (una sola vez)
```bash
bash scripts/crear_backend.sh
```
Así el state queda guardado en Azure y no se pierde al cerrar Cloud Shell.

## 3. Pon tus valores
```bash
cp infra/terraform.tfvars.example infra/terraform.tfvars
az account show --query id -o tsv     # este es tu subscription_id
nano infra/terraform.tfvars
```
Agrega también `correo_alertas` para que te lleguen avisos del gasto y de fallas del job.

## 4. Crea la infraestructura
```bash
cd infra
terraform init -backend-config=backend.hcl
terraform plan -out plan.tfplan     # léelo antes de seguir
terraform apply plan.tfplan
cd ..
```

## 5. Prepara los datos
Escoge **una** opción. No las combines en la misma instalación.

**A. Tus pedidos reales + sintéticos**
```bash
pip install --user "psycopg[binary]"
read -rs SUPABASE_DB_URL && export SUPABASE_DB_URL     # pega la conexión y Enter; no se ve en pantalla
python3 ingesta/extraer_app.py --precios catalogo_precios_estimados.csv
python3 ingesta/ampliar.py --pedidos 500
```
- La conexión está en Supabase → *Connect* → *Session pooler*. Lo ideal es un usuario de solo lectura.
- El CSV de precios es el de `CD_Proyecto/data/raw/`. Súbelo a Cloud Shell con el botón de subir archivos.
- Corre `ampliar.py` una sola vez, con el número final de pedidos.
- Para traer pedidos nuevos después: `extraer_app.py --desde 2026-12-01` con el mismo `--precios`, y vuelve a subir.

**B. Pedidos exportados a CSV**
```bash
python ingesta/convertir_csv.py --precios catalogo.csv --reales pedidos.csv --sinteticos historico.csv
```
- Córrelo en tu laptop y sube solo la carpeta `datos/`, nunca los CSV: el script quita nombres, vendedores y notas.
- Guarda `.clave_clientes`: sin ese archivo, los clientes cambian de código en la próxima carga.

**C. Solo datos inventados**
```bash
python3 ingesta/generar_demo.py --dias 180
```

## 6. Súbelos y corre el job
```bash
bash scripts/subir_datos.sh
terraform -chdir=infra output job_url
```
Abre ese link y dale **Run now**. Los resultados quedan en Catalog, en el esquema `gold`. Filtra por la columna `origen` para ver solo lo real.

## 7. Publica el reporte de muestra (opcional)
Agrega `web_activa = true` a `infra/terraform.tfvars` y repite `plan` y `apply`. Crea una VM pequeña que sirve `docs/sample-report.html` por HTTPS. Unos minutos después, abre la dirección:
```bash
terraform -chdir=infra output -raw web_url
```
- Solo muestra datos inventados. No le pongas datos reales: la página es pública.
- Cobra por hora mientras exista (VM, disco e IP). Para quitarla, cambia a `web_activa = false` y aplica otra vez.
- Cada hora busca una versión nueva del archivo en `main`. Si usas un fork, cambia `web_pagina`.
- No tiene SSH. Para revisarla: `az vm run-command invoke -g rg-lakehouse -n <vm> --command-id RunShellScript --scripts "systemctl status caddy update-report"`.

## 8. Apágalo cuando no lo uses
```bash
terraform -chdir=infra destroy
```
Borra todo este proyecto, datos incluidos. No toca `rg-lab` ni el state (`rg-tfstate`).

## Si algo falla
| Error | Qué hacer |
|---|---|
| Permiso denegado al crear la external location | El rol todavía no se propagó. Espera 5 minutos y repite `plan` y `apply` |
| `RequestDisallowedByAzure` o región no permitida | Cambia `location` en `terraform.tfvars` |
| `Serverless compute for workflows is not enabled` al crear el job | En Databricks: tu usuario → *Previews* → activa **Serverless Compute for Workflows and Notebooks**. Espera un minuto y repite `plan` y `apply` |
| Databricks no autentica con `azure-cli` | Corre `az login --use-device-code` y repite |

## Antes de publicarlo
- `git status` no debe mostrar `terraform.tfvars`, `backend.hcl` ni `*.tfstate`.
- Agrega al README capturas del job y de las tablas gold, con números reales de la corrida: filas, duración y costo.
