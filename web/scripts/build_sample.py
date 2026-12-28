"""Builds web/public/sample.json: the free sample shown by the report site.

Every row is synthetic. The numbers go through the same functions as the real
lakehouse (databricks/transformaciones.py), so the sample behaves like the product.

    python web/scripts/build_sample.py
"""
import json
import os
import sys
import tempfile
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / "databricks"), str(ROOT / "ingesta")]
os.environ.setdefault("PYSPARK_PYTHON", sys.executable)

from pyspark.sql import SparkSession  # noqa: E402
from pyspark.sql import functions as F  # noqa: E402

import transformaciones as t  # noqa: E402
from generar_demo import generar  # noqa: E402

START, DAYS = date(2026, 6, 1), 180
REGIONS = {"CORTES": "Cortés", "ATLANTIDA": "Atlántida", "YORO": "Yoro", "FRANCISCO MORAZAN": "Francisco Morazán", "COPAN": "Copán"}
CATEGORIES = {"Pollo": "Chicken", "Cerdo": "Pork", "Res": "Beef", "Embutidos": "Deli", "Congelados": "Frozen"}
NAMES = {
    "Pollo": ["Whole chicken", "Chicken breast", "Chicken thighs", "Chicken wings", "Drumsticks", "Chicken tenders",
              "Ground chicken", "Chicken livers", "Leg quarters", "Boneless thighs", "Chicken nuggets", "Marinated chicken"],
    "Cerdo": ["Pork chops", "Pork loin", "Pork ribs", "Pork shoulder", "Ground pork", "Pork belly",
              "Pork leg", "Smoked chops", "Pork tenderloin", "Pork hocks", "Pork cutlets", "Diced pork"],
    "Res": ["Ground beef", "Beef sirloin", "Beef ribs", "Flank steak", "Skirt steak", "Beef brisket",
            "Stew beef", "Ribeye", "Beef shank", "Round steak", "Beef patties", "Tenderloin"],
    "Embutidos": ["Smoked sausage", "Hot dogs", "Bologna", "Cooked ham", "Salami", "Chorizo",
                  "Turkey ham", "Mortadella", "Bacon", "Breakfast sausage", "Pepperoni", "Cocktail sausages"],
    "Congelados": ["French fries", "Potato wedges", "Mixed vegetables", "Sweet corn", "Green peas", "Broccoli florets",
                   "Onion rings", "Hash browns", "Yuca fries", "Plantain slices", "Frozen carrots", "Spring rolls"],
}


def main() -> None:
    spark = (SparkSession.builder.master("local[2]").config("spark.sql.shuffle.partitions", 2)
             .config("spark.ui.enabled", False).config("spark.sql.session.timeZone", "UTC").getOrCreate())
    with tempfile.TemporaryDirectory() as tmp:
        generar(Path(tmp) / "days", START, DAYS)
        bronze = {}
        for entity, schema in t.ESQUEMAS.items():
            merged = Path(tmp) / f"{entity}.json"  # one file per table reads much faster than 180
            merged.write_text("".join(f.read_text(encoding="utf-8") for f in sorted((Path(tmp) / "days" / entity).rglob("*.json"))), encoding="utf-8")
            bronze[entity] = spark.read.schema(schema).json(merged.as_posix()).withColumn("_ingestado_en", F.current_timestamp()).cache()
            bronze[entity].count()
        silver = {e: t.limpiar(e, df).cache() for e, df in bronze.items()}
        dim = t.dim_cliente(bronze["clientes"]).cache()
        fact = t.fact_ventas(silver["pedidos"], silver["detalle"], dim).cache()
        problems = {k: v for k, v in t.problemas_de_calidad(silver, fact).items() if v}
        if problems:
            raise SystemExit(f"Quality checks failed: {problems}")
        products = sorted(silver["productos"].collect(), key=lambda r: r.producto_id)
        sales = fact.orderBy("fecha", "pedido_id", "producto_id").collect()
        risk = t.clientes_en_riesgo(fact).orderBy("cliente_id").collect()
        home = {r.cliente_id: r.departamento for r in silver["clientes"].collect()}
        spark.stop()

    regions, customers = sorted(REGIONS), sorted(home)
    seen, items, kinds = {}, [], []
    for p in products:
        category = next(c for c in NAMES if p.nombre.startswith(c))
        items.append(NAMES[category][seen.setdefault(category, 0)])
        kinds.append(list(NAMES).index(category))
        seen[category] += 1
    ri, ci, pi = ({v: i for i, v in enumerate(x)} for x in (regions, customers, [p.producto_id for p in products]))
    if {r.origen for r in sales} != {"SINTETICO"}:
        raise SystemExit("The sample may only contain synthetic rows.")
    out = {
        "sample": True, "currency": "HNL", "start": str(START),
        "regions": [REGIONS[r] for r in regions], "products": items, "customers": customers,
        "categories": list(CATEGORIES.values()), "productCategory": kinds,
        # order, day since start, customer, region, product, quantity, revenue
        "sales": [[r.pedido_id, (r.fecha - START).days, ci[r.cliente_id], ri[r.departamento], pi[r.producto_id],
                   int(r.cantidad), r.venta] for r in sales],
        "risk": [{"customer": ci[r.cliente_id], "region": ri[home[r.cliente_id]], "lastOrder": str(r.ultima_compra),
                  "usualGap": r.intervalo_normal, "daysSince": r.dias_sin_comprar,
                  "level": {"ALTO": "High", "MEDIO": "Medium", "BAJO": "Low"}[r.riesgo]} for r in risk],
    }
    target = ROOT / "web" / "public" / "sample.json"
    target.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(len(sales), "lines", len({r.pedido_id for r in sales}), "orders", round(sum(r.venta for r in sales), 2), f"{target.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
