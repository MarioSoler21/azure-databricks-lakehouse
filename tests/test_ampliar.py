import json
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ / "ingesta"))

from ampliar import ampliar  # noqa: E402
from extraer_app import guardar  # noqa: E402


def test_acepta_pedidos_reales_sin_fecha_de_entrega(tmp_path):
    pedidos = [{"pedido_id": i, "cliente_id": "C1", "creado_en": "2026-07-06T16:00:00+00:00", "fecha_entrega": entrega,
                "canal": "App", "estado": None, "origen": "REAL"} for i, entrega in ((1, None), (2, "2026-07-08"))]
    guardar(tmp_path, "pedidos", "real_1", pedidos)
    guardar(tmp_path, "detalle", "real_1", [{"pedido_id": i, "producto_id": 1, "cantidad": 2} for i in (1, 2)])
    ampliar(tmp_path, 30)
    texto = (tmp_path / "pedidos/sintetico/pedidos.json").read_text(encoding="utf-8")
    entregas = [json.loads(x)["fecha_entrega"] for x in texto.splitlines()]
    assert len(entregas) == 30 and None in entregas and any(entregas)
