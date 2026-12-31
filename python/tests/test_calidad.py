"""Pruebas de las revisiones de calidad de los datos (python/calidad.py)."""

import json
from datetime import date, timedelta

import pytest

import calidad
import construir_gold
from config import cargar
from lago import revisiones, rutas, silver
from lago.archivos import escribir_json

UMBRALES_FRESCURA = {"maximo_dias": {"D": 7, "M": 120}, "excepciones": {"dipres_*": 180},
                     "terminan_con_su_anio": ["eee_pib_*"]}
HOY = date(2026, 12, 15)


def entrada(clave, frecuencia="D", hasta="2026-12-14", tipo_variacion="porcentual"):
    return {"clave": clave, "tipo": "serie", "nombre": clave.upper(), "frecuencia": frecuencia, "hasta": hasta,
            "tipo_variacion": tipo_variacion, "archivo": f"bcch/{clave}.json"}


def serie(*valores, desde_mes=1, anio=2025):
    """Serie mensual con los valores dados, desde enero del año indicado."""
    return [{"date": f"{anio + (desde_mes - 1 + i) // 12}-{(desde_mes - 1 + i) % 12 + 1:02d}-01", "value": v}
            for i, v in enumerate(valores)]


# --- Frescura --------------------------------------------------------------------------------------

def test_stale_daily_series_is_an_alert():
    avisos, _ = calidad.revisar_frescura([entrada("dolar", hasta="2026-12-14"), entrada("cobre", hasta="2026-12-07")],
                                         HOY, UMBRALES_FRESCURA)
    assert [(a["clave"], a["nivel"], a["tipo"]) for a in avisos] == [("cobre", "alerta", "atrasada")]
    assert "8 días" in avisos[0]["detalle"]


def test_exceptions_and_finished_years_are_respected():
    catalogo = [entrada("dipres_ingresos", "M", "2026-09-01"),   # 105 días: bajo su plazo propio de 180
                entrada("eee_pib_2024", "M", "2024-12-01"),      # su año ya pasó: no se revisa
                entrada("eee_pib_2026", "M", "2026-01-01")]      # su año sigue: 348 días es atraso
    avisos, _ = calidad.revisar_frescura(catalogo, HOY, UMBRALES_FRESCURA)
    assert [a["clave"] for a in avisos] == ["eee_pib_2026"]


def test_weekly_batch_of_wti_is_not_an_alert_with_the_real_config():
    # El Banco Central publica el WTI una vez por semana: el último dato llega a tener 9 días sin que sea
    # una falla (calibrado con octubre a diciembre de 2026). Una serie diaria común con 9 días sí avisa.
    umbrales = cargar("calidad")["frescura"]
    catalogo = [entrada("petroleo_wti", hasta="2026-12-06"), entrada("dolar", hasta="2026-12-06")]
    avisos, _ = calidad.revisar_frescura(catalogo, HOY, umbrales)
    assert [a["clave"] for a in avisos] == ["dolar"]


def test_weekly_batch_of_broad_dollar_index_is_not_an_alert_with_the_real_config():
    # La Fed publica el índice amplio del dólar una vez por semana: 11 días sin un dato nuevo es normal
    # (issue #71). Pasado su plazo de 15 días, sí avisa.
    umbrales = cargar("calidad")["frescura"]
    catalogo = [entrada("dolar_global", hasta="2026-12-04"), entrada("dolar", hasta="2026-12-04")]
    avisos, _ = calidad.revisar_frescura(catalogo, HOY, umbrales)
    assert [a["clave"] for a in avisos] == ["dolar"]
    avisos, _ = calidad.revisar_frescura([entrada("dolar_global", hasta="2026-11-29")], HOY, umbrales)
    assert [a["clave"] for a in avisos] == ["dolar_global"]


