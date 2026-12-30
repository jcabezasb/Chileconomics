"""Pruebas de la descarga de todas las fuentes a la vez."""

import re

import pytest

import descargar_fuentes


@pytest.mark.parametrize("falla, codigo, aviso", [
    (None, 0, False),
    ("import_dipres.py", 0, True),  # una opcional: se publica el resto y queda un aviso
    (descargar_fuentes.OBLIGATORIA, 1, False),  # el Banco Central: no se publica nada
])
def test_solo_el_banco_central_frena_la_sincronizacion(monkeypatch, capsys, falla, codigo, aviso):
    monkeypatch.setattr(descargar_fuentes, "correr", lambda script: (int(script == falla),
                                                                                f"salida de {script}"))
    assert descargar_fuentes.main() == codigo
    salida = capsys.readouterr().out
    assert ("::warning::" in salida) == aviso
    assert all(f"salida de {script}" in salida for script in descargar_fuentes.OPCIONALES)


def test_una_fuente_colgada_se_corta_y_se_ve_lo_que_alcanzo_a_imprimir(monkeypatch, tmp_path):
    (tmp_path / "colgado.py").write_text("print('serie 1: OK')\nimport time; time.sleep(60)", encoding="utf-8")
    monkeypatch.setattr(descargar_fuentes, "CARPETA", tmp_path)
    monkeypatch.setattr(descargar_fuentes, "MAXIMO_MINUTOS", 3 / 60)
    codigo, salida = descargar_fuentes.correr("colgado.py")
    assert codigo == 1 and "serie 1: OK" in salida and "Se cortó" in salida


def test_el_plazo_de_cada_fuente_cabe_en_el_del_flujo():
    flujo = (descargar_fuentes.CARPETA.resolve().parent / ".github/workflows/data-sync.yml").read_text(encoding="utf-8")
    assert int(re.search(r"timeout-minutes: (\d+)", flujo)[1]) >= descargar_fuentes.MAXIMO_MINUTOS + 5


def test_todos_los_scripts_existen():
    for script in (descargar_fuentes.OBLIGATORIA, *descargar_fuentes.OPCIONALES):
        assert (descargar_fuentes.CARPETA / script).exists()
