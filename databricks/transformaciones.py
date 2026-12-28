"""Reglas de negocio como funciones puras: DataFrame entra, DataFrame sale.

No tocan tablas ni rutas, así que se prueban en la laptop o en CI sin Databricks.
"""
from pyspark.sql import DataFrame, Window
from pyspark.sql import functions as F

ESQUEMAS = {
    "clientes": "cliente_id string, departamento string, actualizado_en timestamp",
    "productos": "producto_id long, nombre string, categoria string, unidad string, precio double, actualizado_en timestamp",
    "pedidos": "pedido_id long, cliente_id string, creado_en timestamp, fecha_entrega date, canal string, estado string, origen string, actualizado_en timestamp",
    "detalle": "pedido_id long, producto_id long, cantidad double, precio_unitario double, precio_fuente string, actualizado_en timestamp",
}
LLAVES = {
    "clientes": ["cliente_id"],
    "productos": ["producto_id"],
    "pedidos": ["pedido_id"],
    "detalle": ["pedido_id", "producto_id"],
}
ZONA = "America/Tegucigalpa"
# Formas en que la app escribe un departamento -> nombre oficial. SA = San Pedro Sula.
ALIAS_DEPARTAMENTO = {"SA": "CORTES", "ISLA DE LA BAHIA": "ISLAS DE LA BAHIA"}


def normalizar(col):
    """' Cortés ' -> 'CORTES'"""
    limpio = F.translate(F.upper(F.trim(col)), "ÁÉÍÓÚÜ", "AEIOUU")
    return F.when(limpio != "", F.regexp_replace(limpio, r"\s+", " "))


def departamento_oficial(col):
    limpio = normalizar(col)
    for alias, oficial in ALIAS_DEPARTAMENTO.items():
        limpio = F.when(limpio == alias, oficial).otherwise(limpio)
    return F.coalesce(limpio, F.lit("SIN DATO"))


def ultima_version(df: DataFrame, llaves: list[str]) -> DataFrame:
    """Una fila por llave: la más reciente."""
    w = Window.partitionBy(*llaves).orderBy(F.col("actualizado_en").desc(), F.col("_ingestado_en").desc())
    return df.withColumn("_n", F.row_number().over(w)).where("_n = 1").drop("_n")


def limpiar(entidad: str, df: DataFrame) -> DataFrame:
    df = df.dropna(subset=LLAVES[entidad])
    if entidad == "clientes":
        df = df.withColumn("departamento", departamento_oficial(F.col("departamento")))
    elif entidad == "productos":
        df = df.withColumn("categoria", F.coalesce(normalizar(F.col("categoria")), F.lit("SIN DATO")))
    elif entidad == "pedidos":
        df = df.withColumn("estado", F.coalesce(normalizar(F.col("estado")), F.lit("SIN REGISTRO")))
    elif entidad == "detalle":
        df = df.where("cantidad > 0")
    return ultima_version(df, LLAVES[entidad]).select(*[c for c in df.columns if not c.startswith("_")])


def dim_cliente(bronze_clientes: DataFrame) -> DataFrame:
    """SCD tipo 2: una fila por cada departamento que tuvo el cliente, con vigencia."""
    w = Window.partitionBy("cliente_id").orderBy("vigente_desde")
    cambios = (
        bronze_clientes.dropna(subset=["cliente_id"])
        .select("cliente_id", F.col("actualizado_en").alias("vigente_desde"),
                departamento_oficial(F.col("departamento")).alias("departamento"))
        .dropDuplicates(["cliente_id", "vigente_desde"])
        .withColumn("_antes", F.lag("departamento").over(w))
        .where("_antes is null or _antes <> departamento")
        .drop("_antes")
    )
    # La primera versión aplica desde siempre: hay pedidos anteriores a la primera extracción.
    primera = F.row_number().over(w) == 1
    return (cambios.withColumn("vigente_hasta", F.lead("vigente_desde").over(w))
            .withColumn("vigente_desde", F.when(primera, F.lit("1900-01-01").cast("timestamp")).otherwise(F.col("vigente_desde")))
            .withColumn("es_actual", F.col("vigente_hasta").isNull()))