def test_bonds_with_few_trades_are_not_an_alert_with_the_real_config():
    # Los bonos a 2 y 10 años pasan días sin una tasa en el mercado secundario (issue #120): 12 días sin un
    # dato nuevo es normal; pasado su plazo de 15, sí avisa. El de 5 años sale casi a diario y conserva 7.
    umbrales = cargar("calidad")["frescura"]
    claves = ["bcp_2", "bcp_5", "bcp_10", "bcu_5", "bcu_10"]
    avisos, _ = calidad.revisar_frescura([entrada(c, hasta="2026-12-03") for c in claves], HOY, umbrales)
    assert [a["clave"] for a in avisos] == ["bcp_5", "bcu_5"]
    avisos, _ = calidad.revisar_frescura([entrada("bcp_2", hasta="2026-11-29")], HOY, umbrales)
    assert [a["clave"] for a in avisos] == ["bcp_2"]


def test_series_without_data_are_listed_but_not_alerted():
    avisos, sin_datos = calidad.revisar_frescura([entrada("pib_reg_IX_mineria", "T", None)], HOY,
                                                 {**UMBRALES_FRESCURA, "maximo_dias": {"T": 300}})
    assert avisos == [] and sin_datos == ["pib_reg_IX_mineria"]


# --- Saltos ----------------------------------------------------------------------------------------

def test_daily_jump_in_percent():
    cambio, tabla, texto, fecha = calidad.salto([{"date": "2026-01-01", "value": 100}, {"date": "2026-01-02", "value": 120}],
                                                "porcentual", "D")
    assert round(cambio) == 20 and tabla == "maximo_porcentual" and fecha == "2026-01-02" and "+20,0%" in texto


def test_rates_jump_in_points():
    cambio, tabla, _, _ = calidad.salto([{"date": "2026-01-01", "value": 5}, {"date": "2026-01-02", "value": 7.5}],
                                        "diferencia", "D")
    assert cambio == 2.5 and tabla == "maximo_puntos"


def test_monthly_jump_uses_change_in_annual_growth():
    # Un índice estacional que sube 50% cada diciembre no es un salto: su variación en 12 meses no cambia.
    estacional = serie(*([100] * 11 + [150] + [102] * 11 + [153]))
    cambio, _, _, _ = calidad.salto(estacional, "porcentual", "M")
    assert abs(cambio) < 1
    # Un dato mal cargado (10 veces más grande) sí cambia la variación en 12 meses.
    mal_cargado = serie(*([100] * 12 + [102] * 11 + [1020]))
    cambio, _, texto, _ = calidad.salto(mal_cargado, "porcentual", "M")
    assert cambio > 25 and "variación en 12 meses" in texto


def test_jump_needs_two_points():
    assert calidad.salto([{"date": "2026-01-01", "value": 1}], "porcentual", "D") is None


def test_ignored_series_have_no_jump_warnings():
    umbrales = {**cargar("calidad")["saltos"], "ignorar": ["vix"], "revisar_igual": []}
    datos = {"bcch/vix.json": [{"date": "2026-01-01", "value": 10}, {"date": "2026-01-02", "value": 30}],
             "bcch/cobre.json": [{"date": "2026-01-01", "value": 4}, {"date": "2026-01-02", "value": 2}]}
    avisos = calidad.revisar_saltos([entrada("vix"), entrada("cobre")], umbrales, datos.get)
    assert [(a["clave"], a["nivel"]) for a in avisos] == [("cobre", "revisar")]


def test_jump_in_the_middle_of_a_batch_is_a_warning(lago):
    # Como la DIPRES, que entrega tres meses juntos: el error está en el primero y el último se ve normal.
    datos = serie(*[100 + i % 3 for i in range(60)], anio=2021)
    silver.escribir("bcch", "a.json", {"clave": "a", "datos": datos[:-3]})
    datos[-3]["value"] *= 10
    silver.escribir("bcch", "a.json", {"clave": "a", "datos": datos})
    hoy, umbrales = date.fromisoformat(revisiones.hoy()), cargar("calidad")["saltos"]

    def avisos(dia):
        return [a["fecha"] for a in calidad.revisar_saltos([entrada("a", "M")], umbrales, recientes=lambda archivo:
                                                           calidad.fechas_recientes(archivo, dia, 7, 0.25))]
    assert avisos(hoy) == ["2025-10-01", "2025-11-01"]  # la subida y la vuelta a lo normal
    assert avisos(hoy + timedelta(6)) == avisos(hoy) and avisos(hoy + timedelta(7)) == []


