# Databricks notebook source
# MAGIC %md
# MAGIC # Calidad: si una regla falla, el job falla

# COMMAND ----------
from transformaciones import LLAVES, problemas_de_calidad

dbutils.widgets.text("catalogo", "")
catalogo = dbutils.widgets.get("catalogo")

# COMMAND ----------
resultado = problemas_de_calidad(
    {e: spark.table(f"{catalogo}.silver.{e}") for e in LLAVES}, spark.table(f"{catalogo}.gold.fact_ventas")
)
print(resultado)
fallas = {regla: n for regla, n in resultado.items() if n}
if fallas:
    raise ValueError(f"Calidad de datos: {fallas}")
