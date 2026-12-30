"""Pruebas de gold: mismos cálculos que el sitio y mismo formato de los JSON que lee."""

import json

import pytest

import construir_gold as gold
from lago import silver
from lago.archivos import escribir_json
from lago.gold import leer_serie

# Serie mensual con un dato faltante (marzo de 2020) y un cero, y su variación en 12 meses: marzo de 2021 no tiene con
# qué compararse y queda sin dato.
MENSUAL = [{"date": f"20{20 + i // 12}-{i % 12 + 1:02d}-01", "value": v} for i, v in enumerate(
    [100, 101, None, 102.5, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112.2, 113, 0, 115, 116])]
VAR_12 = [("2021-01-01", 11.0), ("2021-02-01", 11.089109), ("2021-04-01", -100.0), ("2021-05-01", 11.650485),
          ("2021-06-01", 11.538462)]
# Resultados del cálculo anterior del sitio (buildAnnualPerCapita): 2022 tiene un solo trimestre y no se calcula.
PIB = [{"date": f"{2020 + i // 4}-{(i % 4) * 3 + 1:02d}-01", "value": v} for i, v in enumerate(range(10, 19))]
POB = [{"date": "2020-01-01", "value": 19000000}, {"date": "2021-01-01", "value": 19100000},
       {"date": "2022-01-01", "value": 19200000}]
JS_PER_CAPITA = [("2020-01-01", 2421.0526315789475), ("2021-01-01", 3246.0732984293195)]


def test_var_por_rezago_sin_dato_de_comparacion_no_se_publica():
    assert gold.var_por_rezago(MENSUAL, 12) == [{"date": d, "value": v} for d, v in VAR_12]


def test_per_capita_matches_the_site():
    assert gold.per_capita_anual(PIB, POB) == [{"date": d, "value": round(v, 6)} for d, v in JS_PER_CAPITA]


def _sembrar_bcch(claves_valores, actualizado="2026-12-06 00:10:00"):
    for clave, datos in claves_valores.items():
        silver.escribir("bcch", f"{clave}.json", {"clave": clave, "datos": datos})
    silver.guardar_estado("bcch", {"actualizado": actualizado})


def _leer(lago, nombre):
    return json.loads((lago / "gold" / nombre).read_text(encoding="utf-8"))