def test_a_rewritten_history_does_not_bring_back_old_jumps(lago):
    datos = serie(*[100 + i % 3 for i in range(60)], anio=2021)
    silver.escribir("bcch", "a.json", {"clave": "a", "datos": datos})
    datos = [{**p, "value": p["value"] * 1.5} for p in datos] + [{"date": "2026-01-01", "value": 150}]
    silver.escribir("bcch", "a.json", {"clave": "a", "datos": datos})
    hoy = date.fromisoformat(revisiones.hoy())
    assert calidad.fechas_recientes("bcch/a.json", hoy, 7, 0.25) == {"2026-01-01"}
    assert len(calidad.fechas_recientes("bcch/a.json", hoy, 7, 1)) == 61


# --- Fechas de silver --------------------------------------------------------------------------------

@pytest.mark.parametrize("fechas, tipo", [
    (["2026-01-01", "2026-02-01", "2026-03-01"], None),
    (["2026-01-01", "2026-03-01", "2026-02-01"], "serie_invalida"),
    (["2026-01-01", "2026-02-01", "2026-02-01"], "serie_invalida"),
    (["2026-01-01", "2026-03-01"], "hueco"),
    (["2026-11-01", "2026-12-01", "2027-01-01"], "fecha_futura"),
])
def test_dates_of_silver(fechas, tipo):
    datos = {"bcch/a.json": [{"date": f, "value": 1} for f in fechas], "bcch/pob_x.json": [{"date": "2070-01-01", "value": 1}]}
    avisos = calidad.revisar_fechas([entrada("a", "M"), entrada("pob_x", "A")], HOY, ["pob_*"], datos.get)
    assert [a["tipo"] for a in avisos] == ([tipo] if tipo else [])


def test_indicator_that_could_not_be_updated_is_an_alert():
    avisos = calidad.revisar_conservados([{"id": "x"}, {"id": "y", "conservado": True, "faltan": ["pib_total"]}])
    assert [(a["clave"], a["nivel"]) for a in avisos] == [("y", "alerta")] and "pib_total" in avisos[0]["detalle"]


# --- Recortes y revisiones -------------------------------------------------------------------------

def test_deleted_and_mass_revised_points_from_the_revision_log(lago):
    anterior = {"clave": "a", "datos": serie(*range(1, 21))}
    silver.escribir("bcch", "a.json", anterior)
    # Hoy la fuente borra 5 datos y revisa 10 de los 15 que quedan.
    nuevo = {"clave": "a", "datos": [{**p, "value": p["value"] * 2 if i < 10 else p["value"]}
                                     for i, p in enumerate(anterior["datos"][:15])]}
    silver.escribir("bcch", "a.json", nuevo)
    hoy = date.fromisoformat(revisiones.hoy())
    avisos = calidad.revisar_cambios([entrada("a")], hoy, {"maximo_eliminados": 3},
                                     {"maxima_proporcion": 0.25, "minimo_datos": 12})
    assert sorted((a["tipo"], a["nivel"]) for a in avisos) == [("recorte", "alerta"), ("revision_masiva", "revisar")]



def test_values_that_become_null_count_as_lost(lago):
    anterior = {"clave": "a", "datos": serie(*range(1, 21))}
    silver.escribir("bcch", "a.json", anterior)
    # La fuente conserva las fechas pero entrega 4 valores vacíos ("NaN" -> null).
    nuevo = {"clave": "a", "datos": [{**p, "value": None if 5 <= i < 9 else p["value"]}
                                     for i, p in enumerate(anterior["datos"])]}
    silver.escribir("bcch", "a.json", nuevo)
    hoy = date.fromisoformat(revisiones.hoy())
    assert calidad.cambios_del_dia("bcch/a.json", hoy) == {"nuevo": 0, "revision": 0, "eliminado": 4}
    # Al volver los valores, no es pérdida: son revisiones.
    silver.escribir("bcch", "a.json", anterior)
    assert calidad.cambios_del_dia("bcch/a.json", hoy)["eliminado"] == 4


