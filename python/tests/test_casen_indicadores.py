"""Pruebas de los indicadores de desigualdad de la CASEN (python/casen/indicadores.py) y su gold.

Usan una CASEN inventada de pocos hogares: los parquet reales (release casen-data) los valida contra las
cifras oficiales el flujo casen.yml."""

import sys
from pathlib import Path

import pandas as pd
import pytest

import construir_gold
from config import cargar
from lago import silver

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "casen"))
import indicadores  # noqa: E402

CFG = cargar("casen")["indicadores"]


def casen_inventada():
    """10 hogares de 2 personas, uno por decil: el del decil d gana 100·d de trabajo y 10 de subsidios. Cada
    hogar tiene además un servicio doméstico puertas adentro (nucleo 0), que no debe contar."""
    filas = []
    for d in range(1, 11):
        base = {"folio": d, "expr": 1.0, "dau": float(d), "ytrabajocorh": 100.0 * d, "yautcorh": 100.0 * d,
                "ysubh": 10.0, "ymonecorh": 100.0 * d + 10}
        filas.append({**base, "pco1": 1, "nucleo": 1})
        filas.append({**base, "pco1": 2, "nucleo": 1})
        filas.append({**base, "pco1": 14, "nucleo": 0, "ytrabajocorh": 999.0})
    return pd.DataFrame(filas)


def valor(registros, indicador, ingreso, decil=None):
    return next(r["valor"] for r in registros
                if (r["indicador"], r["ingreso"], r["decil"]) == (indicador, ingreso, decil))


def test_household_level_indicators_with_autonomous_income_deciles():
    registros = indicadores.calcular_edicion(casen_inventada(), 2024, CFG)
    assert valor(registros, "indice_10_10", "trabajo") == 10  # 1.000 / 100: un hogar por decil, sin duplicar
    assert valor(registros, "indice_10_40", "autonomo") == 1  # 1.000 / (100 + 200 + 300 + 400)
    assert round(valor(registros, "participacion", "subsidios", 1), 6) == 10  # 10 de 100 en subsidios
    assert valor(registros, "gini", "monetario") < valor(registros, "gini", "autonomo")  # los subsidios igualan
    # Los subsidios no tienen Gini ni índices, solo su reparto por decil.
    assert {r["indicador"] for r in registros if r["ingreso"] == "subsidios"} == {"participacion"}


def test_official_figures_must_match_after_rounding():
    oficiales = {"anios": [2024], "decimales": {"gini": 3, "indice_10_10": 1, "indice_20_20": 1, "indice_10_40": 1,
                                                 "participacion": 1},
                 "gini": {"trabajo": [0.470]}, "indice_10_10": {}, "indice_20_20": {}, "indice_10_40": {},
                 "participacion": {"trabajo": {2024: [0.4] + [11.0] * 9}}}
    registros = ([{"anio": 2024, "ingreso": "trabajo", "indicador": "gini", "decil": None, "valor": 0.469797}]
                 + [{"anio": 2024, "ingreso": "trabajo", "indicador": "participacion", "decil": d,
                     "valor": 0.43 if d == 1 else 11.04} for d in range(1, 11)])
    distintas, total = indicadores.diferencias_con_oficiales(registros, oficiales)
    assert (distintas, total) == ([], 11)
    registros[0]["valor"] = 0.4706  # redondea a 0,471: no calza
    assert indicadores.diferencias_con_oficiales(registros, oficiales)[0] == [
        ("gini", "trabajo", 2024, None, 0.4706, 0.470)]


def test_missing_parquet_explains_how_to_download_it(tmp_path):
    with pytest.raises(FileNotFoundError, match="gh release download casen-data"):
        indicadores.calcular(tmp_path, {**CFG, "ediciones": [2024]})


def test_gold_inequality_from_silver(lago):
    registros = (indicadores.calcular_edicion(casen_inventada(), 2022, CFG)
                 + indicadores.calcular_edicion(casen_inventada(), 2024, CFG))
    silver.escribir("casen", "desigualdad.json", {"clave": "casen_desigualdad", "fuente": "CASEN",
                                                  "columnas": indicadores.COLUMNAS, "registros": registros})
    gold = construir_gold.gold_desigualdad()
    assert gold["anios"] == [2022, 2024]
    assert set(gold["indicadores"]["gini"]) == {"trabajo", "autonomo", "monetario"}  # sin subsidios
    assert gold["indicadores"]["indice_10_10"]["trabajo"] == [10, 10]
    assert len(gold["participacion"]["subsidios"]["2024"]) == 10
    assert gold["reduccion_gini_subsidios"][0] > 0


def test_gold_inequality_without_silver_keeps_the_previous_file(lago):
    assert construir_gold.gold_desigualdad() is None
