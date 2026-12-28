"""Agrega pedidos sintéticos ANTES del primer pedido real, imitando el patrón real.

- Cada cliente aparece con la misma frecuencia que en los datos reales.
- La canasta sale de un pedido real de ese cliente, con cantidades variadas +/-25%.
- Respeta los días de la semana y el volumen diario.

Todo queda con origen = SINTETICO y con ids desde 900,000,001, así que nunca se
confunde con un pedido real.

    python3 ingesta/ampliar.py --pedidos 500
"""
import argparse
import json
import random
import sys
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

from extraer_app import guardar

PRIMER_ID = 900_000_001
HONDURAS = timezone(timedelta(hours=-6))


def leer_lote(salida: Path, entidad: str) -> list[dict]:
    lotes = sorted((salida / entidad).glob("real_*"))
    if not lotes:
        sys.exit("Primero corre extraer_app.py: no hay datos reales que imitar.")
    with open(lotes[-1] / f"{entidad}.json", encoding="utf-8") as f:
        return [json.loads(x) for x in f]


def ampliar(salida: Path, cuantos: int, semilla: int = 42) -> dict:
    rnd = random.Random(semilla)
    canastas = defaultdict(list)
    for linea in leer_lote(salida, "detalle"):
        canastas[linea["pedido_id"]].append(linea)
    reales = [p for p in leer_lote(salida, "pedidos") if p["pedido_id"] in canastas]
    for p in reales:
        p["_dt"] = datetime.fromisoformat(p["creado_en"]).astimezone(HONDURAS)

    por_dia = Counter(p["_dt"].date() for p in reales)
    volumen = defaultdict(list)  # día de la semana -> pedidos por día observados
    for dia, n in por_dia.items():
        volumen[dia.weekday()].append(n)

    pedidos, detalle = [], []
    dia = min(por_dia)
    while len(pedidos) < cuantos:
        dia -= timedelta(days=1)
        if dia.weekday() not in volumen:
            continue
        for _ in range(min(rnd.choice(volumen[dia.weekday()]), cuantos - len(pedidos))):
            base = rnd.choice(reales)  # al azar entre pedidos = respeta la frecuencia de cada cliente
            creado = base["_dt"].replace(year=dia.year, month=dia.month, day=dia.day)
            nuevo = PRIMER_ID + len(pedidos)
            entrega = None
            if base["fecha_entrega"]:  # hay pedidos reales sin fecha de entrega
                entrega = dia + (datetime.fromisoformat(base["fecha_entrega"]).date() - base["_dt"].date())
            pedidos.append({"pedido_id": nuevo, "cliente_id": base["cliente_id"], "creado_en": creado,
                            "fecha_entrega": entrega, "canal": base["canal"], "estado": base["estado"],
                            "origen": "SINTETICO"})
            for linea in canastas[base["pedido_id"]]:
                detalle.append({**linea, "pedido_id": nuevo,
                                "cantidad": max(1, round(linea["cantidad"] * rnd.uniform(0.75, 1.25)))})
    ahora = datetime.now(timezone.utc)
    for fila in pedidos + detalle:
        fila["actualizado_en"] = ahora
    # Siempre la misma carpeta: repetir el comando reemplaza el lote local, no lo duplica.
    guardar(salida, "pedidos", "sintetico", pedidos)
    guardar(salida, "detalle", "sintetico", detalle)
    return {"reales": len(reales), "sinteticos": len(pedidos), "lineas": len(detalle), "desde": str(dia)}


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--pedidos", type=int, default=500)
    ap.add_argument("--salida", type=Path, default=Path("datos"))
    a = ap.parse_args()
    print(ampliar(a.salida, a.pedidos))