# --- Forma de gold ---------------------------------------------------------------------------------

SERIE = {"desde": "2026-01-01", "paso": "1m", "valores": [1.5, None, 2]}


def _gold_minimo():
    for nombre, campos in calidad.ARCHIVOS_GOLD.items():
        escribir_json(rutas.GOLD / nombre, {campo: ["algo"] for campo in campos})
    escribir_json(rutas.GOLD / "catalogo.json", {
        "series": [{"clave": "dolar", "tipo": "serie", "hasta": "2026-12-01", "archivo": "bcch/dolar.json"},
                   {"clave": "mundo_gini", "tipo": "tabla", "hasta": "2024-01-01", "archivo": "banco_mundial/mundo_gini.json"}],
        "indicadores": [{"id": "x", "archivo": "series/x.json"}]})
    escribir_json(rutas.GOLD / "mundo/mundo_gini.json", {"valores": {}})
    for clave in ("x", "dolar"):
        escribir_json(rutas.GOLD / f"series/{clave}.json", SERIE)
    for nombre in construir_gold.definicion_paquetes():
        escribir_json(rutas.GOLD / f"paquetes/{nombre}.json", {"dolar": SERIE})


def test_valid_gold_has_no_errors(lago):
    _gold_minimo()
    assert calidad.revisar_gold() == []


def test_bad_series_nan_and_missing_files_are_errors(lago):
    _gold_minimo()
    escribir_json(rutas.GOLD / "paquetes/pib.json", {"x": {**SERIE, "paso": "1x"}})
    (rutas.GOLD / "series/x.json").write_text('{"desde": "2026-01-01", "paso": "1m", "valores": [NaN]}', encoding="utf-8")
    (rutas.GOLD / "semaforo.json").unlink()
    errores = calidad.revisar_gold()
    assert {e["tipo"] for e in errores} == {"serie_invalida", "gold_invalido", "gold_falta"}
    assert all(e["nivel"] == "error" for e in errores)


@pytest.mark.parametrize("cambio", [{"valores": []}, {"valores": [1, None]}, {"valores": [1, "2"]}, {"valores": [True]},
                                    {"desde": None}, {"desde": "2026-1-1"}, {"desde": "2026-13-45"}, {"paso": "m"}])
def test_serie_compacta_mal_formada(cambio):
    assert calidad.problemas_de_compacta(SERIE) is None
    assert calidad.problemas_de_compacta({**SERIE, **cambio})


def test_el_laboratorio_se_revisa_por_sus_candidatos(lago):
    puntos = [{"date": "2027-01-01", "value": 3.0}, {"date": "2027-02-01", "value": 3.1}]
    candidatos = [{"orden": [1, 0, 0], "convergio": True, "pronostico": puntos}, {"orden": [2, 0, 0], "convergio": False}]
    escribir_json(rutas.GOLD / "modelos/laboratorio/v.json", {"horizontes": [1, 2], "candidatos": candidatos})
    assert calidad.revisar_modelos() == []
    candidatos[0]["pronostico"] = puntos[:1]
    escribir_json(rutas.GOLD / "modelos/laboratorio/v.json", {"horizontes": [1, 2], "candidatos": candidatos})
    [error] = calidad.revisar_modelos()
    assert error["clave"] == "modelos/laboratorio/v.json"
    assert "[1, 0, 0]" in error["detalle"]


def test_pronostico_de_un_modelo_mal_formado_es_error_solo_para_los_modelos(lago):
    _gold_minimo()
    bien = {"id": "a", "pronostico": [{"date": "2027-01-01", "value": 3.0}]}
    escribir_json(rutas.GOLD / "modelos/v.json", {"modelos": [bien]})
    assert calidad.revisar_modelos() == []
    mal = {"id": "b", "pronostico": [{"date": "2027-02-01", "value": 3.0}, {"date": "2027-01-01", "value": None}]}
    escribir_json(rutas.GOLD / "modelos/v.json", {"modelos": [bien, mal]})
    escribir_json(rutas.GOLD / "modelos/w.json", {"sin": "modelos"})
    (rutas.GOLD / "modelos/x.json").write_text('{"modelos": NaN}', encoding="utf-8")
    errores = calidad.revisar_modelos()
    assert [(e["tipo"], e["clave"]) for e in errores] == [("gold_invalido", "modelos/x.json"),
                                                         ("serie_invalida", "modelos/v.json"),
                                                         ("serie_invalida", "modelos/w.json")]
    assert "modelo b" in errores[1]["detalle"]
    # Son procesos separados: un modelo roto no frena la publicación de los datos, y viceversa.
    assert calidad.revisar_gold() == []
    assert calidad.main(["--solo-gold"]) == 0
    assert calidad.main(["--solo-modelos"]) == 1