def test_site_files_keep_their_format(lago):
    _sembrar_bcch({"dolar": [{"date": "2026-01-02", "value": 900.0}], "ipc_general": MENSUAL, "pib_total": []})
    silver.escribir("mercados_eeuu", "vix.json", {"clave": "vix", "datos": [{"date": "2026-01-02", "value": 15.0}]})
    silver.guardar_estado("mercados_eeuu", {"fuentes": {"fred": {"name": "FRED", "url": "u", "checked_at": "2026-12-06",
                                                                 "series": ["vix"]}}})
    silver.escribir_tabla("dipres", "partidas.json", "dipres_partidas", ["id", "nombre", "padre", "grupo"],
                          [{"id": "ingresos", "nombre": "Ingresos", "padre": None, "grupo": "arbol"},
                           {"id": "iva", "nombre": "IVA", "padre": "ingresos", "grupo": "arbol"},
                           {"id": "balance", "nombre": "Balance", "padre": None, "grupo": "extra"}],
                          {"fuente": "DIPRES", "unidad": "millones de pesos"})
    silver.escribir_serie("dipres", "dipres_ingresos", [{"date": "2026-01-01", "value": 10}, {"date": "2026-03-01", "value": 12}])
    silver.escribir_serie("dipres", "dipres_iva", [{"date": "2026-02-01", "value": 4}])
    silver.escribir_serie("dipres", "dipres_balance", [])
    silver.guardar_estado("dipres", {"checked_at": "2026-12-06"})
    ied_fila = {"direccion": "hacia_chile", "medida": "flujo", "desglose": "pais", "nivel": "total", "grupo": None,
                "nombre": "Total", "anio": 2025, "valor": 1.0}
    silver.escribir_tabla("ied_paises", "ied.json", "ied_paises", list(ied_fila), [ied_fila], {"unidad": "U", "nota": "N"})
    silver.guardar_estado("ied_paises", {"checked_at": "2026-12-05", "source": "S"})
    silver.escribir_tabla("proyecciones", "fmi.json", "proyecciones_fmi", ["edicion", "fecha_edicion", "anio", "valor"],
                          [{"edicion": "WEO octubre 2026", "fecha_edicion": "2026-10-01", "anio": 2026, "valor": 0.6}])
    silver.guardar_estado("proyecciones", {"nota": "nota", "weo": {"source": "W", "checked_at": "2026-12-06"}})
    assert gold.construir_gold() == 0

    assert _leer(lago, "series/dolar.json") == {"clave": "dolar", "desde": "2026-01-02", "paso": "1d", "valores": [900]}
    assert leer_serie("ipc_general")["datos"] == [p for p in MENSUAL if p["value"] is not None]
    assert not (lago / "gold/series/dipres_balance.json").exists()  # sin datos, sin archivo
    assert list(_leer(lago, "paquetes/indicadores.json")) == ["dolar", "inflacion"]
    assert _leer(lago, "paquetes/mercados.json")["vix"] == {"desde": "2026-01-02", "paso": "1d", "valores": [15]}
    assert _leer(lago, "finanzas_publicas.json") == {
        "checked_at": "2026-12-06", "source": "DIPRES", "source_url": gold.import_dipres.SOURCE_URL,
        "unit": "millones de pesos", "start": "2026-01", "last_period": "2026-03",
        "tree": [{"id": "ingresos", "label": "Ingresos", "children": [{"id": "iva", "label": "IVA"}]}],
        "extra": [{"id": "balance", "label": "Balance"}],
        "series": {"ingresos": [10, None, 12], "iva": [None, 4, None], "balance": [None, None, None]},
        # Sin el mes de febrero de ingresos ni IPC/PIB de 2026: nada se puede calcular y queda en null.
        "periods": [{"id": "2026-ytd", "year": 2026, "months": 3, "partial": True}],
        "stats": {ident: {"2026-ytd": {"value": None, "pct_pib": None, "real_change": None}}
                  for ident in ("ingresos", "iva", "balance")}}
    ied = _leer(lago, "ied_paises.json")
    assert list(ied) == ["checked_at", "source", "unit", "note", "years", "inward", "outward"]
    assert ied["years"] == [2025] and ied["inward"]["flows"]["total"] == [1.0]
    assert _leer(lago, "proyecciones.json") == {"note": "nota", "weo": {
        "source": "W", "vintages": [{"date": "2026-10-01", "label": "WEO octubre 2026", "values": {"2026": 0.6}}],
        "checked_at": "2026-12-06"}}
    inflacion = leer_serie("inflacion")
    assert inflacion["series_origen"] == ["ipc_general"]
    assert inflacion["datos"][:2] == [{"date": "2021-01-01", "value": 11}, {"date": "2021-02-01", "value": 11.089109}]
    catalogo = _leer(lago, "catalogo.json")
    assert [i["id"] for i in catalogo["indicadores"]] == [
        "inflacion", "inflacion_mensual", "dolar_var12m", "vix_var12m", "balance_fiscal_pib", "ingresos_fiscales_pib",
        "pib_total_var12m"]
    luces = {item["id"]: item for item in _leer(lago, "semaforo.json")["items"]}
    assert luces["inflacion"]["color"] == "rojo"  # la serie de prueba termina en 11,5%
    assert luces["desempleo"]["color"] == "sin_datos"
    assert any(s["clave"] == "dolar" for s in catalogo["series"])
    ultimo_dato = _leer(lago, "fuentes.json")["ultimo_dato"]
    assert ultimo_dato["dolar"] == "2026-01-02" and ultimo_dato["ied_paises"] == "2025-01-01"
    assert "dipres_balance" not in ultimo_dato
    fuentes = {f["fuente"]: f["revisada"] for f in _leer(lago, "fuentes.json")["fuentes"]}
    assert fuentes["bcch"] == "2026-12-06" and fuentes["ied_paises"] == "2026-12-05"
    assert fuentes["mercados_eeuu_treasury"] is None


def test_expedientes_usan_solo_claves_y_temas_que_existen(lago):
    """Cada serie de config/expedientes.yaml es una serie del catálogo o un indicador, y su tema está en la biblioteca."""
    indicadores = gold.cargar("expedientes")["indicadores"]
    conocidas = {d[0] for d in gold._definiciones()} | set(gold.SERIES_CATALOGO) | {
        "petroleo_wti", "dolar_global", "vix", "effr"}
    for clave, expediente in indicadores.items():
        usadas = {clave, *expediente.get("partes", {}), *expediente["acompanan"]}
        assert usadas <= conocidas, clave
        assert expediente["tema"] in gold.cargar("biblioteca")["temas"]
    assert set(indicadores["inflacion"]["partes"]) == set(gold.PARTES_IPC)
    _sembrar_bcch({"ipc_general": MENSUAL})
    gold.construir_gold()
    publicado = _leer(lago, "expedientes.json")["indicadores"]
    assert list(publicado) == ["inflacion"] and publicado["inflacion"]["anios"]["2021"]["cierre"] == 11.5385


