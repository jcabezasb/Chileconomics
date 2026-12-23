"""Pruebas de la biblioteca: que cada ficha publicada esté completa y que el lector rechace las que no."""

import json
from pathlib import Path

import pytest

import biblioteca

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
    assert [ficha["id"] for ficha in fichas] == ["ipom-2026-12", "ipom-2026-09", "ipom-2026-06"]


def test_published_records_use_series_of_the_catalog():
    catalogo = json.loads((RAIZ / "public/data/gold/catalogo.json").read_text(encoding="utf-8"))
    claves = {serie["clave"] for serie in catalogo["series"]}
    for ficha in biblioteca.leer_fichas():
        assert set(ficha["series"]) <= claves, ficha["id"]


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
    ("https://www", "https://[www", "informe.md: enlace no es un enlace https"),
    ("fecha: 2026-06-17", "fecha: junio", "fecha no es válido"),
    ("fecha: 2026-06-17", "fecha: 2026-13-45", "informe.md: los datos del documento no son"),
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
        biblioteca.leer_texto(FICHA.replace(antes, despues), "informe.md")


def test_rejects_repeated_topics():
    with pytest.raises(biblioteca.FichaInvalida, match="está repetido"):
        biblioteca.leer_texto(FICHA + "\n## Inflación\n\n- Otra idea. (p. 5)\n", "informe.md")
