# Databricks notebook source
# MAGIC %md
# MAGIC # Calidad: si una regla falla, el job falla y gold no se toca

# COMMAND ----------
from transformaciones import LLAVES, dim_cliente, fact_ventas, problemas_de_calidad

dbutils.widgets.text("catalogo", "")
catalogo = dbutils.widgets.get("catalogo")

# COMMAND ----------
# La fact se arma aquí sin guardarla: se valida lo mismo que 04_gold va a publicar.
silver = {e: spark.table(f"{catalogo}.silver.{e}") for e in LLAVES}
fact = fact_ventas(silver["pedidos"], silver["detalle"], dim_cliente(spark.table(f"{catalogo}.bronze.clientes")))
resultado = problemas_de_calidad(silver, fact)
print(resultado)
fallas = {regla: n for regla, n in resultado.items() if n}
if fallas:
    raise ValueError(f"Calidad de datos: {fallas}")
