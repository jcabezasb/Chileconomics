"""Pruebas de la configuración de series y de la sincronización (sin llamar a la API real)."""

import json
import os
import sys
from datetime import date

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import bcch_shared  # noqa: E402
import sync_bcch_data  # noqa: E402
from lago import bronze, silver  # noqa: E402


def test_config_keys_and_ids_are_unique():
    config = bcch_shared.SERIES_CONFIG
    ids = [entry["id"] for entry in config.values()]
    assert len(ids) == len(set(ids))
    regional = len(bcch_shared.REGIONS) * (7 + len(bcch_shared.PIB_ACTIVITIES))
    ied = 1 + len(bcch_shared.IED_REGION_GROUPS)
    eee = len(bcch_shared.eee_pib_years())
    comercio = len(bcch_shared.COMERCIO_EXTERIOR)
    assert len(config) == len(bcch_shared.NATIONAL_SERIES) + regional + ied + eee + comercio


def test_comercio_exterior_codes_follow_bde_patterns():
    config = bcch_shared.SERIES_CONFIG
    assert config["expo_total"]["id"] == "F068.B1.FLU.Z.0.C.N.Z.Z.Z.Z.6.0.M"
    assert config["expo_cobre"]["id"] == "F068.B1.FLU.A1.0.C.N.Z.Z.Z.Z.6.0.M"
    assert config["impo_total"]["id"] == "F068.B1.FLU.Z.0.M.N.0.Z.Z.Z.6.0.M"
    assert config["impo_total_fob"]["id"] == "F068.B1.FLU.Z.0.D.N.0.T.Z.Z.6.0.M"
    assert config["impo_diesel"]["id"] == "F068.B1.FLU.P4.0.M.N.G.Z.Z.Z.6.0.M"
    assert config["expo_cuci_01"]["id"] == "F068.U1.FLU.H01.0.C.Z.Z.Z.Z.Z.6.0.M"
    assert all(config[clave]["frequency"] == "M" for clave in bcch_shared.COMERCIO_EXTERIOR)


def test_comercio_exterior_parents_are_in_the_same_group():
    grupos = {"exportaciones": 73, "importaciones": 53, "cuci": 40}
    ubicaciones = bcch_shared.COMERCIO_EXTERIOR
    assert {g: sum(1 for u in ubicaciones.values() if u["grupo"] == g) for g in grupos} == grupos
    for clave, ubicacion in ubicaciones.items():
        padre = ubicacion["padre"]
        assert padre is None or ubicaciones[padre]["grupo"] == ubicacion["grupo"], clave
    assert ubicaciones["expo_cobre_catodos"]["padre"] == "expo_cobre"
    assert ubicaciones["expo_cobre"]["padre"] == "expo_mineria"
    assert ubicaciones["expo_total"]["padre"] is None
    catalogo = bcch_shared.SERIES_CATALOGO
    assert catalogo["expo_cobre_catodos"]["nombre"] == "Exportaciones de cátodos de cobre"
    assert "Es parte de «cobre»." in catalogo["expo_cobre_catodos"]["descripcion"]
    assert catalogo["impo_total_fob"]["unidad"] == "millones de dólares FOB"  # reemplaza a la plantilla (CIF)


def test_regional_codes_follow_bde_patterns():
    config = bcch_shared.SERIES_CONFIG
    assert config["pib_reg_RM"]["id"] == "F035.PIB.FLU.R.CLP.2018.Z.Z.Z.13.0.T"
    assert config["pob_reg_RM_m"]["id"] == "F049.POBRM.STO.INE.MT.A"
    assert config["labor_ocu_reg_VIII"]["id"] == "F049.OCU.PMT.INE9.18N.M"
    assert config["pib_reg_I_mineria"]["id"] == "F035.PIB.FLU.R.CLP.2018.03.21.Z.01.0.T"


