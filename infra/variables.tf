variable "subscription_id" {
  description = "ID de la suscripción (az account show --query id -o tsv)."
  type        = string
}

variable "location" {
  description = "Región. Azure for Students solo permite algunas; northcentralus ya funcionó."
  type        = string
  default     = "northcentralus"
}

variable "proyecto" {
  description = "Prefijo de los recursos: minúsculas y números, de 3 a 10 caracteres."
  type        = string
  default     = "lakehouse"

  validation {
    condition     = can(regex("^[a-z][a-z0-9]{2,9}$", var.proyecto))
    error_message = "Usa solo minúsculas y números, de 3 a 10 caracteres, empezando con letra."
  }
}

variable "correo_alertas" {
  description = "Correo para avisos de gasto y de fallas del job. null = sin avisos ni presupuesto."
  type        = string
  default     = null
}

variable "presupuesto_mensual" {
  description = "Presupuesto mensual del resource group, en la moneda de la suscripción."
  type        = number
  default     = 20
}

variable "job_activo" {
  description = "true = el job corre solo todos los días. false = solo a mano (no gasta)."
  type        = bool
  default     = false
}

variable "web_activa" {
  description = "true = crea la VM que publica el reporte de muestra. Cobra por hora mientras exista."
  type        = bool
  default     = false
}

variable "web_vm_size" {
  description = "Tamaño de la VM del reporte."
  type        = string
  default     = "Standard_B2ats_v2"
}

variable "web_pagina" {
  description = "Dirección del HTML que publica la VM."
  type        = string
  default     = "https://raw.githubusercontent.com/MarioSoler21/azure-databricks-lakehouse/main/docs/sample-report.html"
}
