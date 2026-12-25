"""Pruebas de la descarga de todas las fuentes a la vez."""

from types import SimpleNamespace

import pytest

import descargar_fuentes


@pytest.mark.parametrize("falla, codigo, aviso", [
    (None, 0, False),
    ("import_dipres.py", 0, True),  # una opcional: se publica el resto y queda un aviso
    (descargar_fuentes.OBLIGATORIA, 1, False),  # el Banco Central: no se publica nada
])
def test_solo_el_banco_central_frena_la_sincronizacion(monkeypatch, capsys, falla, codigo, aviso):
    monkeypatch.setattr(descargar_fuentes, "correr", lambda script: SimpleNamespace(
        stdout=f"salida de {script}", stderr="", returncode=int(script == falla)))
    assert descargar_fuentes.main() == codigo
    salida = capsys.readouterr().out
    assert ("::warning::" in salida) == aviso
    assert all(f"salida de {script}" in salida for script in descargar_fuentes.OPCIONALES)


def test_todos_los_scripts_existen():
    for script in (descargar_fuentes.OBLIGATORIA, *descargar_fuentes.OPCIONALES):
        assert (descargar_fuentes.CARPETA / script).exists()