def test_ied_codes_follow_bde_patterns():
    config = bcch_shared.SERIES_CONFIG
    assert config["ied_total"]["id"] == "F068.G1.STO.Z.IED.Z.Z.Z.Z.CL.IED.6.TPA.A"
    assert config["ied_reg_RM"]["id"] == "F068.G1.STO.Z.IED.Z.Z.Z.Z.CL.IED.6.RM.A"
    assert config["ied_reg_XVI_VIII_IX"]["id"] == "F068.G1.STO.Z.IED.Z.Z.Z.Z.CL.IED.6.RVIIIRXVIRIX.A"
    assert config["ied_reg_no_asignado"]["frequency"] == "A"


def test_eee_codes_follow_bde_patterns():
    from datetime import date

    assert bcch_shared.eee_pib_code(2012) == "F089.PIB.V12.31.M"
    assert bcch_shared.eee_pib_code(2018) == "F089.PIB.V12.81.M"
    assert bcch_shared.eee_pib_code(2026) == "F089.PIB.V12.2026.M"
    assert list(bcch_shared.eee_pib_years(date(2026, 10, 1)))[-1] == 2029
    assert bcch_shared.SERIES_CONFIG["eee_pib_2010"]["id"] == "F089.PIB.V12.22.M"


def test_frontend_keys_exist_in_config():
    """Las claves que usa src/data/seriesKeys.js deben estar en la configuración."""
    keys_file = os.path.join(os.path.dirname(__file__), "..", "..", "src", "data", "seriesKeys.js")
    with open(keys_file, encoding="utf-8") as file:
        source = file.read()
    national = [line.split("'")[1] for line in source.split("export const SERIES")[1].split("};")[0].splitlines() if "'" in line]
    missing = [key for key in national if key not in bcch_shared.SERIES_CONFIG]
    assert not missing


def respuesta(observaciones, codigo=0):
    # Como la API real: en Latin-1 y con tildes en el nombre de la serie.
    return json.dumps({"Codigo": codigo, "Descripcion": "Success" if codigo == 0 else "Error", "Series": {
        "descripEsp": "Producción minería", "seriesId": "X",
        "Obs": [{"indexDateString": d, "value": v, "statusCode": "OK"} for d, v in observaciones],
    }, "SeriesInfos": []}, ensure_ascii=False).encode("latin-1")


class FakeResponse:
    def __init__(self, content):
        self.content = content

    def raise_for_status(self):
        pass

    def json(self):
        return json.loads(self.content.decode("latin-1"))


class FakeSession:
    def __init__(self, responses):
        self.responses = responses
        self.params = []

    def get(self, url, params, timeout):
        self.params.append(params)
        response = self.responses.get(params["timeseries"])
        if isinstance(response, Exception):
            raise response
        return FakeResponse(response)


def test_latin1_response_is_read():
    assert sync_bcch_data.leer_respuesta(respuesta([("01-01-2024", "5")])) == [{"date": "2024-01-01", "value": 5.0}]


@pytest.fixture
def run_sync(lago, monkeypatch):
    monkeypatch.setattr(sync_bcch_data, "RETRIES", 0)
    monkeypatch.setattr(sync_bcch_data, "load_dotenv", lambda: None)
    monkeypatch.setattr(sync_bcch_data, "descargar_catalogos", lambda usuario, clave: [])  # sin catálogo: baja todo
    monkeypatch.setenv("BCCH_USER", "usuario")
    monkeypatch.setenv("BCCH_PASSWORD", "clave")
    monkeypatch.setattr(sync_bcch_data, "SERIES_CONFIG", {
        "a": {"id": "ID.A", "name": "A", "frequency": "M"},
        "b": {"id": "ID.B", "name": "B", "frequency": "M"},
    })

    def run(responses, previous=None):
        for key, data in (previous or {}).items():
            silver.escribir("bcch", f"{key}.json", {"clave": key, "datos": data})
        session = FakeSession(responses)
        monkeypatch.setattr(sync_bcch_data.requests, "Session", lambda: session)
        code = sync_bcch_data.sync_data()
        data = {key: (silver.leer("bcch", f"{key}.json") or {}).get("datos") for key in ("a", "b")}
        return code, data, session

    return run


