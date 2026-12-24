data "azurerm_client_config" "actual" {}

resource "random_string" "sufijo" {
  length  = 6
  upper   = false
  special = false
}

locals {
  nombre = "${var.proyecto}${random_string.sufijo.result}"
  tags = {
    project    = var.proyecto
    managed_by = "terraform"
  }
}

resource "azurerm_resource_group" "this" {
  name     = "rg-${var.proyecto}"
  location = var.location
  tags     = local.tags
}

# ---------- Data lake (ADLS Gen2) ----------
resource "azurerm_storage_account" "lake" {
  name                            = "st${local.nombre}"
  resource_group_name             = azurerm_resource_group.this.name
  location                        = azurerm_resource_group.this.location
  account_tier                    = "Standard"
  account_replication_type        = "LRS"
  is_hns_enabled                  = true
  min_tls_version                 = "TLS1_2"
  shared_access_key_enabled       = false
  allow_nested_items_to_be_public = false
  tags                            = local.tags
}

resource "azurerm_storage_container" "lake" {
  for_each           = toset(["landing", "lakehouse"])
  name               = each.key
  storage_account_id = azurerm_storage_account.lake.id
}

# ---------- Databricks ----------
resource "azurerm_databricks_workspace" "this" {
  name                        = "dbw-${local.nombre}"
  resource_group_name         = azurerm_resource_group.this.name
  location                    = azurerm_resource_group.this.location
  managed_resource_group_name = "rg-${var.proyecto}-dbw-managed"
  sku                         = "premium"
  tags                        = local.tags

  custom_parameters {
    # Todo corre en serverless, así que no se necesita el NAT Gateway que
    # Azure crea (y cobra por hora) cuando no_public_ip = true.
    no_public_ip = false
  }
}

# Identidad administrada con la que Databricks lee y escribe el lake: sin secretos.
resource "azurerm_databricks_access_connector" "this" {
  name                = "dbac-${local.nombre}"
  resource_group_name = azurerm_resource_group.this.name
  location            = azurerm_resource_group.this.location
  tags                = local.tags

  identity {
    type = "SystemAssigned"
  }
}

resource "azurerm_role_assignment" "databricks_lake" {
  scope                = azurerm_storage_account.lake.id
  role_definition_name = "Storage Blob Data Contributor"
  principal_id         = azurerm_databricks_access_connector.this.identity[0].principal_id
}

# Tu usuario, para subir archivos a landing con `az ... --auth-mode login`.
resource "azurerm_role_assignment" "usuario_landing" {
  scope                = azurerm_storage_container.lake["landing"].id
  role_definition_name = "Storage Blob Data Contributor"
  principal_id         = data.azurerm_client_config.actual.object_id
}

# Los permisos de Azure tardan en propagarse; sin esta espera falla el primer apply.
resource "time_sleep" "permisos" {
  create_duration = "90s"
  depends_on      = [azurerm_role_assignment.databricks_lake]
}

# ---------- Control de gasto ----------
resource "time_static" "inicio" {}

resource "azurerm_consumption_budget_resource_group" "this" {
  count             = var.correo_alertas == null ? 0 : 1
  name              = "presupuesto-${var.proyecto}"
  resource_group_id = azurerm_resource_group.this.id
  amount            = var.presupuesto_mensual
  time_grain        = "Monthly"

  time_period {
    start_date = formatdate("YYYY-MM-01'T'00:00:00Z", time_static.inicio.rfc3339)
  }

  notification {
    enabled        = true
    operator       = "GreaterThan"
    threshold      = 50
    contact_emails = [var.correo_alertas]
  }
}
