"""Pruebas de las fórmulas de gold (python/calculos.py). Los casos de finanzas públicas y de la variación
en 12 meses son los que antes probaba el sitio en JavaScript (fiscalView.test.js y dates.js)."""

import pytest

import calculos as c


def s(*pares):
    return [{"date": fecha, "value": valor} for fecha, valor in pares]


# --- Variaciones -----------------------------------------------------------------------------------

def test_var_12_meses_mensual_usa_el_mismo_mes_del_anio_anterior():
    serie = s(("2025-01-01", 100), ("2025-02-01", 0), ("2025-03-01", 50), ("2026-01-01", 110), ("2026-02-01", 5),
              ("2026-04-01", 70))
    # Febrero 2025 es 0 (no se divide por cero) y abril 2025 no existe: esos meses no tienen variación.
    assert c.var_12_meses(serie) == s(("2026-01-01", 10.0))


def test_var_por_rezago_compara_por_fecha_aunque_falte_un_mes():
    # Falta junio de 2025: julio de 2026 se sigue comparando con julio de 2025, no con el dato de 12 lugares antes.
    meses = [f"{2025 + i // 12}-{i % 12 + 1:02d}-01" for i in range(19)]
    serie = s(*[(m, None if m == "2025-06-01" else 100 + i) for i, m in enumerate(meses)])
    anual = {p["date"]: p["value"] for p in c.var_por_rezago(serie, 12)}
    assert anual["2026-07-01"] == pytest.approx((118 / 106 - 1) * 100) and "2026-06-01" not in anual
    # Mensual: sin junio, julio no tiene con qué compararse (no se publica el alza de dos meses).
    mensual = {p["date"] for p in c.var_por_rezago(serie, 1)}
    assert "2025-05-01" in mensual and not mensual & {"2025-06-01", "2025-07-01"}
    # Trimestral: 12 meses atrás son 4 trimestres.
    pib = s(("2025-01-01", 100), ("2025-07-01", 100), ("2025-10-01", 100), ("2026-01-01", 102), ("2026-04-01", 50))
    assert c.var_por_rezago(pib, 12) == s(("2026-01-01", 2.0))


def test_sin_variacion_desde_una_base_negativa():
    wti = s(("2020-04-20", -36.98), ("2020-04-21", 8.91), ("2021-04-20", 62.67), ("2021-04-21", 61.35))
    assert [p["date"] for p in c.var_12_meses(wti)] == ["2021-04-21"]
    assert c.var_por_rezago(s(("2025-01-01", -5), ("2026-01-01", 5)), 12) == []


def test_var_12_meses_diaria_busca_hasta_7_dias_antes():
    serie = s(("2025-03-07", 100), ("2025-03-10", 200), ("2026-03-08", 110), ("2026-03-10", 210), ("2026-03-20", 1))
    # 8 mar 2026 (domingo) -> 8 mar 2025 no existe, usa el 7; el 20 de marzo no tiene dato en los 7 días previos.
    assert c.var_12_meses(serie) == s(("2026-03-08", 10.0), ("2026-03-10", 5.0))


def test_var_12_meses_29_de_febrero():
    serie = s(("2023-02-28", 100), ("2024-02-29", 120))
    assert c.var_12_meses(serie) == s(("2024-02-29", 20.0))


def test_diferencia_12_meses_en_puntos():
    serie = s(("2025-01-01", 8.0), ("2025-02-01", 8.5), ("2026-01-01", 9.1), ("2026-02-01", 8.0))
    assert c.diferencia_12_meses(serie) == s(("2026-01-01", 1.1), ("2026-02-01", -0.5))


def test_diferencia_por_fecha_solo_en_fechas_comunes():
    chile = s(("2026-10-14", 5.9), ("2026-10-15", 6.0))
    eeuu = s(("2026-10-15", 5.1), ("2026-10-16", 5.0))
    assert c.diferencia_por_fecha(chile, eeuu) == s(("2026-10-15", 0.9))