def test_sync_writes_bronze_and_silver(run_sync, lago):
    code, data, session = run_sync({
        "ID.A": respuesta([("01-01-2024", "NaN"), ("01-02-2024", "1.123456789"), ("01-03-2024", "NaN")]),
        "ID.B": respuesta([("01-01-2024", "5")]),
    })
    assert code == 0
    assert data["a"] == [{"date": "2024-02-01", "value": 1.123457}, {"date": "2024-03-01", "value": None}]
    assert data["b"] == [{"date": "2024-01-01", "value": 5.0}]
    assert (lago / "bronze" / "bcch" / "a.json").read_bytes() == respuesta(
        [("01-01-2024", "NaN"), ("01-02-2024", "1.123456789"), ("01-03-2024", "NaN")])
    assert session.params[0] == {"user": "usuario", "pass": "clave", "firstdate": "", "lastdate": "",
                                 "timeseries": "ID.A", "function": "GetSeries"}
    assert silver.estado("bcch")["actualizado"]


def test_unchanged_response_does_not_create_a_new_version(run_sync):
    responses = {"ID.A": respuesta([("01-01-2024", "1")]), "ID.B": respuesta([("01-01-2024", "2")])}
    run_sync(responses)
    run_sync(responses)
    assert len(bronze.leer_registro("bcch")) == 2


def test_revisar_otra_vez_el_mismo_dia_no_cambia_nada(run_sync, lago):
    # Con la hora en el estado, cada corrida hacía commit y publicaba el sitio aunque no hubiera datos nuevos.
    respuestas = {"ID.A": respuesta([("01-01-2024", "1")]), "ID.B": respuesta([("01-01-2024", "2")])}
    run_sync(respuestas)
    assert date.fromisoformat(silver.estado("bcch")["actualizado"])
    antes = {ruta: ruta.read_bytes() for ruta in lago.rglob("*") if ruta.is_file()}
    run_sync(respuestas)
    assert {ruta: ruta.read_bytes() for ruta in lago.rglob("*") if ruta.is_file()} == antes


def test_failed_series_above_threshold_writes_nothing(run_sync, lago):
    previous = {"a": [{"date": "2023-01-01", "value": 1}], "b": [{"date": "2023-01-01", "value": 2}]}
    # 1 de 2 falla = 50% > umbral: no se escribe
    code, data, _ = run_sync({"ID.A": RuntimeError("caída"), "ID.B": respuesta([("01-01-2024", "3")])}, previous)
    assert code == 1
    assert data == previous
    assert not (lago / "bronze").exists()


def test_failed_series_below_threshold_is_preserved(run_sync, monkeypatch):
    monkeypatch.setattr(sync_bcch_data, "MAX_FAILURE_SHARE", 0.6)
    previous = {"a": [{"date": "2023-01-01", "value": 1}], "b": [{"date": "2023-01-01", "value": 2}]}
    code, data, _ = run_sync({"ID.A": respuesta([], codigo=-50), "ID.B": respuesta([("01-01-2024", "3")])}, previous)
    assert code == 0
    assert data["a"] == [{"date": "2023-01-01", "value": 1}]
    assert data["b"] == [{"date": "2024-01-01", "value": 3.0}]


# --- Bajar solo lo que cambió ----------------------------------------------------------------------

SERIES = {"a": {"id": "ID.A"}, "b": {"id": "ID.B"}}


