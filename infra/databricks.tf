# ---------- Unity Catalog ----------
resource "databricks_storage_credential" "lake" {
  name = "cred-${local.nombre}"
  azure_managed_identity {
    access_connector_id = azurerm_databricks_access_connector.this.id
  }
  depends_on = [time_sleep.permisos]
}

resource "databricks_external_location" "lake" {
  for_each        = azurerm_storage_container.lake
  name            = "loc-${local.nombre}-${each.key}"
  url             = "abfss://${each.key}@${azurerm_storage_account.lake.name}.dfs.core.windows.net/"
  credential_name = databricks_storage_credential.lake.name
  force_destroy   = true
}

resource "databricks_catalog" "this" {
  name          = local.nombre
  comment       = "Lakehouse de pedidos B2B"
  storage_root  = databricks_external_location.lake["lakehouse"].url
  force_destroy = true
}

resource "databricks_schema" "capas" {
  for_each = {
    bronze = "Datos crudos, solo se agregan filas"
    silver = "Datos limpios y sin duplicados"
    gold   = "Modelo estrella y KPIs"
  }
  catalog_name  = databricks_catalog.this.name
  name          = each.key
  comment       = each.value
  force_destroy = true
}

resource "databricks_volume" "landing" {
  catalog_name     = databricks_catalog.this.name
  schema_name      = databricks_schema.capas["bronze"].name
  name             = "landing"
  volume_type      = "EXTERNAL"
  storage_location = databricks_external_location.lake["landing"].url
}

resource "databricks_volume" "checkpoints" {
  catalog_name = databricks_catalog.this.name
  schema_name  = databricks_schema.capas["bronze"].name
  name         = "checkpoints"
  volume_type  = "MANAGED"
}

# ---------- Código ----------
locals {
  carpeta   = "/Shared/${var.proyecto}"
  notebooks = ["01_bronze", "02_silver", "03_calidad", "04_gold"]
}

resource "databricks_directory" "codigo" {
  path = local.carpeta
}

resource "databricks_workspace_file" "transformaciones" {
  source = "${path.module}/../databricks/transformaciones.py"
  path   = "${databricks_directory.codigo.path}/transformaciones.py"
}

resource "databricks_notebook" "etl" {
  for_each = toset(local.notebooks)
  source   = "${path.module}/../databricks/${each.key}.py"
  path     = "${databricks_directory.codigo.path}/${each.key}"
  language = "PYTHON"
}

# ---------- Job: bronze -> silver -> calidad -> gold (serverless) ----------
resource "databricks_job" "etl" {
  name                = "etl-${var.proyecto}"
  max_concurrent_runs = 1
  timeout_seconds     = 3600

  parameter {
    name    = "catalogo"
    default = databricks_catalog.this.name
  }

  dynamic "task" {
    for_each = local.notebooks
    content {
      task_key = task.value
      notebook_task {
        notebook_path = databricks_notebook.etl[task.value].path
      }
      dynamic "depends_on" {
        for_each = task.key == 0 ? [] : [local.notebooks[task.key - 1]]
        content {
          task_key = depends_on.value
        }
      }
    }
  }

  dynamic "email_notifications" {
    for_each = var.correo_alertas == null ? [] : [var.correo_alertas]
    content {
      on_failure = [email_notifications.value]
    }
  }

  schedule {
    quartz_cron_expression = "0 0 5 * * ?"
    timezone_id            = "America/Tegucigalpa"
    pause_status           = var.job_activo ? "UNPAUSED" : "PAUSED"
  }

  depends_on = [
    databricks_workspace_file.transformaciones,
    databricks_volume.landing,
    databricks_volume.checkpoints,
  ]
}