def test_aportes_inflacion_suman_la_inflacion_aunque_cambie_la_canasta():
    # Dos partes con pesos conocidos: 30/70 en la primera canasta y 50/50 en la segunda.
    meses = [f"{2018 + i // 12}-{i % 12 + 1:02d}" for i in range(48)]
    a = {mes: 100 * 1.010 ** i * (1.02 if i % 3 else 1) for i, mes in enumerate(meses)}
    b = {mes: 100 * 1.002 ** i for i, mes in enumerate(meses)}
    general, base = {meses[0]: 100.0}, meses[0]
    for i, mes in enumerate(meses[1:], start=1):
        peso = 0.3 if i <= 23 else 0.5
        base = meses[0] if i <= 23 else meses[23]
        general[mes] = general[base] * (peso * a[mes] / a[base] + (1 - peso) * b[mes] / b[base])

    def serie(valores):
        return [{"date": f"{mes}-01", "value": v} for mes, v in valores.items()]
    aportes = c.aportes_inflacion(serie(general), {"a": serie(a), "b": serie(b)}, [meses[0], meses[23]])
    inflacion = c.var_por_rezago(serie(general), 12)
    assert [p["date"] for p in aportes["a"]] == [p["date"] for p in inflacion]
    for pa, pb, total in zip(aportes["a"], aportes["b"], inflacion, strict=True):
        assert pa["value"] + pb["value"] == pytest.approx(total["value"], abs=1e-4)
    # Sube más y pesa 30%: 0,3 × 12,68% = 3,8 puntos en el primer mes con dato.
    assert aportes["a"][0]["value"] == pytest.approx(30 * (a[meses[12]] / a[meses[0]] - 1), abs=1e-4)


def test_aportes_inflacion_no_publica_ventanas_con_un_mes_faltante():
    meses = [f"{2018 + i // 12}-{i % 12 + 1:02d}-01" for i in range(36)]
    a = [{"date": m, "value": 100 + i + i % 4} for i, m in enumerate(meses)]
    b = [{"date": m, "value": 100 + i % 5} for i, m in enumerate(meses)]
    total = [{"date": m, "value": (x["value"] + y["value"]) / 2} for m, x, y in zip(meses, a, b, strict=True)]
    a[18]["value"] = None  # julio de 2019
    fechas = [p["date"] for p in c.aportes_inflacion(total, {"a": a, "b": b}, ["2018-01"])["a"]]
    assert fechas == [*meses[12:18], *meses[31:]]  # vuelve cuando los 13 meses están completos


def test_aportes_inflacion_espera_a_tener_meses_para_la_canasta_nueva():
    meses = [f"{2018 + i // 12}-{i % 12 + 1:02d}-01" for i in range(26)]
    a = s(*[(m, 100 + i + i % 4) for i, m in enumerate(meses)])
    b = s(*[(m, 100 + i % 5) for i, m in enumerate(meses)])
    total = s(*[(m, (x["value"] + y["value"]) / 2) for m, x, y in zip(meses, a, b, strict=True)])
    aportes = c.aportes_inflacion(total, {"a": a, "b": b}, ["2018-01", "2019-12"])
    assert aportes["a"][-1]["date"] == "2019-12-01"  # la canasta de 2020 tiene solo 3 meses


def test_resumen_por_anio():
    resumen = c.resumen_por_anio(s(("2025-01-01", 4), ("2025-02-01", 1), ("2025-03-01", 7), ("2026-01-01", 5)))
    assert resumen["2025"] == {"cierre": 7, "fecha_cierre": "2025-03-01", "promedio": 4, "minimo": 1,
                               "fecha_minimo": "2025-02-01", "maximo": 7, "fecha_maximo": "2025-03-01"}
    assert list(resumen) == ["2025", "2026"]


def test_ignora_valores_nulos():
    assert c.diferencia_por_fecha(s(("2026-01-01", None)), s(("2026-01-01", 1))) == []


# --- Finanzas públicas -----------------------------------------------------------------------------
# 2025 completo y 2026 hasta junio. Cada mes: ingresos 10; gastos 12 en 2025 y 15 en 2026; balance -2 y 1.
# IPC: 100 en 2025 y 110 en 2026. PIB: 1 (mil millones) por trimestre = 1.000 millones, sin el 2° de 2026.

def _meses(valor_2025, valor_2026):
    return {**{f"2025-{m:02d}": valor_2025 for m in range(1, 13)}, **{f"2026-{m:02d}": valor_2026 for m in range(1, 7)}}


INGRESOS, GASTOS, BALANCE = _meses(10, 10), _meses(12, 15), _meses(-2, 1)
IPC = c.ipc_mensual(s(*[(f"{fecha}-01", 100 if fecha < "2026" else 110) for fecha in _meses(0, 0)]))
PIB = c.pib_trimestral_millones(s(*[(fecha, 1) for fecha in ("2025-01-01", "2025-04-01", "2025-07-01", "2025-10-01",
                                                             "2026-01-01")]))