@pytest.mark.parametrize("actualizadas, bajadas, esperado", [
    ({"ID.A": "2026-12-20", "ID.B": "2026-12-20"}, {"a": "2026-12-22", "b": "2026-12-22"}, []),
    ({"ID.A": "2026-12-23", "ID.B": "2026-12-20"}, {"a": "2026-12-22", "b": "2026-12-22"}, ["a"]),
    # El catálogo trae el día, no la hora: si cambió el mismo día de la descarga, puede haber sido después.
    ({"ID.A": "2026-12-22", "ID.B": "2026-12-20"}, {"a": "2026-12-22", "b": "2026-12-22"}, ["a"]),
    ({"ID.B": "2026-12-20"}, {"a": "2026-12-22", "b": "2026-12-22"}, ["a"]),  # no está en el catálogo
    ({"ID.A": "2026-12-20", "ID.B": "2026-12-20"}, {"b": "2026-12-22"}, ["a"]),  # nunca se bajó
    ({"ID.A": "2026-01-01", "ID.B": "2026-01-01"}, {"a": "2026-12-16", "b": "2026-12-22"}, ["a"]),  # más de 7 días
    ({}, {"a": "2026-12-22", "b": "2026-12-22"}, ["a", "b"]),  # falló el catálogo
])
def test_por_bajar(actualizadas, bajadas, esperado):
    assert sync_bcch_data.por_bajar(SERIES, actualizadas, bajadas, date(2026, 12, 24)) == esperado


def test_solo_se_baja_lo_que_cambio(run_sync, monkeypatch):
    respuestas = {"ID.A": respuesta([("01-01-2024", "1")]), "ID.B": respuesta([("01-01-2024", "2")])}
    run_sync(respuestas)
    catalogo = [("MONTHLY", [{"seriesId": "ID.A", "updatedAt": "31-12-2099"}, {"seriesId": "ID.B", "updatedAt": "01-01-2024"}])]
    monkeypatch.setattr(sync_bcch_data, "descargar_catalogos", lambda usuario, clave: catalogo)
    code, data, session = run_sync({**respuestas, "ID.A": respuesta([("01-01-2024", "1"), ("01-02-2024", "3")])})
    assert code == 0
    assert [p["timeseries"] for p in session.params] == ["ID.A"]
    assert data["a"][-1] == {"date": "2024-02-01", "value": 3.0} and data["b"] == [{"date": "2024-01-01", "value": 2.0}]


def test_una_serie_que_falla_se_vuelve_a_pedir(run_sync, monkeypatch):
    monkeypatch.setattr(sync_bcch_data, "MAX_FAILURE_SHARE", 0.6)
    respuestas = {"ID.A": respuesta([("01-01-2024", "1")]), "ID.B": respuesta([("01-01-2024", "2")])}
    run_sync(respuestas)
    catalogo = [("MONTHLY", [{"seriesId": "ID.A", "updatedAt": "31-12-2099"}, {"seriesId": "ID.B", "updatedAt": "01-01-2024"}])]
    monkeypatch.setattr(sync_bcch_data, "descargar_catalogos", lambda usuario, clave: catalogo)
    silver.guardar_estado("bcch", {**silver.estado("bcch"), "actualizado": "2020-01-01 00:00:00"})
    code, _, session = run_sync({"ID.A": RuntimeError("caída")})
    # Lo único que cambió no se pudo bajar: la fuente no cuenta como revisada (así avisa si sigue fallando).
    assert code == 0 and len(session.params) == 1
    assert silver.estado("bcch")["actualizado"] == "2020-01-01 00:00:00"


def test_fecha_con_formato_raro_se_ignora():
    assert sync_bcch_data.leer_respuesta(respuesta([("2024-01-01", "1"), ("01-13-2024", "2"), ("01-02-2024", "3")])) == [
        {"date": "2024-02-01", "value": 3.0}]


@pytest.fixture
def run_sync_diez(run_sync, monkeypatch):
    """Diez series que ya tenían datos."""
    series = {clave: {"id": f"ID.{clave.upper()}", "name": clave, "frequency": "M"} for clave in "abcdefghij"}
    monkeypatch.setattr(sync_bcch_data, "SERIES_CONFIG", series)
    previas = {clave: [{"date": "2023-01-01", "value": 1}] for clave in series}
    return lambda respuestas: run_sync(respuestas, previas)


