"""Genera pedidos B2B sintéticos, con errores a propósito, en JSON Lines.

Solo usa la librería estándar, así que corre directo en Azure Cloud Shell:
    python3 ingesta/generar_demo.py --dias 180

Ningún cliente, producto ni precio es real.
"""
import argparse
import json
import random
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

DEPTOS = ["Cortés", "Atlántida", "Yoro", "Francisco Morazán", "Copán"]
SUCIOS = {"Cortés": [" Cortes", "CORTES", "cortés "], "Atlántida": ["Atlantida"], "Copán": ["COPAN "]}
CATEGORIAS = {"Pollo": 45, "Cerdo": 70, "Res": 110, "Embutidos": 60, "Congelados": 55}


def escribir(carpeta: Path, entidad: str, dia: date, filas: list[dict]) -> None:
    if not filas:
        return
    destino = carpeta / entidad / str(dia)
    destino.mkdir(parents=True, exist_ok=True)
    with open(destino / f"{entidad}.json", "w", encoding="utf-8") as f:
        f.writelines(json.dumps(x, ensure_ascii=False) + "\n" for x in filas)


def generar(salida: Path, inicio: date, dias: int, semilla: int = 7) -> dict:
    rnd = random.Random(semilla)
    productos = [
        {"producto_id": i, "nombre": f"{cat} demo {i:03d}", "categoria": cat, "unidad": "LIBRA",
         "precio": round(base * rnd.uniform(0.7, 1.4), 2)}
        for i, (cat, base) in enumerate((c for c in CATEGORIAS.items() for _ in range(12)), 1)
    ]
    clientes = [
        {"cliente_id": f"C{i:03d}", "departamento": rnd.choice(DEPTOS),
         "cada": rnd.choice([3, 5, 7, 14]), "habituales": rnd.sample(productos, 10),
         "baja": inicio + timedelta(days=rnd.randint(dias // 2, dias)) if rnd.random() < 0.15 else None}
        for i in range(1, 81)
    ]
    pedido_id = 1000
    totales = {"pedidos": 0, "detalle": 0}
    for n in range(dias):
        dia = inicio + timedelta(days=n)
        ts = datetime(dia.year, dia.month, dia.day, 14, tzinfo=timezone.utc).isoformat()
        novedades = clientes if n == 0 else []
        if n and n % 45 == 0:  # algunos clientes se mudan: alimenta el historial (SCD2)
            novedades = rnd.sample(clientes, 3)
            for c in novedades:
                c["departamento"] = rnd.choice([d for d in DEPTOS if d != c["departamento"]])
        escribir(salida, "clientes", dia, [
            {"cliente_id": c["cliente_id"], "actualizado_en": ts,
             "departamento": rnd.choice(SUCIOS.get(c["departamento"], [c["departamento"]]) + [c["departamento"]])}
            for c in novedades])
        if n == 0:
            escribir(salida, "productos", dia, [{**p, "actualizado_en": ts} for p in productos])

        pedidos, detalle = [], []
        for c in clientes:
            if (c["baja"] and dia >= c["baja"]) or dia.weekday() == 6 or rnd.random() > 1 / c["cada"]:
                continue
            pedido_id += 1
            pedidos.append({
                "pedido_id": pedido_id, "cliente_id": c["cliente_id"], "creado_en": ts,
                "fecha_entrega": str(dia + timedelta(days=rnd.randint(1, 3))),
                "canal": rnd.choice(["App", "App", "Manual"]),
                "estado": None if rnd.random() < 0.1 else rnd.choice(["entregado", "ENTREGADO ", "anulado"] + ["entregado"] * 12),
                "origen": "SINTETICO", "actualizado_en": ts})
            for p in rnd.sample(c["habituales"], rnd.randint(1, 6)):
                detalle.append({"pedido_id": pedido_id, "producto_id": p["producto_id"],
                                "cantidad": rnd.randint(1, 40), "precio_unitario": p["precio"], "precio_fuente": "ESTIMADO", "actualizado_en": ts})
        if pedidos and rnd.random() < 0.2:  # la app reenvía el mismo pedido
            pedidos.append(dict(pedidos[-1]))
        escribir(salida, "pedidos", dia, pedidos)
        escribir(salida, "detalle", dia, detalle)
        totales["pedidos"] += len(pedidos)
        totales["detalle"] += len(detalle)
    return totales


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--dias", type=int, default=180)
    ap.add_argument("--inicio", type=date.fromisoformat, default=date(2026, 6, 1))
    ap.add_argument("--salida", type=Path, default=Path("datos"))
    a = ap.parse_args()
    print(generar(a.salida, a.inicio, a.dias))
