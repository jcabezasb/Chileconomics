"""Pruebas del recorte de la CASEN (python/casen/extraer.py).

Necesitan pyreadstat (requirements-casen.txt); si no está, se saltan.
"""

import sys
import zipfile
from pathlib import Path

import pandas as pd
import pytest

pyreadstat = pytest.importorskip("pyreadstat")
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "casen"))
import extraer  # noqa: E402


def escribir_dta(ruta, **columnas):
    pyreadstat.write_dta(pd.DataFrame(columnas), str(ruta))


def test_recortar_usa_el_primer_alias_que_existe_y_anota_los_faltantes(tmp_path):
    dta = tmp_path / "casen_2006.dta"
    escribir_dta(dta, folio=[1.0, 1.0], o=[1.0, 2.0], expr=[10.0, 10.0], otra=[5.0, 6.0])
    columnas = {"folio": ["folio"], "id_persona": ["id_persona", "o"], "expr": ["expr"], "varunit": ["varunit"]}

    tabla, faltantes, origen = extraer.recortar(dta, columnas)

    assert list(tabla.columns) == ["folio", "id_persona", "expr"]
    assert tabla["id_persona"].tolist() == [1.0, 2.0]
    assert faltantes == ["varunit"]
    assert origen == {"folio": "folio", "id_persona": "o", "expr": "expr"}


def test_recortar_no_distingue_mayusculas(tmp_path):
    # Algunas bases traen los nombres en mayúsculas (FOLIO) y un alias se puede escribir de cualquier forma.
    dta = tmp_path / "casen_1990.dta"
    escribir_dta(dta, FOLIO=[1.0], expr=[10.0])

    tabla, faltantes, origen = extraer.recortar(dta, {"folio": ["folio"], "expr": ["EXPR"]})

    assert list(tabla.columns) == ["folio", "expr"] and faltantes == []
    assert origen == {"folio": "FOLIO", "expr": "expr"}


def test_ruta_dta_ignora_las_copias_ocultas_de_mac(tmp_path):
    dta = tmp_path / "casen_2006.dta"
    escribir_dta(dta, folio=[1.0])
    comprimido = tmp_path / "casen_2006.dta.zip"
    with zipfile.ZipFile(comprimido, "w") as z:
        z.write(dta, "casen_2006.dta")
        z.writestr("__MACOSX/._casen_2006.dta", b"basura")
    dta.unlink()

    assert extraer.ruta_dta(comprimido) == tmp_path / "casen_2006.dta"
    assert (tmp_path / "casen_2006.dta").exists()


def test_ruta_dta_descomprime_de_nuevo_si_quedo_a_medias(tmp_path):
    comprimido = tmp_path / "casen_2006.dta.zip"
    with zipfile.ZipFile(comprimido, "w") as z:
        z.writestr("casen_2006.dta", b"x" * 1000)
    (tmp_path / "casen_2006.dta").write_bytes(b"x" * 10)  # la corrida anterior se interrumpió
    assert extraer.ruta_dta(comprimido).stat().st_size == 1000
