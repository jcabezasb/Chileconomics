"""Pruebas del importador de mercados de EE.UU. con respuestas armadas en la prueba (mismo formato que las reales)."""

import os
import sys
from datetime import date

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import import_mercados_eeuu as im  # noqa: E402

TREASURY_CSV = """Date,"1 Mo","1 Yr","2 Yr","3 Yr","5 Yr","10 Yr","30 Yr"
10/16/2026,4.12,4.46,4.74,4.82,4.89,5.09,5.43
10/15/2026,4.17,4.49,4.77,4.85,4.91,5.10,5.43
"""


def test_lee_la_curva_del_tesoro_con_fechas_iso():
    out = im.parse_treasury_csv(TREASURY_CSV, im.TREASURY_NOMINAL)
    assert out["ust_10"] == {"2026-10-16": 5.09, "2026-10-15": 5.10}
    assert out["ust_1"]["2026-10-15"] == 4.49


def test_columnas_que_faltan_quedan_vacias():
    out = im.parse_treasury_csv('Date,"5 YR"\n01/02/2003,1.75\n', im.TREASURY_REAL)
    assert out == {"tips_5": {"2003-01-02": 1.75}, "tips_10": {}}


def test_lee_la_tasa_efectiva_y_el_rango_de_la_fed():
    payload = {"refRates": [
        {"effectiveDate": "2026-10-16", "type": "EFFR", "percentRate": 3.88, "targetRateFrom": 3.75, "targetRateTo": 4.0},
        {"effectiveDate": "2026-10-15", "type": "EFFR", "percentRate": None},
    ]}
    out = im.parse_effr(payload)
    assert out == {"effr": {"2026-10-16": 3.88}, "fed_low": {"2026-10-16": 3.75}, "fed_high": {"2026-10-16": 4.0}}


def test_fred_ignora_los_dias_sin_dato():
    text = "observation_date,VIXCLS\n2026-10-15,19.5\n2026-10-16,.\n2026-10-17,\n"
    assert im.parse_fred_csv(text) == {"2026-10-15": 19.5}


def test_anos_a_descargar_se_corrigen_solos_tras_una_caida():
    today = date(2026, 10, 23)
    # Primera vez: todos los años.
    assert im.years_to_fetch(set(), 2015, today) == list(range(2015, 2027))
    # Al día: el año pasado y el actual.
    assert im.years_to_fetch(set(range(2015, 2027)), 2015, today) == [2025, 2026]
    # Caída larga: el último año guardado (2023, quizás incompleto) y todo lo que sigue.
    assert im.years_to_fetch(set(range(2015, 2024)), 2015, today) == [2023, 2024, 2025, 2026]
    # Un año perdido en el medio también se recupera.
    assert im.years_to_fetch(set(range(2015, 2027)) - {2019}, 2015, today) == [2019, 2025, 2026]


class FakeResponse:
    def __init__(self, content):
        self.content = content.encode()

    def raise_for_status(self):
        pass


def fake_get(responses):
    def get(url):
        for fragment, content in responses.items():
            if fragment in url:
                if isinstance(content, Exception):
                    raise content
                return FakeResponse(content)
        raise im.requests.HTTPError(f"sin respuesta para {url}")
    return get


def test_main_guarda_bronze_por_ano_y_arma_silver(lago, monkeypatch):
    effr = '{"refRates": [{"effectiveDate": "2026-10-16", "percentRate": 3.88, "targetRateFrom": 3.75, "targetRateTo": 4.0}]}'
    monkeypatch.setattr(im, "get", fake_get({
        "type=daily_treasury_yield_curve": TREASURY_CSV,
        "type=daily_treasury_real_yield_curve": 'Date,"5 YR","10 YR"\n10/16/2026,1.5,1.9\n',
        "newyorkfed": effr,
        "fred": "observation_date,X\n2026-10-15,19.5\n",
    }))
    monkeypatch.setattr(im, "START", "2025-01-01")
    monkeypatch.setattr(im, "NYFED_START", 2025)
    assert im.main(date(2026, 10, 23)) == 0
    recursos = im.bronze.recursos("mercados_eeuu", "csv", "git")
    assert "tesoro_nominal_2025" in recursos and "tesoro_real_2026" in recursos and "fred_VIXCLS" in recursos
    assert im.silver.leer("mercados_eeuu", "ust_10.json")["datos"] == [
        {"date": "2026-10-15", "value": 5.1}, {"date": "2026-10-16", "value": 5.09}]
    assert im.silver.leer("mercados_eeuu", "effr.json")["datos"] == [{"date": "2026-10-16", "value": 3.88}]
    estado = im.silver.estado("mercados_eeuu")["fuentes"]
    assert estado["treasury"]["checked_at"] == "2026-10-23"
    assert estado["fred"]["series"] == ["dolar_global", "vix"]


def test_fuente_que_falla_conserva_su_fecha_de_revision(lago, monkeypatch):
    test_main_guarda_bronze_por_ano_y_arma_silver(lago, monkeypatch)
    monkeypatch.setattr(im, "get", fake_get({"fred": "observation_date,X\n2026-10-15,19.5\n"}))
    assert im.main(date(2026, 10, 24)) == 1
    estado = im.silver.estado("mercados_eeuu")["fuentes"]
    assert estado["treasury"]["checked_at"] == "2026-10-23"
    assert estado["fred"]["checked_at"] == "2026-10-24"
    assert im.silver.leer("mercados_eeuu", "ust_10.json")["datos"][-1] == {"date": "2026-10-16", "value": 5.09}