def test_periodos_fiscales():
    assert c.periodos_fiscales(2025, 2026, 6) == [
        {"id": "2026-ytd", "year": 2026, "months": 6, "partial": True},
        {"id": "2025", "year": 2025, "months": 12, "partial": False}]
    assert [p["id"] for p in c.periodos_fiscales(2024, 2025, 12)] == ["2025", "2024"]


def test_monto_y_porcentaje_del_pib():
    anio = c.estadisticas_fiscales(INGRESOS, IPC, PIB, {"year": 2025, "months": 12})
    assert anio["value"] == 120 and anio["pct_pib"] == pytest.approx(3)
    # Falta el PIB del 2° trimestre de 2026: no se inventa el %.
    assert c.estadisticas_fiscales(INGRESOS, IPC, PIB, {"year": 2026, "months": 6})["pct_pib"] is None
    assert c.estadisticas_fiscales(INGRESOS, IPC, PIB, {"year": 2026, "months": 3})["pct_pib"] == pytest.approx(3)
    # Un período que no son trimestres completos no tiene %.
    assert c.estadisticas_fiscales(INGRESOS, IPC, PIB, {"year": 2026, "months": 5})["pct_pib"] is None


def test_variacion_real_deflacta_por_el_ipc():
    # Gastos: 15 a precios de 110 contra 12 a precios de 100 -> 15/1,1/12 - 1 = 13,6%.
    assert c.variacion_real(GASTOS, IPC, 2026, 6) == pytest.approx((15 / 1.1 / 12 - 1) * 100)
    # El balance cambia de signo: la variación no tiene sentido.
    assert c.variacion_real(BALANCE, IPC, 2026, 6) is None
    # 2024 no existe.
    assert c.variacion_real(GASTOS, IPC, 2025, 12) is None


def test_falta_un_mes_no_hay_monto():
    sin_marzo = {k: v for k, v in INGRESOS.items() if k != "2025-03"}
    assert c.suma_periodo(sin_marzo, 2025, 12) is None
    assert c.suma_periodo(sin_marzo, 2025, 2) == 20


# --- PIB per cápita en 12 meses móviles (antes en src/shared/utils/perCapita.js) ------------------
TRIMESTRES = ["2024-01-01", "2024-04-01", "2024-07-01", "2024-10-01", "2025-01-01", "2025-04-01", "2025-07-01",
              "2025-10-01"]
POBLACION = s(("2024-01-01", 100_000_000), ("2025-01-01", 100_000_000))


def test_per_capita_movil_suma_4_trimestres_consecutivos():
    pib = s(*[(fecha, 25) for fecha in TRIMESTRES])
    serie = c.per_capita_movil(pib, POBLACION)
    assert [p["date"] for p in serie] == TRIMESTRES[3:]
    assert serie[0]["value"] == 1000 and serie[0]["pib_12m"] == 100
    # Si falta un trimestre, la ventana que lo cruza no se calcula.
    sin_uno = [p for p in pib if p["date"] != "2025-01-01"]
    assert [p["date"] for p in c.per_capita_movil(sin_uno, POBLACION)] == ["2024-10-01"]


def test_ultimo_per_capita_movil_y_crecimiento():
    pib = s(*[(fecha, 25 if fecha < "2025" else 27.5) for fecha in TRIMESTRES])
    ultimo = c.ultimo_per_capita_movil(pib, POBLACION)
    assert ultimo["fecha"] == "2025-10-01" and ultimo["valor"] == 1100
    assert ultimo["crecimiento"] == pytest.approx(10)
    # Sin el año móvil de un año antes, no hay crecimiento.
    assert c.ultimo_per_capita_movil(pib[:4], POBLACION)["crecimiento"] is None
    assert c.ultimo_per_capita_movil(pib[:3], POBLACION) is None


def test_ranking_per_capita_ordena_y_pondera_el_promedio():
    pib = s(*[(fecha, 25) for fecha in TRIMESTRES])
    doble = s(*[(fecha, 50) for fecha in TRIMESTRES])
    filas, promedio = c.ranking_per_capita({"A": c.ultimo_per_capita_movil(pib, POBLACION),
                                            "B": c.ultimo_per_capita_movil(doble, POBLACION), "C": None})
    assert [(f["region"], f["puesto"]) for f in filas] == [("B", 1), ("A", 2)]
    assert promedio == 1500
    assert filas[0]["veces_promedio"] == pytest.approx(2000 / 1500, abs=1e-6)


# --- Sumas, desempleo y composición del PIB (antes en src/shared/utils/series.js) ------------------

