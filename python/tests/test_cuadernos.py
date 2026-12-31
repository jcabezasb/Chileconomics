"""Los cuadernos del laboratorio (cuadernos/) corren, y sus soluciones llegan a los mismos números que el sitio."""

import json
import re
from pathlib import Path

import pytest

pytest.importorskip("matplotlib").use("Agg")

RAIZ = Path(__file__).resolve().parents[2]
CUADERNOS = sorted((RAIZ / "cuadernos").glob("*.ipynb"))
VERSION = re.search(r"^statsmodels==\S+", (RAIZ / "requirements-modelos.txt").read_text(encoding="utf-8"), re.M).group()


def _celdas(ruta):
    return [(c["cell_type"], "".join(c["source"])) for c in json.loads(ruta.read_text(encoding="utf-8"))["cells"]]


def _solucion(ruta):
    return ruta.parent / "soluciones" / ruta.name


def _correr(ruta, monkeypatch, capsys, datos=RAIZ / "public" / "data" / "gold"):
    """Lo que imprime el cuaderno con los datos de la carpeta `datos` (sin instalar nada ni usar la red)."""
    monkeypatch.setenv("CHILECONOMICS_DATOS", str(datos))
    import matplotlib.pyplot as plt
    monkeypatch.setattr(plt, "show", lambda: plt.close("all"))
    espacio = {}
    for tipo, texto in _celdas(ruta):
        if tipo == "code" and not texto.startswith("%"):
            exec(compile(texto, ruta.name, "exec"), espacio)  # noqa: S102
    return capsys.readouterr().out


def test_estan_los_dos_cuadernos():
    assert [c.name for c in CUADERNOS] == ["01-mirar.ipynb", "02-elegir.ipynb"]


@pytest.mark.parametrize("cuaderno", CUADERNOS, ids=lambda c: c.stem)
def test_la_solucion_coincide_con_el_laboratorio(cuaderno, monkeypatch, capsys):
    salida = _correr(_solucion(cuaderno), monkeypatch, capsys)
    assert "falta completar" not in salida
    assert "NO coincide" not in salida, salida
    assert salida.count(": coincide") >= 7


def test_un_modelo_que_no_convergio_en_el_laboratorio_no_detiene_el_cuaderno(tmp_path, monkeypatch, capsys):
    gold = RAIZ / "public" / "data" / "gold"
    laboratorio = json.loads((gold / "modelos/laboratorio/inflacion.json").read_text(encoding="utf-8"))
    laboratorio["candidatos"] = [{"orden": c["orden"], "convergio": False} if c["orden"][::2] == [3, 3] else c
                                 for c in laboratorio["candidatos"]]
    (tmp_path / "modelos/laboratorio").mkdir(parents=True)
    (tmp_path / "modelos/laboratorio/inflacion.json").write_text(json.dumps(laboratorio), encoding="utf-8")
    (tmp_path / "series").symlink_to(gold / "series")
    salida = _correr(_solucion(CUADERNOS[1]), monkeypatch, capsys, tmp_path)
    assert "NO coincide" not in salida, salida


@pytest.mark.parametrize("cuaderno", CUADERNOS, ids=lambda c: c.stem)
def test_el_cuaderno_sin_completar_corre_entero_y_dice_lo_que_falta(cuaderno, monkeypatch, capsys):
    salida = _correr(cuaderno, monkeypatch, capsys)
    assert salida.count("falta completar") >= 7
    assert "coincide" not in salida


@pytest.mark.parametrize("cuaderno", CUADERNOS, ids=lambda c: c.stem)
def test_cuaderno_y_solucion_solo_difieren_en_lo_que_hay_que_completar(cuaderno):
    celdas, resueltas = _celdas(cuaderno), _celdas(_solucion(cuaderno))
    assert len(celdas) == len(resueltas)
    distintas = [celda for celda, resuelta in zip(celdas, resueltas, strict=True) if celda != resuelta]
    assert distintas
    assert all("# COMPLETAR" in texto for _, texto in distintas)
    assert ("code", f"%pip install -q {VERSION}") in celdas