def test_una_serie_retirada_se_borra_y_un_indicador_sin_silver_se_conserva(lago):
    _sembrar_bcch({"dolar": [{"date": "2026-01-02", "value": 900.0}]})
    vieja = {"desde": "2026-01-01", "paso": "1m", "valores": [1]}
    escribir_json(lago / "gold/series/ya_no_existe.json", vieja)
    escribir_json(lago / "gold/series/inflacion.json", {"id": "inflacion", **vieja})
    gold.construir_gold()
    assert not (lago / "gold/series/ya_no_existe.json").exists()
    assert leer_serie("inflacion")["datos"] == [{"date": "2026-01-01", "value": 1}]


def test_comercio_exterior_queda_en_silver_y_fuera_de_gold(lago):
    punto = [{"date": "2026-11-01", "value": 10007.0}]
    _sembrar_bcch({"dolar": [{"date": "2026-01-02", "value": 900.0}], "expo_total": punto, "impo_total": punto})
    assert gold.construir_gold() == 0
    publicadas = [ruta.stem for ruta in (lago / "gold/series").glob("*.json")]
    assert [clave for clave in publicadas if not leer_serie(clave).get("formula")] == ["dolar"]
    claves_gold = {s["clave"] for s in _leer(lago, "catalogo.json")["series"]}
    assert "dolar" in claves_gold and not claves_gold & {"expo_total", "impo_total"}
    silver_catalogo = json.loads((lago / "silver" / "catalogo.json").read_text(encoding="utf-8"))["series"]
    silver_catalogo = {serie["clave"]: serie for serie in silver_catalogo}
    assert silver_catalogo["expo_total"]["hasta"] == "2026-11-01"  # silver sí las cataloga


def _mensual(desde_anio, valores):
    """Serie mensual desde enero de desde_anio con los valores dados."""
    return [{"date": f"{desde_anio + i // 12}-{i % 12 + 1:02d}-01", "value": v} for i, v in enumerate(valores)]


def test_comercio_exterior_json(lago):
    _sembrar_bcch({"expo_total": _mensual(2024, [100.0] * 12 + [110.0] * 12),
                   "expo_mineria": _mensual(2024, [60.0] * 24),
                   "expo_cobre": _mensual(2024, [50.0] * 23),  # le falta el último mes
                   "impo_total_fob": _mensual(2024, [80.0] * 24)})
    datos = gold.gold_comercio_exterior()
    assert (datos["start"], datos["last_period"]) == ("2024-01", "2025-12")
    expo = datos["series"]["expo_total"]
    assert len(expo["values"]) == 24 and expo["values"][-1] == 110.0
    assert expo["sum_12m"][:11] == [None] * 11 and expo["sum_12m"][11] == 1200.0 and expo["sum_12m"][-1] == 1320.0
    assert expo["var_12m"][-1] == 10.0 and expo["var_12m_sum"][-1] == 10.0
    assert datos["series"]["expo_cobre"]["values"][-1] is None  # meses alineados: null donde falta el dato
    assert datos["trade_balance"]["values"][-1] == 30.0 and datos["trade_balance"]["sum_12m"][-1] == 360.0
    # Participación en los últimos 12 meses: minería 720 de 1.320; cobre no tiene el último mes.
    assert datos["share_12m"] == {"expo_mineria": 54.5}
    arbol = datos["tree"]["exportaciones"]
    assert arbol == [{"id": "expo_total", "label": "Bienes", "children": [
        {"id": "expo_mineria", "label": "Minería", "children": [{"id": "expo_cobre", "label": "Cobre"}]}]}]
    assert datos["tree"]["importaciones"] == [{"id": "impo_total_fob", "label": "Bienes (valor FOB)"}]


