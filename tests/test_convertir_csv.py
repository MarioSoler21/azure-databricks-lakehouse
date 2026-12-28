import json
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ / "ingesta"))

from convertir_csv import convertir  # noqa: E402

COLUMNAS = "ID_Pedido,Fecha_Creacion,Fecha_Entrega,Tipo_Pedido,Estado,Cliente,Propietario,Departamento,Vendedor,ID_Producto,Producto,Unidad_Medida,Cantidad,Notas\n"


def test_quita_datos_personales_y_marca_el_origen(tmp_path):
    fila = '{},{},,Manual,,SECRETO tienda,SECRETO dueño,{},SECRETO vendedor,1,Pollo,LIBRA,2,"SECRETO\nnota"\n'
    (tmp_path / "r.csv").write_text(COLUMNAS + fila.format(1, "2026-07-06", " Cortes"), encoding="utf-8-sig")
    (tmp_path / "s.csv").write_text(COLUMNAS + fila.format(9, "2026-01-05", "YORO"), encoding="utf-8")
    (tmp_path / "p.csv").write_text("ID_Producto,Producto,Categoria,Unidad_Medida,Vigente_Desde,Precio_Unitario_HNL\n"
                                    "1,Pollo,POLLO,LIBRA,2026-01-01,40\n1,Pollo,POLLO,LIBRA,2026-07-01,50\n", encoding="utf-8")
    salida = tmp_path / "datos"
    convertir(tmp_path / "p.csv", {"REAL": tmp_path / "r.csv", "SINTETICO": tmp_path / "s.csv"}, salida, b"clave")
    texto = {e: "".join(f.read_text(encoding="utf-8") for f in salida.glob(f"{e}/*/*.json")) for e in ("clientes", "pedidos", "detalle", "productos")}
    assert "SECRETO" not in "".join(texto.values())
    filas = {e: [json.loads(x) for x in t.splitlines()] for e, t in texto.items()}
    assert {p["pedido_id"]: p["origen"] for p in filas["pedidos"]} == {1: "REAL", 9: "SINTETICO"}
    assert [c["departamento"] for c in filas["clientes"]] == [" Cortes"]  # mismo cliente: manda el real
    assert {d["pedido_id"]: d["precio_unitario"] for d in filas["detalle"]} == {1: 50.0, 9: 40.0}