def fact_ventas(pedidos: DataFrame, detalle: DataFrame, dim: DataFrame) -> DataFrame:
    """Una fila por línea de pedido, con el departamento vigente el día de la compra."""
    p = pedidos.where("estado <> 'ANULADO'").select("pedido_id", "cliente_id", "creado_en", "canal", "origen")
    d = detalle.select("pedido_id", "producto_id", "cantidad", "precio_unitario", "precio_fuente")
    v = dim.select(F.col("cliente_id").alias("_c"), "departamento", "vigente_desde", "vigente_hasta")
    vigente = ((F.col("cliente_id") == F.col("_c")) & (F.col("creado_en") >= F.col("vigente_desde"))
               & (F.col("vigente_hasta").isNull() | (F.col("creado_en") < F.col("vigente_hasta"))))
    return (
        p.join(d, "pedido_id").join(v, vigente, "left")
        .select("pedido_id", "producto_id", "cliente_id",
                F.to_date(F.from_utc_timestamp("creado_en", ZONA)).alias("fecha"), "canal", "origen",
                F.coalesce("departamento", F.lit("SIN DATO")).alias("departamento"),
                "cantidad", "precio_unitario", "precio_fuente",
                F.round(F.col("cantidad") * F.col("precio_unitario"), 2).alias("venta"))
    )


def kpi_diario(fact: DataFrame) -> DataFrame:
    return fact.groupBy("fecha", "departamento", "origen").agg(
        F.countDistinct("pedido_id").alias("pedidos"),
        F.countDistinct("cliente_id").alias("clientes"),
        F.round(F.sum("venta"), 2).alias("venta"))


def clientes_en_riesgo(fact: DataFrame) -> DataFrame:
    """Días sin comprar contra el ritmo normal de cada cliente (mínimo 4 compras).

    Una fila por cliente y origen: lo sintético nunca cambia el riesgo real.
    """
    corte = fact.groupBy("origen").agg(F.max("fecha").alias("corte"))
    w = Window.partitionBy("cliente_id", "origen").orderBy("fecha")
    dias = (fact.select("cliente_id", "origen", "fecha").distinct()
            .withColumn("_intervalo", F.datediff("fecha", F.lag("fecha").over(w))))
    return (
        dias.groupBy("cliente_id", "origen").agg(F.count("*").alias("dias_con_compra"),
                                                 F.max("fecha").alias("ultima_compra"),
                                                 F.round(F.avg("_intervalo"), 1).alias("intervalo_normal"))
        .where("dias_con_compra >= 4").join(corte, "origen")
        .withColumn("dias_sin_comprar", F.datediff("corte", "ultima_compra"))
        .withColumn("riesgo", F.when(F.col("dias_sin_comprar") > 3 * F.col("intervalo_normal"), "ALTO")
                    .when(F.col("dias_sin_comprar") > 2 * F.col("intervalo_normal"), "MEDIO").otherwise("BAJO"))
        .drop("corte")
    )


def problemas_de_calidad(silver: dict[str, DataFrame], fact: DataFrame) -> dict[str, int]:
    """Cada regla devuelve cuántas filas la rompen. 0 = todo bien."""
    pedidos, detalle = silver["pedidos"], silver["detalle"]
    return {
        "pedidos_duplicados": pedidos.count() - pedidos.select("pedido_id").distinct().count(),
        "detalle_sin_pedido": detalle.join(pedidos, "pedido_id", "left_anti").count(),
        "detalle_sin_producto": detalle.join(silver["productos"], "producto_id", "left_anti").count(),
        "pedidos_sin_cliente": pedidos.join(silver["clientes"], "cliente_id", "left_anti").count(),
        "fact_duplicada": fact.count() - fact.select("pedido_id", "producto_id").distinct().count(),
        "ventas_invalidas": fact.where("venta < 0 or (venta is null and precio_fuente <> 'SIN PRECIO')").count(),
    }
