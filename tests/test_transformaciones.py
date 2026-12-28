import sys
from datetime import date
from pathlib import Path

import pytest
from pyspark.sql import SparkSession
from pyspark.sql import functions as F

RAIZ = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(RAIZ / "databricks"), str(RAIZ / "ingesta")]

import transformaciones as t  # noqa: E402
from generar_demo import generar  # noqa: E402


@pytest.fixture(scope="session")
def spark():
    s = (SparkSession.builder.master("local[2]").config("spark.sql.shuffle.partitions", 2)
         .config("spark.ui.enabled", False).config("spark.sql.session.timeZone", "UTC").getOrCreate())
    yield s
    s.stop()


@pytest.fixture(scope="session")
def capas(spark, tmp_path_factory):
    carpeta = tmp_path_factory.mktemp("landing")
    generar(carpeta, date(2026, 6, 1), 120)
    bronze = {e: spark.read.schema(esq).json(str(carpeta / e / "*")).withColumn("_ingestado_en", F.current_timestamp())
              for e, esq in t.ESQUEMAS.items()}
    silver = {e: t.limpiar(e, df).cache() for e, df in bronze.items()}
    dim = t.dim_cliente(bronze["clientes"]).cache()
    return bronze, silver, dim, t.fact_ventas(silver["pedidos"], silver["detalle"], dim).cache()


def clientes(spark, filas):
    return (spark.createDataFrame(filas, "cliente_id string, departamento string, ts string")
            .select("cliente_id", "departamento", F.to_timestamp("ts").alias("actualizado_en"))
            .withColumn("_ingestado_en", F.current_timestamp()))


def test_limpia_departamento_y_deja_la_ultima_version(spark):
    df = clientes(spark, [("A", "Yoro", "2026-01-01"), ("A", " Cortés ", "2026-02-01"), ("B", "", "2026-01-01")])
    assert {(r.cliente_id, r.departamento) for r in t.limpiar("clientes", df).collect()} == {("A", "CORTES"), ("B", "SIN DATO")}


def test_unifica_los_nombres_de_un_mismo_departamento(spark):
    df = clientes(spark, [("A", "SA", "2026-01-01"), ("B", "Isla de la Bahia", "2026-01-01"), ("C", "Islas de la Bahía", "2026-01-01")])
    esperado = {("A", "CORTES"), ("B", "ISLAS DE LA BAHIA"), ("C", "ISLAS DE LA BAHIA")}
    for resultado in (t.limpiar("clientes", df), t.dim_cliente(df)):
        assert {(r.cliente_id, r.departamento) for r in resultado.select("cliente_id", "departamento").collect()} == esperado


def test_scd2_ignora_cambios_de_formato(spark):
    df = clientes(spark, [("A", "Cortés", "2026-01-01"), ("A", "CORTES ", "2026-02-01"), ("A", "Yoro", "2026-03-01")])
    filas = t.dim_cliente(df).orderBy("vigente_desde").collect()
    assert [(r.departamento, r.es_actual) for r in filas] == [("CORTES", False), ("YORO", True)]
    assert filas[0].vigente_hasta == filas[1].vigente_desde


def test_la_venta_usa_el_departamento_vigente(spark):
    dim = t.dim_cliente(clientes(spark, [("A", "Cortés", "2026-01-01"), ("A", "Yoro", "2026-03-01")]))
    pedidos = spark.sql("""select * from values
        (1L, 'A', timestamp'2026-02-01 12:00:00', 'App', 'ENTREGADO', 'REAL'),
        (2L, 'A', timestamp'2026-03-02 03:00:00', 'App', 'ENTREGADO', 'REAL'),
        (3L, 'A', timestamp'2026-03-05 12:00:00', 'App', 'ANULADO', 'REAL') as v(pedido_id, cliente_id, creado_en, canal, estado, origen)""")
    detalle = spark.sql("select id pedido_id, 9L producto_id, 2D cantidad, 10.5D precio_unitario, 'REAL' precio_fuente from range(1, 4)")
    filas = t.fact_ventas(pedidos, detalle, dim).orderBy("pedido_id").collect()
    # 03:00 UTC del 2 de marzo todavía es 1 de marzo en Honduras; el pedido 3 está anulado
    assert [(r.departamento, str(r.fecha), r.venta) for r in filas] == [("CORTES", "2026-02-01", 21.0), ("YORO", "2026-03-01", 21.0)]


def test_punta_a_punta_sin_problemas_de_calidad(capas):
    bronze, silver, _, fact = capas
    assert bronze["pedidos"].count() > silver["pedidos"].count()  # el demo trae duplicados
    assert not any(t.problemas_de_calidad(silver, fact).values())
    assert abs(t.kpi_diario(fact).agg(F.sum("venta")).first()[0] - fact.agg(F.sum("venta")).first()[0]) < 1


def test_calidad_detecta_huerfanos(capas):
    _, silver, _, fact = capas
    roto = {**silver, "productos": silver["productos"].where("producto_id <> 1")}
    assert t.problemas_de_calidad(roto, fact)["detalle_sin_producto"] > 0


def test_el_riesgo_no_mezcla_real_con_sintetico(spark):
    # Real: compra cada 10 días. Sintético: el mismo cliente, diario y antes de lo real.
    fact = spark.sql("""
        select 'A' cliente_id, 'REAL' origen, date_add(date'2026-07-01', cast(id * 10 as int)) fecha from range(4)
        union all select 'B', 'REAL', date'2026-08-25'
        union all select 'A', 'SINTETICO', date_add(date'2026-06-01', cast(id as int)) from range(5)""")
    filas = {(r.cliente_id, r.origen): r for r in t.clientes_en_riesgo(fact).collect()}
    assert set(filas) == {("A", "REAL"), ("A", "SINTETICO")}
    real, sint = filas["A", "REAL"], filas["A", "SINTETICO"]
    assert (real.dias_con_compra, real.intervalo_normal, real.dias_sin_comprar, real.riesgo) == (4, 10.0, 25, "MEDIO")
    assert (sint.dias_con_compra, sint.intervalo_normal, sint.dias_sin_comprar, sint.riesgo) == (5, 1.0, 0, "BAJO")


def test_detecta_clientes_que_dejaron_de_comprar(capas):
    niveles = {r.riesgo: r["count"] for r in t.clientes_en_riesgo(capas[3]).groupBy("riesgo").count().collect()}
    assert niveles.get("ALTO", 0) > 0 and niveles["BAJO"] > niveles["ALTO"]