def test_comercio_resumen_json(lago):
    _sembrar_bcch({"expo_total": _mensual(2024, [100.0] * 12 + [110.0] * 12),
                   "expo_mineria": _mensual(2024, [60.0] * 24),
                   "expo_cobre": _mensual(2024, [50.0] * 24),
                   "expo_litio_carbonato": _mensual(2024, [5.0] * 23),  # le falta el último mes
                   "impo_total_fob": _mensual(2024, [80.0] * 24)})
    datos = gold.gold_comercio_resumen()
    assert datos["last_period"] == "2025-12" and set(datos["tree"]) == {"exportaciones", "importaciones"}
    assert datos["stats"]["expo_total"] == {"values": 110.0, "sum_12m": 1320.0, "var_12m": 10.0, "var_12m_sum": 10.0,
                                            "share_total": 100.0}
    # El peso es sobre el total del grupo, no sobre la serie que la contiene: cobre 600 de 1.320.
    assert datos["stats"]["expo_cobre"]["share_total"] == 45.5
    assert datos["stats"]["expo_litio_carbonato"]["sum_12m"] is None  # sin el último mes no se inventa
    assert datos["stats"]["expo_litio_carbonato"]["share_total"] is None
    series = datos["series"]
    assert "expo_mineria" not in series and series["balanza"]["sum_12m"][-1] == 360.0
    assert series["expo_sin_cobre"]["sum_12m"][-1] == 720.0 and series["peso_cobre"]["sum_12m"][-1] == 45.5
    assert len(series["peso_cobre"]["sum_12m"]) == 24 and series["peso_cobre"]["sum_12m"][0] is None


def test_comercio_resumen_sin_silver_no_se_escribe(lago):
    _sembrar_bcch({"dolar": [{"date": "2026-01-02", "value": 900.0}]})
    assert gold.gold_comercio_resumen() is None


def test_comercio_exterior_unidad_de_cada_serie(lago):
    # El total de importaciones viene en CIF y en FOB: cada serie publica la suya.
    _sembrar_bcch({clave: _mensual(2024, [70.0] * 24) for clave in ("expo_total", "impo_total", "impo_total_fob")})
    assert gold.gold_comercio_exterior()["units"] == {
        "expo_total": "millones de dólares FOB", "impo_total": "millones de dólares CIF",
        "impo_total_fob": "millones de dólares FOB"}


def test_comercio_exterior_arbol_sin_un_padre(lago):
    # Falta expo_mineria: cobre sigue en su lugar del árbol, y minería va solo como nodo, sin datos inventados.
    _sembrar_bcch({"expo_total": _mensual(2024, [100.0] * 24), "expo_cobre": _mensual(2024, [50.0] * 24)})
    datos = gold.gold_comercio_exterior()
    assert datos["tree"]["exportaciones"] == [{"id": "expo_total", "label": "Bienes", "children": [
        {"id": "expo_mineria", "label": "Minería", "children": [{"id": "expo_cobre", "label": "Cobre"}]}]}]
    assert set(datos["series"]) == {"expo_total", "expo_cobre"} and datos["share_12m"] == {}


def test_comercio_exterior_fecha_propia(lago):
    _sembrar_bcch({"expo_total": _mensual(2024, [100.0] * 24)})
    gold.silver.guardar_estado("bcch", {"actualizado": "2026-12-23 01:00:00",
                                        "comercio_exterior_actualizado": "2026-12-20 01:00:00"})
    assert gold.gold_comercio_exterior()["last_update"] == "2026-12-20 01:00:00"


def test_comercio_exterior_sin_silver_no_se_escribe(lago):
    _sembrar_bcch({"dolar": [{"date": "2026-01-02", "value": 900.0}]})
    assert gold.gold_comercio_exterior() is None


def test_balanza_comercial_indicadores(lago):
    _sembrar_bcch({"expo_total": _mensual(2024, [100.0] * 13), "impo_total_fob": _mensual(2024, [70.0] * 12 + [90.0])})
    metas = {meta["id"] for meta in gold.construir_indicadores()}
    assert {"balanza_comercial", "balanza_comercial_12m", "exportaciones_bienes_12m",
            "importaciones_bienes_var12m"} <= metas
    assert leer_serie("balanza_comercial")["datos"][-1] == {"date": "2025-01-01", "value": 10.0}
    assert leer_serie("balanza_comercial_12m")["datos"] == [
        {"date": "2024-12-01", "value": 360.0}, {"date": "2025-01-01", "value": 340.0}]
    assert leer_serie("importaciones_bienes_var12m")["datos"] == [
        {"date": "2025-01-01", "value": 28.571429}]


def test_missing_silver_keeps_previous_gold(lago):
    (lago / "gold").mkdir(parents=True)
    (lago / "gold" / "ied_paises.json").write_text('{"antes": true}', encoding="utf-8")
    assert gold.construir_gold() == 0
    assert _leer(lago, "ied_paises.json") == {"antes": True}
    assert not (lago / "gold" / "indicadores").exists()


@pytest.mark.parametrize("ident", ["inflacion", "pib_crecimiento", "imacec_var12m", "pib_per_capita", "pib_per_capita_RM"])
def test_every_indicator_is_defined(ident):
    assert ident in [d[0] for d in gold._definiciones()]


