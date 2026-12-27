"""Pruebas del formato compacto de gold (lago/gold.py): ida y vuelta, y los recortes de config/paquetes.yaml."""

import pytest

from lago.gold import compactar, expandir, mensual, semanal, ultimos_anios


def _puntos(fechas):
    return [{"date": fecha, "value": float(i)} for i, fecha in enumerate(fechas, start=1)]


@pytest.mark.parametrize("fechas,paso,largo", [
    (["2025-11-01", "2025-12-01", "2026-02-01"], "1m", 4),  # falta enero: queda null
    (["2025-10-01", "2026-01-01", "2026-04-01"], "3m", 3),
    (["2020-01-01", "2021-01-01", "2023-01-01"], "12m", 4),
    (["2024-02-28", "2024-02-29", "2024-03-04"], "1d", 6),  # bisiesto y fin de semana
    (["2026-01-01"], "1m", 1),
])
def test_ida_y_vuelta(fechas, paso, largo):
    compacta = compactar(_puntos(fechas))
    assert (compacta["desde"], compacta["paso"], len(compacta["valores"])) == (fechas[0], paso, largo)
    assert expandir(compacta) == _puntos(fechas)


def test_vacia_y_sin_valor():
    assert expandir(compactar([])) == []
    assert compactar([{"date": "2026-01-01", "value": None}, {"date": "2026-02-01", "value": 0.0}])["valores"] == [0]


def test_ultimos_anios_cuenta_desde_el_ultimo_dato():
    puntos = _puntos(["2020-06-01", "2024-05-31", "2024-06-01", "2025-06-01"])
    assert ultimos_anios(puntos, 1) == puntos[2:]
    assert ultimos_anios(puntos, 0) == puntos[3:]


def test_semanal_deja_el_ultimo_de_cada_semana_y_los_dias_recientes():
    # 2026-01-05 es lunes. Con 2 días completos solo quedan enteros los del 14 al 16.
    fechas = [f"2026-01-{dia:02d}" for dia in (5, 6, 7, 8, 9, 12, 13, 14, 15, 16)]
    assert [p["date"] for p in semanal(_puntos(fechas), 2)] == [
        "2026-01-09", "2026-01-13", "2026-01-14", "2026-01-15", "2026-01-16"]


def test_mensual_deja_el_ultimo_dato_de_cada_mes():
    puntos = [{"date": "2026-01-05", "value": 1}, {"date": "2026-01-30", "value": 2}, {"date": "2026-02-02", "value": 3}]
    assert compactar(mensual(puntos)) == {"desde": "2026-01-01", "paso": "1m", "valores": [2, 3]}
