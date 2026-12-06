"""Pruebas del catálogo: toda serie del lago debe estar descrita, con valores permitidos."""

import bcch_shared
import catalogo
import import_mercados_eeuu
from lago import silver


def test_national_series_are_described_one_by_one():
    assert set(catalogo.NACIONALES) == set(bcch_shared.NATIONAL_SERIES)


def test_every_series_has_a_complete_entry(lago):
    entradas = catalogo.construir_catalogo()
    claves = [e["clave"] for e in entradas]
    assert len(claves) == len(set(claves))
    esperadas = set(bcch_shared.SERIES_CONFIG) | set(import_mercados_eeuu.TREASURY_NOMINAL) | set(
        import_mercados_eeuu.TREASURY_REAL) | set(import_mercados_eeuu.FRED) | {"effr", "fed_low", "fed_high"}
    assert esperadas <= set(claves)
    for entrada in entradas:
        assert list(entrada) == list(catalogo.CAMPOS)
        for campo in ("clave", "fuente", "tipo", "nombre", "descripcion", "categoria", "unidad", "archivo",
                      "codigo_fuente", "sinonimos"):
            assert entrada[campo], (entrada["clave"], campo)
        assert entrada["frecuencia"] in catalogo.FRECUENCIAS
        assert entrada["tipo_variacion"] in catalogo.TIPOS_VARIACION
        assert entrada["tipo"] in ("serie", "tabla")


def test_rates_change_in_points_and_levels_in_percent(lago):
    por_clave = {e["clave"]: e for e in catalogo.construir_catalogo()}
    assert por_clave["desempleo"]["tipo_variacion"] == "puntos"
    assert por_clave["labor_des_reg_RM"]["tipo_variacion"] == "puntos"
    assert por_clave["ust_10"]["tipo_variacion"] == "puntos"
    assert por_clave["dolar"]["tipo_variacion"] == "porcentual"
    assert por_clave["vix"]["tipo_variacion"] == "porcentual"


def test_dates_come_from_silver(lago):
    silver.escribir("bcch", "dolar.json", {"clave": "dolar", "datos": [
        {"date": "2020-01-01", "value": None}, {"date": "2020-01-02", "value": 1}, {"date": "2020-01-03", "value": 2},
        {"date": "2020-01-04", "value": None}]})
    silver.escribir_tabla("dipres", "partidas.json", "dipres_partidas", ["id", "nombre", "padre", "grupo"],
                          [{"id": "ingresos", "nombre": "Ingresos totales", "padre": None, "grupo": "arbol"}],
                          {"unidad": "millones de pesos"})
    silver.escribir_serie("dipres", "dipres_ingresos", [{"date": "2025-12-01", "value": 5}, {"date": "2026-01-01", "value": 6}])
    silver.escribir_tabla("proyecciones", "fmi.json", "proyecciones_fmi", ["edicion", "fecha_edicion", "anio", "valor"],
                          [{"edicion": "WEO abril 2026", "fecha_edicion": "2026-04-01", "anio": 2026, "valor": 2.0},
                           {"edicion": "WEO octubre 2026", "fecha_edicion": "2026-10-01", "anio": 2026, "valor": 2.1}])
    por_clave = {e["clave"]: e for e in catalogo.construir_catalogo()}
    assert (por_clave["dolar"]["desde"], por_clave["dolar"]["hasta"]) == ("2020-01-02", "2020-01-03")
    assert (por_clave["dipres_ingresos"]["desde"], por_clave["dipres_ingresos"]["hasta"]) == ("2025-12-01", "2026-01-01")
    assert por_clave["dipres_ingresos"]["archivo"] == "dipres/dipres_ingresos.json"
    assert (por_clave["proyecciones_fmi"]["desde"], por_clave["proyecciones_fmi"]["hasta"]) == ("2026-04-01", "2026-10-01")
    assert por_clave["pib_real"]["desde"] is None
