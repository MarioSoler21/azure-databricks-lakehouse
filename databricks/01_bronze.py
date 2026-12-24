# Databricks notebook source
# MAGIC %md
# MAGIC # Bronze: Auto Loader
# MAGIC Lee solo los archivos nuevos de `landing` y los agrega sin cambiarlos.

# COMMAND ----------
from pyspark.sql import functions as F

from transformaciones import ESQUEMAS

dbutils.widgets.text("catalogo", "")
catalogo = dbutils.widgets.get("catalogo")
base = f"/Volumes/{catalogo}/bronze"

# COMMAND ----------
for entidad, esquema in ESQUEMAS.items():
    (
        spark.readStream.format("cloudFiles")
        .option("cloudFiles.format", "json")
        .schema(esquema)
        .option("rescuedDataColumn", "_rescued_data")
        .load(f"{base}/landing/{entidad}/")
        .withColumn("_archivo", F.col("_metadata.file_path"))
        .withColumn("_ingestado_en", F.current_timestamp())
        .writeStream.option("checkpointLocation", f"{base}/checkpoints/{entidad}")
        .trigger(availableNow=True)
        .toTable(f"{catalogo}.bronze.{entidad}")
        .awaitTermination()
    )
    print(entidad, spark.table(f"{catalogo}.bronze.{entidad}").count())