def test_pronostico_vacio_o_mas_corto_que_el_horizonte_es_error(lago):
    _gold_minimo()
    puntos = [{"date": f"2027-0{mes}-01", "value": 3.0} for mes in (1, 2, 3)]
    escribir_json(rutas.GOLD / "modelos/v.json", {"horizontes": [1, 3], "modelos": [{"id": "a", "pronostico": puntos}]})
    assert calidad.revisar_modelos() == []
    escribir_json(rutas.GOLD / "modelos/v.json", {"horizontes": [1, 3], "modelos": [{"id": "a", "pronostico": []}]})
    escribir_json(rutas.GOLD / "modelos/w.json", {"horizontes": [1, 6], "modelos": [{"id": "a", "pronostico": puntos}]})
    escribir_json(rutas.GOLD / "modelos/x.json", {"horizontes": [1], "modelos": []})
    errores = calidad.revisar_modelos()
    assert [e["clave"] for e in errores] == ["modelos/v.json", "modelos/w.json", "modelos/x.json"]
    assert "vacío" in errores[0]["detalle"] and "3 puntos" in errores[1]["detalle"]


def test_main_does_not_write_gold_when_it_is_broken(lago, monkeypatch, tmp_path):
    monkeypatch.delenv("GITHUB_STEP_SUMMARY", raising=False)
    escribir_json(rutas.SILVER / "catalogo.json", {"series": []})
    issue = tmp_path / "issue.md"
    assert calidad.main(["--issue", str(issue)], hoy=HOY) == 1  # gold vacío: faltan archivos
    assert not (rutas.GOLD / "calidad.json").exists()
    assert "Errores" in issue.read_text(encoding="utf-8")


def test_main_writes_report_and_removes_issue_when_all_is_well(lago, monkeypatch, tmp_path):
    monkeypatch.delenv("GITHUB_STEP_SUMMARY", raising=False)
    monkeypatch.setattr(calidad, "revisar_fuentes_atrasadas", lambda hoy: [])
    _gold_minimo()
    escribir_json(rutas.SILVER / "catalogo.json", {"series": []})
    issue = tmp_path / "issue.md"
    issue.write_text("avisos viejos", encoding="utf-8")
    assert calidad.main(["--issue", str(issue)], hoy=HOY) == 0
    assert json.loads((rutas.GOLD / "calidad.json").read_text(encoding="utf-8"))["avisos"] == []
    assert not issue.exists()


@pytest.mark.parametrize("nombre, contenido", [
    ("series/dolar.json", None), ("mundo/mundo_gini.json", None), ("paquetes/pib.json", None), ("desigualdad.json", None),
    ("paquetes/linea.json", {"x": SERIE}), ("semaforo.json", {"items": []}), ("proyecciones.json", {}),
])
def test_incomplete_gold_is_an_error(lago, nombre, contenido):
    _gold_minimo()
    if contenido is None:
        (rutas.GOLD / nombre).unlink()
    else:
        escribir_json(rutas.GOLD / nombre, contenido)
    assert {e["clave"] for e in calidad.revisar_gold()} == {nombre}


def test_solo_gold_checks_form_without_writing(lago, capsys):
    _gold_minimo()
    assert calidad.main(["--solo-gold"]) == 0
    assert not (rutas.GOLD / "calidad.json").exists()
    (rutas.GOLD / "semaforo.json").unlink()
    assert calidad.main(["--solo-gold"]) == 1
    assert "falta semaforo.json" in capsys.readouterr().out
