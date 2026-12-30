"""Pruebas del importador del Banco Mundial (python/import_banco_mundial.py) y de su gold."""

import json

import pytest

import construir_gold
import import_banco_mundial as bm
from lago import silver


def respuesta(filas, paginas=1):
    return json.dumps([{"page": 1, "pages": paginas, "total": len(filas)}, filas]).encode()


def fila(pais, anio, valor):
    return {"countryiso3code": pais, "date": str(anio), "value": valor, "country": {"id": pais[:2]}}


PAISES = respuesta([
    {"id": "CHL", "name": "Chile", "region": {"id": "LCN", "value": "América Latina y el Caribe "},
     "incomeLevel": {"value": "Ingreso alto"}},
    {"id": "URY", "name": "Uruguay", "region": {"id": "LCN", "value": "América Latina y el Caribe "},
     "incomeLevel": {"value": "Ingreso alto"}},
    {"id": "LCN", "name": "América Latina y el Caribe ", "region": {"id": "NA", "value": "Agregados"},
     "incomeLevel": {"value": "Agregados"}},
])


def test_countries_in_spanish_with_aggregates_marked():
    paises = {p["pais"]: p for p in bm.leer_paises(PAISES)}
    assert paises["CHL"] == {"pais": "CHL", "nombre": "Chile", "region": "América Latina y el Caribe",
                             "nivel_ingreso": "Ingreso alto", "agregado": False}
    assert paises["LCN"]["agregado"] and paises["LCN"]["region"] is None


def test_indicator_keeps_only_years_with_data():
    registros = bm.leer_indicador(respuesta([fila("CHL", 2024, 43.0), fila("CHL", 2023, None),
                                             fila("URY", 2024, 40.61234567), fila("", 2024, 1)]))
    assert registros == [{"pais": "CHL", "anio": 2024, "valor": 43.0}, {"pais": "URY", "anio": 2024, "valor": 40.6123}]


def test_api_errors_and_incomplete_responses_are_rejected():
    with pytest.raises(bm.RespuestaIncompleta, match="páginas"):
        bm.filas(respuesta([fila("CHL", 2024, 1)], paginas=2))
    with pytest.raises(bm.RespuestaIncompleta, match="no entregó datos"):
        bm.filas(json.dumps([{"message": [{"id": "120", "value": "Invalid value"}]}]).encode())


def test_empty_or_partial_responses_are_rejected():
    vacia = b'[{"page":0,"pages":0,"per_page":0,"total":0,"sourceid":null,"lastupdated":null},null]'  # respuesta real
    parcial = json.dumps([{"pages": 1, "total": 17556}, [fila("CHL", 2024, 1)]]).encode()
    for contenido in (vacia, parcial):
        with pytest.raises(bm.RespuestaIncompleta, match="filas"):
            bm.filas(contenido)


def test_a_response_with_a_year_per_country_does_not_erase_the_history(lago, monkeypatch):
    # Lo que pasó con la inflación el 30 de diciembre de 2026: llegó solo el último año de cada país.
    completa = respuesta([fila(pais, anio, 3.0) for pais in ("CHL", "URY") for anio in range(1960, 2026)])
    recortada = respuesta([fila("CHL", 2025, 3.0), fila("URY", 2025, 3.0)])
    monkeypatch.setattr(bm, "INDICADORES", {"mundo_inflacion": {"codigo": "X", "unidad": "%"}})
    for contenido, codigo in ((completa, 0), (recortada, 1), (completa, 0)):
        monkeypatch.setattr(bm, "bajar", lambda url, contenido=contenido: PAISES if "/es/country" in url else contenido)
        assert bm.main() == codigo
        assert len(silver.leer_registros("banco_mundial", "mundo_inflacion.json")) == 132


def test_silver_and_gold_with_chile_ranking(lago, monkeypatch):
    bronze = {"paises": PAISES,
              "mundo_gini": respuesta([fila("CHL", 2022, 43.2), fila("URY", 2022, 40.6), fila("LCN", 2022, 50.0),
                                       fila("CHL", 2024, 43.0)])}
    monkeypatch.setattr(bm, "_ultima", bronze.get)
    assert bm.construir_silver() == ["paises", "mundo_gini"]
    silver.guardar_estado("banco_mundial", {"fuente": "Banco Mundial", "checked_at": "2026-12-22"})

    gold = construir_gold.gold_mundo()
    gini = gold["mundo_gini.json"]
    assert gini["anios"] == [2022, 2023, 2024]
    assert gini["valores"]["CHL"] == [43.2, None, 43.0]
    # El agregado de América Latina (50) no cuenta en el ranking: Chile es 1.º de 2 en 2022 y de 1 en 2024.
    assert gini["ranking_chile"] == [{"anio": 2022, "posicion": 1, "de": 2}, {"anio": 2024, "posicion": 1, "de": 1}]
    assert gold["paises.json"]["checked_at"] == "2026-12-22"


def test_gold_without_silver_keeps_the_previous_files(lago):
    assert construir_gold.gold_mundo() == {}
