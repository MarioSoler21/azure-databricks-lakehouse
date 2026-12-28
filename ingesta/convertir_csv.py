"""Convierte los CSV de pedidos al formato de landing, sin datos personales.

Se corre en la laptop, ANTES de subir nada. Nunca escribe nombre del cliente,
propietario, vendedor ni notas. El cliente queda como un código que solo se puede
relacionar con su nombre usando la clave de .clave_clientes, que no sale de la laptop.

    python ingesta/convertir_csv.py --precios catalogo.csv --reales pedidos_reales.csv \
        --sinteticos pedidos_sinteticos.csv
"""
import argparse
import csv
import hashlib
import hmac
import secrets
import sys
from datetime import date, datetime, timezone
from pathlib import Path

from extraer_app import Precios, guardar

RAIZ = Path(__file__).resolve().parents[1]


def leer_csv(ruta: Path) -> list[dict]:
    with open(ruta, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def leer_clave(ruta: Path) -> bytes:
    """La misma clave siempre: así un cliente conserva su código entre cargas."""
    if not ruta.exists():
        ruta.write_text(secrets.token_hex(32), encoding="ascii")
    return ruta.read_text(encoding="ascii").strip().encode()


def codigo(clave: bytes, cliente: str) -> str:
    limpio = " ".join(cliente.upper().split())
    return "C" + hmac.new(clave, limpio.encode(), hashlib.sha256).hexdigest()[:12]


def convertir(precios_csv: Path, lotes: dict[str, Path], salida: Path, clave: bytes) -> dict:
    """lotes: {'REAL': csv, 'SINTETICO': csv}. Si un cliente está en los dos, manda el real."""
    if any((salida / e).exists() for e in ("clientes", "productos", "pedidos", "detalle")):
        sys.exit(f"{salida} ya tiene datos. Usa otra carpeta para no mezclar cargas.")
    catalogo = leer_csv(precios_csv)
    precios = Precios([], [(r["ID_Producto"], r["Vigente_Desde"], r["Precio_Unitario_HNL"]) for r in catalogo])
    ahora = datetime.now(timezone.utc)
    productos = {}
    for r in catalogo:
        pid = int(r["ID_Producto"])
        productos[pid] = {"producto_id": pid, "nombre": r["Producto"], "categoria": r["Categoria"],
                          "unidad": r["Unidad_Medida"], "precio": precios.buscar(pid, date.today())[0]}
    clientes, totales = {}, {}
    for origen in ("REAL", "SINTETICO"):
        if not lotes.get(origen):
            continue
        pedidos, detalle = {}, []
        for r in leer_csv(lotes[origen]):
            pedido, producto, cliente = int(r["ID_Pedido"]), int(r["ID_Producto"]), codigo(clave, r["Cliente"])
            dia = r["Fecha_Creacion"][:10]
            clientes.setdefault(cliente, {"cliente_id": cliente, "departamento": r["Departamento"] or None})
            # El CSV solo trae el día; el mediodía de Honduras evita que cambie de fecha en UTC.
            pedidos[pedido] = {"pedido_id": pedido, "cliente_id": cliente, "creado_en": f"{dia}T12:00:00-06:00",
                               "fecha_entrega": r["Fecha_Entrega"][:10] or None, "canal": r["Tipo_Pedido"],
                               "estado": r["Estado"] or None, "origen": origen}
            precio, fuente = precios.buscar(producto, dia)
            detalle.append({"pedido_id": pedido, "producto_id": producto, "cantidad": float(r["Cantidad"]),
                            "precio_unitario": precio, "precio_fuente": fuente})
        for entidad, filas in (("pedidos", list(pedidos.values())), ("detalle", detalle)):
            guardar(salida, entidad, f"csv_{origen.lower()}", [{**x, "actualizado_en": ahora} for x in filas])
            totales[f"{entidad}_{origen}"] = len(filas)
    for entidad, filas in (("clientes", clientes), ("productos", productos)):
        guardar(salida, entidad, "csv", [{**x, "actualizado_en": ahora} for x in filas.values()])
        totales[entidad] = len(filas)
    return totales


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--precios", type=Path, required=True)
    ap.add_argument("--reales", type=Path, required=True)
    ap.add_argument("--sinteticos", type=Path)
    ap.add_argument("--salida", type=Path, default=Path("datos"))
    a = ap.parse_args()
    print(convertir(a.precios, {"REAL": a.reales, "SINTETICO": a.sinteticos}, a.salida, leer_clave(RAIZ / ".clave_clientes")))
