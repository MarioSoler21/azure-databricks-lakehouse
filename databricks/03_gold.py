# Databricks notebook source
# MAGIC %md
# MAGIC # Gold: modelo estrella y KPIs para Power BI

# COMMAND ----------
from transformaciones import clientes_en_riesgo, dim_cliente, fact_ventas, kpi_diario

dbutils.widgets.text("catalogo", "")
catalogo = dbutils.widgets.get("catalogo")


def guardar(df, nombre):
    df.write.mode("overwrite").option("overwriteSchema", "true").saveAsTable(f"{catalogo}.gold.{nombre}")
    return spark.table(f"{catalogo}.gold.{nombre}")


# COMMAND ----------
dim = guardar(dim_cliente(spark.table(f"{catalogo}.bronze.clientes")), "dim_cliente")
guardar(spark.table(f"{catalogo}.silver.productos").drop("actualizado_en"), "dim_producto")
fact = guardar(
    fact_ventas(spark.table(f"{catalogo}.silver.pedidos"), spark.table(f"{catalogo}.silver.detalle"), dim),
    "fact_ventas",
)
guardar(kpi_diario(fact), "kpi_ventas_diarias")
guardar(clientes_en_riesgo(fact), "clientes_en_riesgo")
display(spark.table(f"{catalogo}.gold.kpi_ventas_diarias").orderBy("fecha"))
