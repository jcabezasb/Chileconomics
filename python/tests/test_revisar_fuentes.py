"""Pruebas del aviso de fuentes atrasadas."""

from datetime import date

import revisar_fuentes as revisar
from lago import silver


def _sembrar(dipres="2026-12-06"):
    silver.guardar_estado("bcch", {"actualizado": "2026-12-06 00:10:00"})
    silver.guardar_estado("ied_paises", {"checked_at": "2026-12-05"})
    silver.guardar_estado("proyecciones", {"ipom": {"checked_at": "2026-12-06"}, "weo": {"checked_at": "2026-12-06"}})
    silver.guardar_estado("dipres", {"checked_at": dipres})
    silver.guardar_estado("banco_mundial", {"checked_at": "2026-12-06"})
    silver.guardar_estado("mercados_eeuu", {"fuentes": {
        "treasury": {"checked_at": "2026-12-06"}, "nyfed": {"checked_at": "2026-12-06"}}})


def test_fechas_de_cada_fuente(lago):
    _sembrar()
    fechas = revisar.fechas_revision()
    assert fechas["bcch"] == "2026-12-06"  # solo el día, sin la hora
    assert fechas["ied_paises"] == "2026-12-05"
    assert fechas["mercados_eeuu_fred"] is None  # sin estado: nunca revisada
    assert set(fechas) == set(revisar.NOMBRES)


def test_atrasadas_respeta_el_maximo():
    fechas = {"a": "2026-12-03", "b": "2026-12-02", "c": None}
    hoy = date(2026, 12, 6)
    assert revisar.atrasadas(fechas, hoy, maximo=3) == [("b", "2026-12-02", 4), ("c", None, None)]


def test_main_falla_si_una_fuente_esta_atrasada(lago, capsys):
    _sembrar(dipres="2026-10-30")  # el caso real: la DIPRES fallando desde fines de octubre
    silver.guardar_estado("mercados_eeuu", {"fuentes": {
        clave: {"checked_at": "2026-12-06"} for clave in ("treasury", "nyfed", "fred")}})
    assert revisar.main(date(2026, 12, 6)) == 1
    salida = capsys.readouterr().out
    assert "DIPRES" in salida and "hace 37 días" in salida


def test_main_sin_atrasos(lago):
    _sembrar()
    silver.guardar_estado("mercados_eeuu", {"fuentes": {
        clave: {"checked_at": "2026-12-05"} for clave in ("treasury", "nyfed", "fred")}})
    assert revisar.main(date(2026, 12, 7)) == 0