def test_con_la_api_colgada_se_rinde_tras_varias_fallas_seguidas(run_sync_diez, lago, capsys):
    buena, caida = respuesta([("01-01-2024", "3")]), RuntimeError("timeout")
    code, _, session = run_sync_diez({"ID.A": buena, **{f"ID.{c}": caida for c in "BCDEFGHIJ"}})
    assert code == 1 and len(session.params) == 1 + sync_bcch_data.MAX_STRAIGHT_FAILURES
    assert "no responde" in capsys.readouterr().out
    assert not (lago / "bronze").exists()


def test_fallas_salteadas_o_series_que_no_existen_no_cortan_la_descarga(run_sync_diez, monkeypatch):
    monkeypatch.setattr(sync_bcch_data, "MAX_FAILURE_SHARE", 0.9)
    buena, caida, no_existe = respuesta([("01-01-2024", "3")]), RuntimeError("timeout"), respuesta([], codigo=-50)
    code, _, session = run_sync_diez({f"ID.{c}": caida if c in "ACEG" else no_existe if c in "BIJ" else buena
                                      for c in "ABCDEFGHIJ"})
    assert code == 0 and len(session.params) == 10


def test_con_la_clave_rechazada_no_se_insiste(run_sync_diez, monkeypatch, capsys):
    rechazo = respuesta([], codigo=-5)
    code, _, session = run_sync_diez({f"ID.{c}": rechazo for c in "ABCDEFGHIJ"})
    assert code == 1 and len(session.params) == 1
    assert "rechazó las credenciales" in capsys.readouterr().out

    def catalogo(usuario, clave):
        raise sync_bcch_data.CredencialesRechazadas("usuario o contraseña inválidos")
    monkeypatch.setattr(sync_bcch_data, "descargar_catalogos", catalogo)
    code, _, session = run_sync_diez({})
    assert code == 1 and session.params == []


def test_fechas_desordenadas_se_ordenan_y_repetidas_se_rechazan(run_sync, monkeypatch):
    al_reves = respuesta([("01-03-2024", "3"), ("01-02-2024", "2"), ("01-01-2024", "NaN")])
    assert sync_bcch_data.leer_respuesta(al_reves) == [{"date": "2024-02-01", "value": 2.0}, {"date": "2024-03-01", "value": 3.0}]
    monkeypatch.setattr(sync_bcch_data, "MAX_FAILURE_SHARE", 0.6)
    previas = {clave: [{"date": "2024-01-01", "value": 1}] for clave in "ab"}
    repetida = respuesta([("01-01-2024", "1"), ("01-02-2024", "2"), ("01-02-2024", "3")])
    code, data, _ = run_sync({"ID.A": repetida, "ID.B": respuesta([("01-01-2024", "5")])}, previas)
    assert code == 0 and data["a"] == previas["a"] and data["b"][0]["value"] == 5.0


def test_los_errores_no_muestran_las_credenciales(run_sync, capsys):
    run_sync({"ID.A": RuntimeError("500 for url: https://api?user=usuario&pass=clave"), "ID.B": respuesta([("01-01-2024", "2")])})
    salida = capsys.readouterr().out
    assert "ERROR: RuntimeError" in salida and "pass=" not in salida


@pytest.fixture
def run_sync_con_aparte(run_sync, monkeypatch):
    """Cuatro series: a y b principales; c y d en el grupo que se cuenta aparte (como comercio exterior)."""
    monkeypatch.setattr(sync_bcch_data, "SERIES_CONFIG", {
        clave: {"id": f"ID.{clave.upper()}", "name": clave, "frequency": "M"} for clave in "abcd"})
    monkeypatch.setattr(sync_bcch_data, "GRUPO_APARTE", {"c", "d"})
    monkeypatch.setattr(sync_bcch_data, "MAX_FAILURE_SHARE", 0.3)

    def run(responses):
        previous = {clave: [{"date": "2023-01-01", "value": 1}] for clave in "abcd"}
        code, _, session = run_sync(responses, previous)
        return code, {clave: silver.leer("bcch", f"{clave}.json")["datos"] for clave in "abcd"}

    return run


