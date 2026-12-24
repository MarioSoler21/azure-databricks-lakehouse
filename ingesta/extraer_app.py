"""Saca los pedidos reales de la app B2B (Supabase) para el lakehouse.

Solo lee: la sesión se abre en modo solo lectura. Nunca selecciona código ni
propietario del cliente, RTN, dirección, token, notas ni vendedor. El cliente
queda como C<id>, un número que solo tiene sentido dentro de la app.

    export SUPABASE_DB_URL='postgresql://...'      # Connect -> Session pooler
    python3 ingesta/extraer_app.py --precios catalogo_precios_estimados.csv
"""
import argparse
import csv
import json
import os
import sys
from bisect import bisect_right
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

ZONA = "America/Tegucigalpa"
# to_jsonb(p)->>'estado' da null si la columna no existe, en vez de fallar.
CONSULTAS = {
    "clientes": """
        select 'C' || "ID_Cliente" as cliente_id, departamento from public."Clientes" """,
    "productos": """
        select "ID_Producto" as producto_id, "Nombre_Producto" as nombre,
               coalesce("Categoria", "Familia") as categoria, "Unidad_Medida" as unidad
        from public."Producto" """,
    "pedidos": f"""
        select p."ID_Pedido" as pedido_id, 'C' || p."ID_Cliente" as cliente_id,
               p."Fecha_Creacion" as creado_en, p."Fecha_Entrega" as fecha_entrega,
               p."Tipo_Pedido" as canal, to_jsonb(p)->>'estado' as estado,
               (p."Fecha_Creacion" at time zone '{ZONA}')::date as _dia
        from public."Pedido" p
        where (p."Fecha_Creacion" at time zone '{ZONA}')::date >= %(desde)s::date
        order by 1""",
    "detalle": f"""
        select d."ID_Pedido" as pedido_id, d."ID_Producto" as producto_id, d."Cantidad"::float8 as cantidad
        from public."Detalle_Pedido" d join public."Pedido" p using ("ID_Pedido")
        where (p."Fecha_Creacion" at time zone '{ZONA}')::date >= %(desde)s::date
        order by 1, 2""",
}


class Precios:
    """Precio vigente en una fecha: primero el real, si no hay el estimado."""

    def __init__(self, reales, estimados):
        self.tablas = [("REAL", self._indexar(reales)), ("ESTIMADO", self._indexar(estimados))]

    @staticmethod
    def _indexar(filas):
        tabla = defaultdict(list)
        for producto, desde, precio in filas:
            tabla[int(producto)].append((str(desde)[:10], float(precio)))
        return {k: sorted(v) for k, v in tabla.items()}

    def buscar(self, producto, dia):
        for fuente, tabla in self.tablas:
            if producto in tabla:
                historia = tabla[producto]
                i = bisect_right([d for d, _ in historia], str(dia)) - 1
                return historia[max(i, 0)][1], fuente
        return None, "SIN PRECIO"


def leer(conn, sql, params=None):
    with conn.cursor() as cur:
        cur.execute(sql, params)
        columnas = [c.name for c in cur.description]
        return [dict(zip(columnas, fila)) for fila in cur.fetchall()]


def guardar(salida: Path, entidad: str, lote: str, filas) -> None:
    destino = salida / entidad / lote
    destino.mkdir(parents=True, exist_ok=True)
    with open(destino / f"{entidad}.json", "w", encoding="utf-8") as f:
        for fila in filas:
            limpia = {k: v for k, v in fila.items() if not k.startswith("_")}
            f.write(json.dumps(limpia, ensure_ascii=False,
                               default=lambda v: v.isoformat() if hasattr(v, "isoformat") else str(v)) + "\n")


def extraer(url: str, desde: str, salida: Path, precios_csv: Path | None) -> dict:
    import psycopg

    estimados = []
    if precios_csv:
        with open(precios_csv, encoding="utf-8-sig") as f:
            estimados = [(r["ID_Producto"], r["Vigente_Desde"], r["Precio_Unitario_HNL"]) for r in csv.DictReader(f)]

    with psycopg.connect(url, connect_timeout=20, prepare_threshold=None) as conn:
        conn.read_only = True
        datos = {e: leer(conn, sql, {"desde": desde}) for e, sql in CONSULTAS.items()}
        reales = []
        if leer(conn, "select to_regclass('public.producto_precio') is not null as existe")[0]["existe"]:
            reales = [(r["ID_Producto"], r["vigente_desde"], r["precio_hnl"]) for r in leer(
                conn, 'select "ID_Producto", vigente_desde, precio_hnl from public.producto_precio')]
    if not datos["pedidos"]:
        sys.exit(f"No hay pedidos desde {desde}. Revisa la conexión y los permisos del usuario.")

    precios = Precios(reales, estimados)
    ahora = datetime.now(timezone.utc)
    dias = {p["pedido_id"]: p["_dia"] for p in datos["pedidos"]}
    for p in datos["productos"]:
        p["precio"] = precios.buscar(p["producto_id"], ahora.date())[0]
    for d in datos["detalle"]:
        d["precio_unitario"], d["precio_fuente"] = precios.buscar(d["producto_id"], dias[d["pedido_id"]])
    for p in datos["pedidos"]:
        p["origen"] = "REAL"

    # Cada corrida va en su propia carpeta: Auto Loader ignora archivos que ya leyó.
    lote = f"real_{ahora:%Y%m%dT%H%M%SZ}"
    for entidad, filas in datos.items():
        for fila in filas:
            fila["actualizado_en"] = ahora
        guardar(salida, entidad, lote, filas)
    return {e: len(f) for e, f in datos.items()}


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--desde", default="2026-07-01", help="primer día a sacar (YYYY-MM-DD)")
    ap.add_argument("--precios", type=Path, help="CSV de precios estimados, para productos sin precio real")
    ap.add_argument("--salida", type=Path, default=Path("datos"))
    a = ap.parse_args()
    url = os.environ.get("SUPABASE_DB_URL") or sys.exit("Falta la variable SUPABASE_DB_URL.")
    print(extraer(url, a.desde, a.salida, a.precios))
