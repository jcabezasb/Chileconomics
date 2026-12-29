"""Pruebas de la biblioteca: que cada ficha publicada esté completa y que el lector rechace las que no."""

import json
from pathlib import Path

import pytest

import biblioteca
import construir_gold

RAIZ = Path(__file__).resolve().parents[2]
FICHA = """---
titulo: Informe de prueba
nombre_corto: Informe junio
institucion: Banco Central de Chile
fecha: 2026-06-17
enlace: https://www.bcentral.cl/informe
tipo: informe oficial
paginas: 50
desfase_pdf: 1
series: [ipc_general]
---

## Inflación

- La inflación subió por los
  combustibles. (p. 4, 31-32)
"""


def test_published_records_are_complete():
    fichas = biblioteca.leer_fichas()
    assert [ficha["id"] for ficha in fichas] == [
        "ipom-2026-12", "ipc-ine-2026-12", "empleo-ine-2026-11", "cfa-bases-fiscales-2026-11",
        "cfa-congreso-2026-10", "finanzas-publicas-2026-10", "ipom-2026-09", "ipom-2026-06",
        "ipom-2026-03", "ipom-2025-12", "ipom-2025-09", "ipom-2025-06", "ipom-2024-09", "ipom-2024-03",
        "ipom-2023-09", "ipom-2023-03", "ipom-2022-09", "ipom-2020-06", "ipom-2020-03", "ipom-2019-12",
        "ipom-2019-09", "ipom-2017-06", "ipom-2016-09", "ipom-2015-12", "ipom-2015-03", "ipom-2014-12",
        "ipom-2014-06"]


def test_published_records_use_series_of_the_catalog():
    catalogo = json.loads((RAIZ / "public/data/gold/catalogo.json").read_text(encoding="utf-8"))
    claves = {serie["clave"] for serie in catalogo["series"]}
    for ficha in biblioteca.leer_fichas():
        assert set(ficha["series"]) <= claves, ficha["id"]


def test_every_topic_chart_is_a_series_of_the_catalog():
    catalogo = json.loads((RAIZ / "public/data/gold/catalogo.json").read_text(encoding="utf-8"))
    claves = {serie["clave"] for serie in catalogo["series"]} | {item["id"] for item in catalogo["indicadores"]}
    sitio = biblioteca.formato_sitio()
    assert set(sitio["grafico_por_tema"]) <= set(sitio["temas"])
    assert set(sitio["grafico_por_tema"].values()) <= claves


def test_published_gold_matches_the_records():
    gold = json.loads((RAIZ / "public/data/gold/biblioteca.json").read_text(encoding="utf-8"))
    assert gold == biblioteca.formato_sitio(), "falta correr npm run construir-gold"


def test_reads_ideas_with_their_pages():
    ficha = biblioteca.leer_texto(FICHA, "informe-2026-06.md")
    assert ficha["id"] == "informe-2026-06"
    assert ficha["temas"] == {
        "inflacion": [{"texto": "La inflación subió por los combustibles.", "paginas": [4, 31, 32]}]
    }


@pytest.mark.parametrize(("antes", "despues", "mensaje"), [
    ("enlace: https://www.bcentral.cl/informe\n", "", "falta enlace"),
    ("https://www", "http://www", "no es un enlace https"),
    ("https://www", "https://[www", "informe-2026-06.md: enlace no es un enlace https"),
    ("desfase_pdf: 1", "desfase_pdf: 1\nenlace_pdf: https://www.bcentral.cl/a.pdf#page=1", "enlace_pdf no lleva #"),
    ("fecha: 2026-06-17", "fecha: junio", "fecha no es válido"),
    ("fecha: 2026-06-17", "fecha: 2026-13-45", "informe-2026-06.md: los datos del documento no son"),
    ("series: [ipc_general]", "series: []", "series no es válido"),
    ("tipo: informe oficial", "tipo: noticia", "el tipo 'noticia' no existe"),
    ("desfase_pdf: 1", "desfase_pdf: 1\nautor: X", "el campo autor no existe"),
    ("## Inflación", "## Clima", "no está en config/biblioteca.yaml"),
    (" (p. 4, 31-32)", "", "falta la página"),
    ("(p. 4, 31-32)", "(p. 50)", "la página 50 no existe"),
    ("(p. 4, 31-32)", "(p. 32-31)", "la página 32-31 no existe"),
])
def test_rejects_incomplete_records(antes, despues, mensaje):
    assert antes in FICHA
    with pytest.raises(biblioteca.FichaInvalida, match=mensaje):
        biblioteca.leer_texto(FICHA.replace(antes, despues), "informe-2026-06.md")


def test_rejects_repeated_topics():
    with pytest.raises(biblioteca.FichaInvalida, match="está repetido"):
        biblioteca.leer_texto(FICHA + "\n## Inflación\n\n- Otra idea. (p. 5)\n", "informe-2026-06.md")


@pytest.mark.parametrize("nombre", ["politica_monetaria-2027-03.md", "ipom.md", "ipom-２０２６-12.md", "2026-12-ipom.md",
                                    "IPoM-2026-12.md"])
def test_rejects_names_the_chat_cannot_cite(nombre):
    with pytest.raises(biblioteca.FichaInvalida, match="nombre del archivo"):
        biblioteca.leer_texto(FICHA, nombre)


def test_an_empty_library_is_published_empty(monkeypatch):
    monkeypatch.setattr(biblioteca, "leer_fichas", lambda: [])
    assert biblioteca.formato_sitio()["documentos"] == []


@pytest.mark.parametrize(("contenido", "mensaje"), [
    (FICHA.replace("titulo: Informe de prueba\n", "").encode(), "falta titulo"),
    (FICHA.encode("latin-1"), "no está guardada en UTF-8"),
])
def test_an_invalid_record_does_not_stop_the_other_data(monkeypatch, capsys, tmp_path, contenido, mensaje):
    (tmp_path / "ipom-2026-12.md").write_bytes(contenido)
    leer = biblioteca.leer_fichas
    monkeypatch.setattr(biblioteca, "leer_fichas", lambda: leer(tmp_path))
    assert construir_gold.gold_biblioteca() is None  # se conserva el archivo anterior
    assert f"ipom-2026-12.md: {mensaje}" in capsys.readouterr().out