def test_falla_del_grupo_aparte_no_frena_las_demas(run_sync_con_aparte):
    # c falla y d responde: 1 de 2 en el grupo aparte = 50% > 30%. Las principales se publican; c y d se
    # conservan juntas en su versión anterior (no queda un lote de comercio exterior a medias).
    nuevo = respuesta([("01-01-2024", "3")])
    code, data = run_sync_con_aparte({"ID.A": nuevo, "ID.B": nuevo, "ID.C": RuntimeError("caída"), "ID.D": nuevo})
    assert code == 0
    assert data["a"] == data["b"] == [{"date": "2024-01-01", "value": 3.0}]
    assert data["c"] == data["d"] == [{"date": "2023-01-01", "value": 1}]


def test_fecha_del_grupo_aparte_solo_avanza_si_se_actualizo(run_sync_con_aparte):
    nuevo = respuesta([("01-01-2024", "3")])
    todas = {"ID.A": nuevo, "ID.B": nuevo, "ID.C": nuevo, "ID.D": nuevo}
    ayer = "2020-01-01 00:00:00"
    silver.guardar_estado("bcch", {"actualizado": ayer})
    run_sync_con_aparte({**todas, "ID.C": RuntimeError("caída")})  # c y d se conservan
    estado = silver.estado("bcch")
    assert estado["actualizado"] > ayer and estado["comercio_exterior_actualizado"] == ayer
    run_sync_con_aparte(todas)
    estado = silver.estado("bcch")
    assert estado["comercio_exterior_actualizado"] == estado["actualizado"]


def test_el_grupo_aparte_no_ayuda_a_pasar_el_tope(run_sync_con_aparte):
    # a falla: 1 de 2 principales = 50% > 30%. Contando c y d sería 1 de 4 = 25%, bajo el tope: las series
    # de comercio exterior no deben diluir las fallas de las que el sitio sí muestra. Se aborta.
    nuevo = respuesta([("01-01-2024", "3")])
    code, data = run_sync_con_aparte({"ID.A": RuntimeError("caída"), "ID.B": nuevo, "ID.C": nuevo, "ID.D": nuevo})
    assert code == 1
    assert all(serie == [{"date": "2023-01-01", "value": 1}] for serie in data.values())


def test_api_error_codes_raise():
    with pytest.raises(sync_bcch_data.ErrorApi):
        sync_bcch_data.descargar_serie(FakeSession({"ID": respuesta([], codigo=-5)}), "u", "c", "ID")


def test_missing_credentials_fails(run_sync, monkeypatch):
    monkeypatch.delenv("BCCH_USER")
    assert sync_bcch_data.sync_data() == 1


def test_truncated_response_keeps_previous_history(run_sync, monkeypatch):
    monkeypatch.setattr(sync_bcch_data, "MAX_FAILURE_SHARE", 0.6)
    historia = [{"date": f"2023-{mes:02d}-01", "value": float(mes)} for mes in range(1, 11)]
    previous = {"a": historia, "b": [{"date": "2023-01-01", "value": 2}]}
    # "a" llega con 2 de sus 10 datos: se trata como falla y se conserva la historia completa.
    code, data, _ = run_sync({"ID.A": respuesta([("01-11-2023", "11"), ("01-12-2023", "12")]),
                              "ID.B": respuesta([("01-01-2023", "2"), ("01-02-2023", "3")])}, previous)
    assert code == 0
    assert data["a"] == historia
    assert data["b"][-1] == {"date": "2023-02-01", "value": 3.0}


# --- Series que son la suma de sus partes ----------------------------------------------------------

SUMAS = {"tolerancia": 0.01, "proporcion_minima": 0.95, "minimo_meses": 24, "maxima_diferencia": 0.10}


