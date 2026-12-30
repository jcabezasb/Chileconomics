"""Pruebas de la búsqueda por título en el catálogo del Banco Central."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import pytest  # noqa: E402
import requests  # noqa: E402

import buscar_series  # noqa: E402
from buscar_series import coincide  # noqa: E402

SERIE = {
    "seriesId": "X.1",
    "spanishTitle": "Inversión directa en Chile, Canadá",
    "englishTitle": "Direct investment in Chile, Canada",
}


def test_ignora_tildes_y_mayusculas():
    assert coincide(SERIE, ["INVERSION", "canada"])


def test_exige_todas_las_palabras():
    assert not coincide(SERIE, ["inversion", "japon"])


def test_si_la_api_falla_el_error_no_muestra_las_credenciales(monkeypatch):
    def caida(url, params, timeout):
        raise requests.ConnectionError(f"Max retries exceeded with url: {url}?user={params['user']}&pass={params['pass']}")
    monkeypatch.setattr(requests, "get", caida)
    monkeypatch.setattr(buscar_series, "load_dotenv", lambda: None)
    monkeypatch.setenv("BCCH_USER", "yo@correo.cl")
    monkeypatch.setenv("BCCH_PASSWORD", "secreta")
    monkeypatch.setattr(sys, "argv", ["buscar_series.py", "cobre"])
    with pytest.raises(SystemExit) as salida:
        buscar_series.main()
    assert "ConnectionError" in str(salida.value) and "secreta" not in str(salida.value)


def test_busca_tambien_en_ingles():
    assert coincide(SERIE, ["direct investment"])
