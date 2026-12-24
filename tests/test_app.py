"""Prueba la extracción contra un Postgres de mentira. Se salta si no hay TEST_DB_URL."""
import json
import os
import sys
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(RAIZ / "databricks"), str(RAIZ / "ingesta")]
URL = os.environ.get("TEST_DB_URL")
pytestmark = pytest.mark.skipif(not URL, reason="falta TEST_DB_URL")


@pytest.fixture(scope="module")
def datos(tmp_path_factory):
    import psycopg

    from ampliar import ampliar
    from extraer_app import extraer

    with psycopg.connect(URL, autocommit=True) as c:
        c.execute("drop schema public cascade; create schema public")
        c.execute((RAIZ / "tests/fixture_supabase.sql").read_text(encoding="utf-8"))
    carpeta = tmp_path_factory.mktemp("datos")
    precios = carpeta / "precios.csv"
    precios.write_text("ID_Producto,Vigente_Desde,Precio_Unitario_HNL\n" + "".join(f"{i},2026-01-01,25\n" for i in range(1, 28)))
    extraer(URL, "2026-07-01", carpeta, precios)
    resumen = ampliar(carpeta, 500)
    return carpeta, resumen


def filas(carpeta, entidad):
    return [json.loads(x) for f in carpeta.glob(f"{entidad}/*/*.json") for x in f.read_text(encoding="utf-8").splitlines()]


def test_no_sale_ningun_dato_personal(datos):
    assert "SECRETO" not in "".join(f.read_text(encoding="utf-8") for f in datos[0].rglob("*.json"))


def test_lo_sintetico_queda_marcado_y_antes_de_lo_real(datos):
    pedidos = filas(datos[0], "pedidos")
    real = [p for p in pedidos if p["origen"] == "REAL"]
    sint = [p for p in pedidos if p["origen"] == "SINTETICO"]
    assert len(sint) == 500 and len({p["pedido_id"] for p in pedidos}) == len(pedidos)
    assert max(p["creado_en"][:10] for p in sint) < min(p["creado_en"][:10] for p in real)
    assert {p["cliente_id"] for p in sint} <= {p["cliente_id"] for p in real}


def test_precio_vigente_en_la_fecha(datos):
    carpeta = datos[0]
    dia = {p["pedido_id"]: p["creado_en"][:10] for p in filas(carpeta, "pedidos") if p["origen"] == "REAL"}
    uno = [(dia[d["pedido_id"]], d["precio_unitario"]) for d in filas(carpeta, "detalle") if d["producto_id"] == 1 and d["pedido_id"] in dia]
    assert {p for f, p in uno if f < "2026-08-01"} == {50} and {p for f, p in uno if f > "2026-08-01"} == {60}
    assert {d["precio_fuente"] for d in filas(carpeta, "detalle")} == {"REAL", "ESTIMADO", "SIN PRECIO"}


def test_pasa_por_todo_el_lakehouse(datos):
    from pyspark.sql import SparkSession
    from pyspark.sql import functions as F

    import transformaciones as t

    spark = (SparkSession.builder.master("local[2]").config("spark.sql.shuffle.partitions", 2)
             .config("spark.ui.enabled", False).config("spark.sql.session.timeZone", "UTC").getOrCreate())
    bronze = {e: spark.read.schema(q).json(str(datos[0] / e / "*")).withColumn("_ingestado_en", F.current_timestamp())
              for e, q in t.ESQUEMAS.items()}
    silver = {e: t.limpiar(e, d) for e, d in bronze.items()}
    fact = t.fact_ventas(silver["pedidos"], silver["detalle"], t.dim_cliente(bronze["clientes"]))
    assert not any(t.problemas_de_calidad(silver, fact).values())
    assert fact.where("departamento = 'SIN DATO'").count() == 0
    assert {r.origen for r in fact.select("origen").distinct().collect()} == {"REAL", "SINTETICO"}
