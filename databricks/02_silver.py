# Databricks notebook source
# MAGIC %md
# MAGIC # Silver: limpieza y MERGE
# MAGIC Se puede volver a correr sin duplicar: la llave decide si actualiza o inserta.
# MAGIC Con la misma fecha también actualiza: así un cambio en las reglas llega a lo ya cargado.

# COMMAND ----------
from delta.tables import DeltaTable

from transformaciones import LLAVES, limpiar

dbutils.widgets.text("catalogo", "")
catalogo = dbutils.widgets.get("catalogo")

# COMMAND ----------
for entidad, llaves in LLAVES.items():
    destino = f"{catalogo}.silver.{entidad}"
    nuevos = limpiar(entidad, spark.table(f"{catalogo}.bronze.{entidad}"))
    if not spark.catalog.tableExists(destino):
        nuevos.write.saveAsTable(destino)
    else:
        (
            DeltaTable.forName(spark, destino).alias("t")
            .merge(nuevos.alias("s"), " AND ".join(f"t.{k} = s.{k}" for k in llaves))
            .whenMatchedUpdateAll(condition="s.actualizado_en >= t.actualizado_en")
            .whenNotMatchedInsertAll()
            .execute()
        )
    print(entidad, spark.table(destino).count())
