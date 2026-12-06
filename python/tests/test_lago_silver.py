"""Pruebas de las dos formas de silver: serie y tabla."""

import pytest

from lago import silver


def test_serie_y_tabla(lago):
    silver.escribir_serie("x", "dolar", [{"date": "2026-01-02", "value": 900.0}], {"unidad": "pesos", "nota": None})
    assert silver.leer("x", "dolar.json") == {"clave": "dolar", "unidad": "pesos",
                                              "datos": [{"date": "2026-01-02", "value": 900.0}]}
    silver.escribir_tabla("x", "t.json", "t", ["pais", "anio", "valor"], [{"pais": "Chile", "anio": 2025, "valor": 1}])
    assert silver.leer_registros("x", "t.json") == [{"pais": "Chile", "anio": 2025, "valor": 1}]
    assert silver.leer_registros("x", "no_existe.json") is None


def test_tabla_rechaza_registros_con_otras_columnas(lago):
    with pytest.raises(ValueError, match="columnas"):
        silver.escribir_tabla("x", "t.json", "t", ["pais", "valor"], [{"valor": 1, "pais": "Chile"}])
    assert silver.leer("x", "t.json") is None