def test_suma_por_fecha_solo_con_todas_las_series():
    assert c.suma_por_fecha(s(("2024-01-01", 10), ("2024-04-01", 3)), s(("2024-01-01", -2))) == s(("2024-01-01", 8))


def test_tasa_desocupacion():
    assert c.tasa_desocupacion(s(("2026-01-01", 200)), s(("2026-01-01", 180))) == s(("2026-01-01", 10.0))


def test_gasto_de_gobierno_oficial_o_residuo():
    fecha = "2024-01-01"
    # Con dato oficial se usa ese; sin él, G = PIB − C − I − X + M = 100 − 60 − 20 − 30 + 25.
    assert c.gasto_de_gobierno(s((fecha, 14)), s((fecha, 100)), s((fecha, 60)), s((fecha, 20)), s((fecha, 30)),
                               s((fecha, 25))) == s((fecha, 14))
    assert c.gasto_de_gobierno([], s((fecha, 100)), s((fecha, 60)), s((fecha, 20)), s((fecha, 30)),
                               s((fecha, 25))) == s((fecha, 15))
    # Si además falta otro componente, no se inventa.
    assert c.gasto_de_gobierno([], s((fecha, 100)), [], s((fecha, 20)), s((fecha, 30)), s((fecha, 25))) == []


def test_porcentaje_de():
    assert c.porcentaje_de(s(("2024-01-01", 60), ("2024-04-01", 1)), s(("2024-01-01", 200))) == s(("2024-01-01", 30.0))


# --- Desigualdad (CASEN) ----------------------------------------------------------------------------

def test_gini_is_zero_with_equal_incomes_and_grows_with_concentration():
    assert c.gini_ponderado([100, 100, 100], [1, 1, 1]) == 0
    # Dos hogares, uno con todo: con dos personas el máximo es 0,5.
    assert c.gini_ponderado([1e-9, 100], [1, 1]) == 0.5


def test_gini_uses_the_expansion_factor_and_skips_zero_incomes():
    # Un hogar con factor 2 pesa lo mismo que dos hogares iguales con factor 1.
    assert c.gini_ponderado([10, 30], [2, 1]) == c.gini_ponderado([10, 10, 30], [1, 1, 1])
    # Los hogares sin ingreso (0, None o NaN) no entran, como en el cálculo del Ministerio.
    assert c.gini_ponderado([0, None, float("nan"), 10, 30], [5, 1, 1, 2, 1]) == c.gini_ponderado([10, 30], [2, 1])
    assert c.gini_ponderado([0, 0], [1, 1]) is None


def test_decile_shares_and_ratios():
    por_decil = {d: float(d) for d in range(1, 11)}  # el decil d recibe d (total 55)
    r = c.indices_por_decil(por_decil)
    assert round(r["participacion"][10], 4) == round(10 / 55 * 100, 4)
    assert r["indice_10_10"] == 10
    assert r["indice_20_20"] == round(19 / 3, 6)
    assert r["indice_10_40"] == 1


def test_ratio_without_income_in_the_bottom_decile_is_empty():
    r = c.indices_por_decil({1: 0.0, 2: 1.0, 10: 5.0})
    assert r["indice_10_10"] is None and r["indice_20_20"] == 5


def test_gini_reduction_by_subsidies():
    assert c.reduccion_por_subsidios(0.488, 0.464) == 0.024
    assert c.reduccion_por_subsidios(None, 0.464) is None


def test_ranking_position_from_highest_value():
    valores = {"CHL": 30, "URY": 40, "PER": 20, "ARG": None, "BRA": 30}
    assert c.posicion_en_ranking(valores, "CHL") == (2, 4)  # empata con Brasil: comparten el 2.º lugar
    assert c.posicion_en_ranking(valores, "URY") == (1, 4)
    assert c.posicion_en_ranking(valores, "ARG") is None  # sin dato ese año


def test_suma_movil_solo_con_ventanas_completas_y_seguidas():
    meses = [f"2025-{m:02d}-01" for m in range(1, 13)] + ["2026-01-01", "2026-03-01"]
    serie = s(*[(fecha, 1.0) for fecha in meses])
    # Enero 2026 completa su ventana (feb 2025 a ene 2026); marzo 2026 no, porque falta febrero.
    assert c.suma_movil(serie) == s(("2025-12-01", 12.0), ("2026-01-01", 12.0))
    assert c.suma_movil(s(("2025-01-01", 2), ("2025-02-01", None), ("2025-03-01", 3)), meses=2) == []
    assert c.suma_movil(s(("2025-01-01", 2), ("2025-02-01", 5)), meses=2) == s(("2025-02-01", 7.0))
