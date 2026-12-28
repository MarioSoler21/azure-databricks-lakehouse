output "databricks_url" {
  value = "https://${azurerm_databricks_workspace.this.workspace_url}"
}

output "job_url" {
  value = databricks_job.etl.url
}

output "storage_account" {
  value = azurerm_storage_account.lake.name
}

output "catalogo" {
  value = databricks_catalog.this.name
}

output "web_url" {
  value = var.web_activa ? "https://${azurerm_public_ip.web[0].fqdn}" : null
}