def test_sin_una_serie_de_apoyo_se_conserva_el_archivo_anterior(lago):
    # Faltan casi todas las regiones y el PIB nominal: antes salían un ranking incompleto y todo el % del PIB en null.
    test_site_files_keep_their_format(lago)
    trimestres = [{"date": f"2025-{mes:02d}-01", "value": 10} for mes in (1, 4, 7, 10)]
    _sembrar_bcch({"pib_real": trimestres, "pob_total": [{"date": "2025-01-01", "value": 1e8}], "pib_reg_RM": trimestres})
    (lago / "silver/bcch/pib_total.json").unlink()
    escribir_json(lago / "gold/finanzas_publicas.json", {"antes": True})
    gold.construir_gold()
    assert _leer(lago, "finanzas_publicas.json") == {"antes": True}
    assert not (lago / "gold/pib_per_capita.json").exists()


def test_pib_per_capita_nacional_y_ranking(lago, monkeypatch):
    monkeypatch.setattr(gold, "REGION_IDS", ["RM", "II"])
    trimestres = [f"{anio}-{mes:02d}-01" for anio in (2024, 2025) for mes in (1, 4, 7, 10)]
    poblacion = [{"date": "2024-01-01", "value": 1e8}, {"date": "2025-01-01", "value": 1e8}]
    _sembrar_bcch({"pib_real": [{"date": f, "value": 25} for f in trimestres], "pob_total": poblacion,
                   "pib_reg_RM": [{"date": f, "value": 10} for f in trimestres], "pob_reg_RM": poblacion,
                   "pib_reg_II": [{"date": f, "value": 20} for f in trimestres], "pob_reg_II": poblacion})
    datos = gold.gold_per_capita()
    assert datos["nacional"] == {"fecha": "2025-10-01", "valor": 1000.0, "crecimiento": 0.0, "pib_12m": 100.0,
                                 "poblacion": 1e8}
    assert [(f["region"], f["puesto"], f["nombre"]) for f in datos["regiones"]["filas"]] == [
        ("II", 1, "Antofagasta"), ("RM", 2, "Metropolitana")]
    assert datos["regiones"]["promedio"] == 600


def test_composicion_del_pib_completa_el_gasto_de_gobierno(lago):
    fecha = "2024-01-01"
    valores = {"pib_total": 100, "consumo_privado": 60, "inversion": 18, "existencias": 2, "exportaciones": 30,
               "importaciones": 25, "gasto_gob_nominal": None}
    _sembrar_bcch({clave: [{"date": fecha, "value": v}] for clave, v in valores.items()})
    gold.construir_indicadores()
    assert leer_serie("inversion_total")["datos"] == [{"date": fecha, "value": 20.0}]
    assert leer_serie("gasto_gobierno")["datos"] == [{"date": fecha, "value": 15.0}]
    assert leer_serie("peso_pib_consumo_privado")["datos"] == [{"date": fecha, "value": 60.0}]


def test_series_faltantes_opcionales_y_obligatorias(lago):
    fecha = "2024-01-01"
    valores = {"pib_total": 100, "consumo_privado": 60, "inversion": 18, "existencias": 2, "exportaciones": 30,
               "importaciones": 25, "gasto_gob_nominal": 15}
    _sembrar_bcch({clave: [{"date": fecha, "value": v}] for clave, v in valores.items()})
    gold.construir_indicadores()
    # Sin la serie oficial, el gasto de gobierno se recalcula como residuo: con consumo 61 da
    # 100 − 61 − 20 − 30 + 25 = 14 (si se conservara el archivo anterior, seguiría en 15).
    _sembrar_bcch({"consumo_privado": [{"date": fecha, "value": 61}]})
    (lago / "silver" / "bcch" / "gasto_gob_nominal.json").unlink()
    metas = {meta["id"]: meta for meta in gold.construir_indicadores()}
    assert leer_serie("gasto_gobierno")["datos"] == [{"date": fecha, "value": 14.0}]
    assert "conservado" not in metas["gasto_gobierno"] and "peso_pib_consumo_privado" in metas
    # Si falta una serie obligatoria, se mantienen juntos el archivo anterior y su entrada en el catálogo.
    anterior = leer_serie("consumo_privado_var12m")
    (lago / "silver" / "bcch" / "consumo_privado.json").unlink()
    metas = {meta["id"]: meta for meta in gold.construir_indicadores()}
    assert leer_serie("consumo_privado_var12m") == anterior
    # El catálogo avisa que no se actualizó y por qué.
    assert metas["consumo_privado_var12m"]["conservado"] is True
    assert metas["consumo_privado_var12m"]["faltan"] == ["consumo_privado"]
