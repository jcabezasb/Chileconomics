"""Pruebas de la herramienta de consola lago_revisiones.py."""

import pytest

import lago_revisiones
from lago import revisiones, silver


def test_resumen_ignora_registros_vacios(lago, capsys):
    destino = revisiones.ruta("bcch", "vacio")
    destino.parent.mkdir(parents=True)
    destino.write_text("")
    lago_revisiones.main([])
    assert "Todavía no hay revisiones" in capsys.readouterr().out


@pytest.mark.parametrize("argumentos", [["bcch"], ["bcch", "pib", "--al"], ["bcch", "pib", "--al", "ayer"],
                                        ["..", "pib"], ["--al", "2026-01-01"]])
def test_argumentos_invalidos_terminan_con_mensaje(lago, argumentos):
    with pytest.raises(SystemExit):
        lago_revisiones.main(argumentos)


def test_al_acepta_cualquier_orden(lago, capsys, monkeypatch):
    monkeypatch.setattr(revisiones, "hoy", lambda: "2026-12-01")
    silver.escribir_serie("bcch", "pib", [{"date": "2026-01-01", "value": 1}])
    lago_revisiones.main(["--al", "2026-12-01", "bcch", "pib"])
    assert '"clave": "pib"' in capsys.readouterr().out
