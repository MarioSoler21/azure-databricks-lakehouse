# ---------- Sitio del reporte (opcional: web_activa = true) ----------
# Una VM pequeña que sirve docs/sample-report.html por HTTPS. No tiene acceso al
# lake ni a Databricks: solo publica la muestra con datos inventados.
locals {
  web = var.web_activa ? 1 : 0
}

resource "azurerm_virtual_network" "web" {
  count               = local.web
  name                = "vnet-${local.nombre}-web"
  resource_group_name = azurerm_resource_group.this.name
  location            = azurerm_resource_group.this.location
  address_space       = ["10.20.0.0/24"]
  tags                = local.tags
}

resource "azurerm_subnet" "web" {
  count                = local.web
  name                 = "web"
  resource_group_name  = azurerm_resource_group.this.name
  virtual_network_name = azurerm_virtual_network.web[0].name
  address_prefixes     = ["10.20.0.0/27"]
}

# Sin SSH: para administrarla se usa `az vm run-command`, que pide tu sesión de Azure.
resource "azurerm_network_security_group" "web" {
  count               = local.web
  name                = "nsg-${local.nombre}-web"
  resource_group_name = azurerm_resource_group.this.name
  location            = azurerm_resource_group.this.location
  tags                = local.tags

  security_rule {
    name                       = "web"
    priority                   = 100
    direction                  = "Inbound"
    access                     = "Allow"
    protocol                   = "Tcp"
    source_port_range          = "*"
    source_address_prefix      = "Internet"
    destination_port_ranges    = ["80", "443"]
    destination_address_prefix = "*"
  }
}

resource "azurerm_subnet_network_security_group_association" "web" {
  count                     = local.web
  subnet_id                 = azurerm_subnet.web[0].id
  network_security_group_id = azurerm_network_security_group.web[0].id
}

resource "azurerm_public_ip" "web" {
  count               = local.web
  name                = "pip-${local.nombre}-web"
  resource_group_name = azurerm_resource_group.this.name
  location            = azurerm_resource_group.this.location
  allocation_method   = "Static"
  sku                 = "Standard"
  domain_name_label   = local.nombre
  tags                = local.tags
}

resource "azurerm_network_interface" "web" {
  count               = local.web
  name                = "nic-${local.nombre}-web"
  resource_group_name = azurerm_resource_group.this.name
  location            = azurerm_resource_group.this.location
  tags                = local.tags

  ip_configuration {
    name                          = "web"
    subnet_id                     = azurerm_subnet.web[0].id
    private_ip_address_allocation = "Dynamic"
    public_ip_address_id          = azurerm_public_ip.web[0].id
  }
}

# Azure exige una llave SSH para crear la VM; no se usa porque el puerto 22 está cerrado.
resource "tls_private_key" "web" {
  count     = local.web
  algorithm = "RSA"
  rsa_bits  = 4096
}

resource "azurerm_linux_virtual_machine" "web" {
  count                 = local.web
  name                  = "vm-${local.nombre}-web"
  computer_name         = "report"
  resource_group_name   = azurerm_resource_group.this.name
  location              = azurerm_resource_group.this.location
  size                  = var.web_vm_size
  admin_username        = "azureuser"
  network_interface_ids = [azurerm_network_interface.web[0].id]
  tags                  = local.tags

  custom_data = base64encode(templatefile("${path.module}/web-cloud-init.yaml", {
    dominio = azurerm_public_ip.web[0].fqdn
    pagina  = var.web_pagina
  }))

  admin_ssh_key {
    username   = "azureuser"
    public_key = tls_private_key.web[0].public_key_openssh
  }

  os_disk {
    caching              = "ReadWrite"
    storage_account_type = "StandardSSD_LRS"
  }

  source_image_reference {
    publisher = "Canonical"
    offer     = "ubuntu-24_04-lts"
    sku       = "server"
    version   = "latest"
  }

  # La VM necesita internet desde el primer arranque para instalar Caddy.
  depends_on = [azurerm_subnet_network_security_group_association.web]
}
