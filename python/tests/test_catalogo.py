"""Pruebas del catálogo: toda serie del lago debe estar descrita, con valores permitidos."""

import bcch_shared
import catalogo
import import_mercados_eeuu
from lago import silver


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
    assert por_clave["desempleo"]["tipo_variacion"] == "diferencia"
    assert por_clave["labor_des_reg_RM"]["tipo_variacion"] == "diferencia"
    assert por_clave["ust_10"]["tipo_variacion"] == "diferencia"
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


def _frecuencia_de(datos):
    """Frecuencia según la distancia típica (mediana) entre fechas con dato."""
    from datetime import date
    from statistics import median
    fechas = [date.fromisoformat(p["date"]) for p in datos if p["value"] is not None]
    dias = median((b - a).days for a, b in zip(fechas, fechas[1:], strict=False))
    return "D" if dias < 7 else "M" if dias < 45 else "T" if dias < 120 else "A"


def test_declared_frequency_matches_the_real_data():
    """Contra el silver real del repositorio: la frecuencia del catálogo es la que tienen los datos."""
    distintas = []
    for entrada in catalogo.construir_catalogo():
        if entrada["tipo"] != "serie" or not entrada["desde"]:
            continue
        fuente, nombre = entrada["archivo"].split("/", 1)
        datos = silver.leer(fuente, nombre)["datos"]
        if len([p for p in datos if p["value"] is not None]) > 3 and _frecuencia_de(datos) != entrada["frecuencia"]:
            distintas.append(entrada["clave"])
    assert distintas == []


def test_documento_del_catalogo_al_dia():
    import documentar_catalogo
    actual = documentar_catalogo.DOCUMENTO.read_text(encoding="utf-8")
    assert actual == documentar_catalogo.documento(), "Corre: npm run catalogo:documento"


def test_documento_del_catalogo_no_cambia_solo_por_la_fecha(monkeypatch):
    """Cada 1 de enero se empieza a pedir un año más de expectativas: sin datos nuevos, el documento queda igual."""
    import bcch_shared
    import documentar_catalogo
    antes = documentar_catalogo.documento()
    otro_anio = range(bcch_shared.EEE_FIRST_YEAR, bcch_shared.eee_pib_years().stop + 1)
    monkeypatch.setattr(bcch_shared, "eee_pib_years", lambda today=None: otro_anio)
    series = bcch_shared.build_series_config()
    assert f"eee_pib_{otro_anio[-1]}" in series
    monkeypatch.setattr(catalogo, "SERIES_CONFIG", series)
    monkeypatch.setattr(catalogo, "SERIES_CATALOGO", {clave: datos["catalogo"] for clave, datos in series.items()})
    assert documentar_catalogo.documento() == antes