def _mensual(valores):
    return [{"date": f"{2020 + i // 12}-{i % 12 + 1:02d}-01", "value": v} for i, v in enumerate(valores)]


def test_filler_value_in_a_sum_of_parts_is_discarded():
    # Como las secciones CUCI en noviembre de 2026: la sección siempre fue la suma de sus divisiones y el
    # mes nuevo llegó con un valor de relleno.
    a, b = [100.0 + i for i in range(36)], [50.0 + i for i in range(36)]
    seccion = [x + y for x, y in zip(a, b, strict=True)]
    seccion[-1] = 0.008792
    series = {"sec": _mensual(seccion), "a": _mensual(a), "b": _mensual(b)}
    descartados = sync_bcch_data.descartar_sumas_inconsistentes(series, {"sec": ["a", "b"]}, SUMAS)
    assert descartados == [("sec", "2022-12-01", 0.008792, 220.0)]
    assert series["sec"][-1]["value"] is None and series["sec"][-2]["value"] == 218.0


def test_partial_breakdowns_are_not_treated_as_sums():
    # "Fruta" detalla solo algunas frutas: nunca coincide con la suma, así que no se descarta nada.
    a = [100.0 + i for i in range(36)]
    fruta = [x * 1.5 for x in a]
    fruta[-1] = 1.0
    series = {"fruta": _mensual(fruta), "a": _mensual(a)}
    assert sync_bcch_data.descartar_sumas_inconsistentes(series, {"fruta": ["a"]}, SUMAS) == []
    assert series["fruta"][-1]["value"] == 1.0


def test_small_differences_in_a_sum_are_kept():
    # La minería se aleja hasta 2,4% de la suma de sus productos: es redondeo o revisión, no un error.
    a = [100.0] * 36
    total = [100.0] * 35 + [103.0]
    series = {"total": _mensual(total), "a": _mensual(a)}
    assert sync_bcch_data.descartar_sumas_inconsistentes(series, {"total": ["a"]}, SUMAS) == []


def test_sums_need_every_part_and_enough_months():
    a, b = _mensual([100.0] * 36), _mensual([50.0] * 36)
    sola = {"sec": _mensual([150.0] * 35 + [0.01]), "a": a}  # no llegó una de las partes: no se puede comparar
    assert sync_bcch_data.descartar_sumas_inconsistentes(sola, {"sec": ["a", "b"]}, SUMAS) == []
    corta = {"sec": _mensual([150.0] * 22 + [0.01]), "a": a, "b": b}  # 23 meses: menos que el mínimo
    # Con tan poca historia no se sabe si es una suma, aunque casi todos los meses coincidan.
    assert sync_bcch_data.descartar_sumas_inconsistentes(corta, {"sec": ["a", "b"]}, SUMAS) == []
    assert corta["sec"][-1]["value"] == 0.01


def test_months_without_a_value_are_not_compared_with_the_sum():
    # Un mes sin dato en la suma y otro sin dato en una parte: se saltan, y el valor de relleno igual se descarta.
    seccion, parte = [150.0] * 35 + [0.01], [100.0] * 36
    seccion[5] = None
    parte[7] = None
    seccion[7] = 9.0
    series = {"sec": _mensual(seccion), "a": _mensual(parte), "b": _mensual([50.0] * 36)}
    assert sync_bcch_data.descartar_sumas_inconsistentes(series, {"sec": ["a", "b"]}, SUMAS) == [
        ("sec", "2022-12-01", 0.01, 150.0)]
    assert series["sec"][7]["value"] == 9.0


def test_a_series_that_matches_only_some_months_is_not_a_sum():
    # Coincide 30 de 36 meses (83%, menos que el 95% exigido): los que se alejan se conservan.
    series = {"total": _mensual([100.0] * 30 + [150.0] * 6), "a": _mensual([100.0] * 36)}
    assert sync_bcch_data.descartar_sumas_inconsistentes(series, {"total": ["a"]}, SUMAS) == []
    assert series["total"][-1]["value"] == 150.0
