"""Cada indicador de gold contra un valor calculado a mano, con datos inventados para la prueba.

Las fórmulas se prueban en test_calculos.py; aquí se prueba su conexión: qué serie usa cada indicador, contra qué fecha
compara y en qué orden resta. Por eso cada serie tiene un cambio distinto y los meses que no importan llevan un relleno
muy lejano: si una fórmula lee otra serie u otro mes, el resultado cambia. Todo termina en diciembre (o el 4.º
trimestre) de 2025, y los valores de hace un año son casi siempre 100, para que la cuenta se vea.

Un indicador nuevo necesita su caso en ESPERADO. El valor se calcula a mano, no con calculos.py.
"""

import pytest

import construir_gold as gold
from lago import silver
from lago.gold import leer_serie

MESES = ["2023-12-01", *(f"{anio}-{mes:02d}-01" for anio in (2024, 2025) for mes in range(1, 13))]
TRIMESTRES = [f"{anio}-{mes:02d}-01" for anio in (2024, 2025) for mes in (1, 4, 7, 10)]


def _serie(fechas, valores):
    return [{"date": fecha, "value": valor} for fecha, valor in zip(fechas, valores, strict=True)]


def _mensual(hace_un_anio, ultimo):
    """Diciembre de 2024 y diciembre de 2025; los demás meses, relleno."""
    valores = [500.0 + 37 * i for i in range(len(MESES))]
    valores[MESES.index("2024-12-01")], valores[-1] = hace_un_anio, ultimo
    return _serie(MESES, valores)


def _anio_2025(enero_a_noviembre, diciembre, diciembre_2024=77.0):
    """2025 con el mismo monto de enero a noviembre: su suma es 11 × enero_a_noviembre + diciembre."""
    return _serie(MESES, [55.0] * 12 + [diciembre_2024] + [enero_a_noviembre] * 11 + [diciembre])


def _diaria(ultimo):
    """El último dato es del lunes 16-06-2025. Un año antes fue domingo: se compara con el viernes 14, que vale 100."""
    return _serie(["2024-06-13", "2024-06-14", "2024-06-17", "2025-05-16", "2025-06-13", "2025-06-16"],
                  [333.0, 100.0, 444.0, 555.0, 666.0, ultimo])


def _tasa(valor):
    return _serie(["2025-06-13", "2025-06-16"], [77.0, valor])


def _tasa_chile(valor):
    """Las de Chile traen además un día sin dato en las otras: ese día no se puede restar."""
    return [*_tasa(valor), {"date": "2025-06-17", "value": 88.0}]


# Partes del IPC: (peso en la canasta, índice en noviembre de 2025, índice en diciembre de 2025). En diciembre de 2023
# (inicio de la canasta) y de 2024 todas valen 100, y también el IPC, que es su promedio con esos pesos.
PARTES_IPC = {
    "ipc_alimentos_volatiles": (0.10, 100.0, 110.0),
    "ipc_energia": (0.20, 100.0, 90.0),
    "ipc_resto_volatiles": (0.05, 100.0, 130.0),
    "ipc_bienes": (0.25, 100.0, 102.0),
    "ipc_servicios": (0.40, 110.0, 110.0),
}


def _ipc():
    partes = {}
    for n, (clave, (_, noviembre, diciembre)) in enumerate(PARTES_IPC.items(), start=2):
        valores = [100.0 + (i * i * n + 3 * n) % 17 for i in range(len(MESES))]  # relleno distinto para cada parte
        valores[0] = valores[12] = 100.0
        valores[-2:] = noviembre, diciembre
        partes[clave] = valores
    # Noviembre: 104. Diciembre: 11 + 18 + 6,5 + 25,5 + 44 = 105.
    general = [sum(peso * partes[clave][i] for clave, (peso, _, _) in PARTES_IPC.items()) for i in range(len(MESES))]
    return {"ipc_general": _serie(MESES, general), **{clave: _serie(MESES, valores) for clave, valores in partes.items()}}


# Región: (PIB del 3.er trimestre de 2025, PIB del 4.º, población, fuerza de trabajo, ocupados). El 1.º es 100 y el 2.º,
# 200; el 4.º de 2024 es 100.
REGIONES = {
    "XV": (599, 101, 250_000, 110, 99), "I": (598, 102, 400_000, 120, 108), "II": (797, 103, 600_000, 130, 117),
    "III": (496, 104, 300_000, 140, 126), "IV": (395, 105, 800_000, 150, 135), "V": (594, 106, 2_000_000, 160, 144),
    "RM": (3593, 107, 5_000_000, 170, 153), "VI": (1392, 108, 1_000_000, 180, 162),
    "VII": (691, 109, 1_000_000, 190, 171), "XVI": (340, 110, 500_000, 200, 180),
    "VIII": (1689, 111, 1_500_000, 210, 189), "IX": (788, 112, 1_000_000, 220, 198),
    "XIV": (227, 113, 400_000, 230, 207), "X": (886, 114, 1_000_000, 240, 216), "XI": (95, 115, 300_000, 250, 225),
    "XII": (154, 116, 300_000, 260, 234),
}


def _poblacion(personas):
    return _serie(["2024-01-01", "2025-01-01", "2026-01-01"], [7_000_000, personas, 9_000_000])


def _regiones():
    series = {}
    for region, (tercero, cuarto, personas, fuerza, ocupados) in REGIONES.items():
        series[f"pib_reg_{region}"] = _serie(TRIMESTRES, [700, 800, 900, 100, 100, 200, tercero, cuarto])
        series[f"pob_reg_{region}"] = _poblacion(personas)
        series[f"labor_ftr_reg_{region}"] = _mensual(1, fuerza)
        series[f"labor_ocu_reg_{region}"] = _mensual(1, ocupados)
    return series


BCCH = {
    **_ipc(), **_regiones(),
    "ipc_core": _mensual(100, 103.5), "ipc_volatile": _mensual(100, 107), "desempleo": _mensual(8, 9.5),
    "imacec": _mensual(100, 102.1), "imacec_bienes": _mensual(100, 103.2), "imacec_mineria": _mensual(100, 95.7),
    "imacec_industria": _mensual(100, 105.4), "imacec_resto_bienes": _mensual(100, 106.5),
    "imacec_comercio": _mensual(100, 107.6), "imacec_servicios": _mensual(100, 108.7),
    "imacec_no_minero": _mensual(100, 101.8),
    "tcr": _mensual(100, 98.5), "tcr_5": _mensual(100, 96.5),
    "dolar": _diaria(111), "cobre": _diaria(112), "tc_cny": _diaria(114), "tc_eur": _diaria(115), "tc_ars": _diaria(60),
    "tc_jpy": _diaria(83),
    "bcp_2": _tasa_chile(5.0), "bcp_5": _tasa_chile(5.6), "bcp_10": _tasa_chile(6.1),
    "bcu_5": _tasa(2.5), "bcu_10": _tasa(2.4),
    "expo_total": _anio_2025(900, 1100, diciembre_2024=1000), "impo_total_fob": _anio_2025(700, 600, diciembre_2024=800),
    # El PIB real de 2025 suma 1.000 y el nominal, 2.000 (miles de millones de pesos).
    "pib_real": _serie(TRIMESTRES, [900, 910, 920, 200, 250, 260, 282, 208]), "pob_total": _poblacion(20_000_000),
    "pib_total": _serie(TRIMESTRES, [900, 910, 920, 400, 450, 480, 570, 500]),
    "consumo_privado": _serie(TRIMESTRES, [900, 910, 920, 250, 700, 710, 720, 300]),
    "inversion": _serie(TRIMESTRES, [900, 910, 920, 70, 700, 710, 720, 110]),
    "existencias": _serie(TRIMESTRES, [900, 910, 920, 10, 700, 710, 720, 15]),
    "exportaciones": _serie(TRIMESTRES, [900, 910, 920, 200, 700, 710, 720, 160]),
    "importaciones": _serie(TRIMESTRES, [900, 910, 920, 100, 700, 710, 720, 150]),
    # Sin el dato oficial del último trimestre: se completa como 500 − 300 − 125 − 160 + 150 = 65.
    "gasto_gob_nominal": _serie(TRIMESTRES[:-1], [900, 910, 920, 50, 700, 710, 720]),
}
MERCADOS_EEUU = {
    "petroleo_wti": _diaria(113), "dolar_global": _diaria(94), "vix": _diaria(150),
    "ust_2": _tasa(4.1), "ust_5": _tasa(4.3), "ust_10": _tasa(4.4), "tips_5": _tasa(1.5), "tips_10": _tasa(1.9),
}
# Millones de pesos en 2025: ingresos 450.000, gastos 490.000 y balance −40.000.
DIPRES = {"dipres_ingresos": _anio_2025(40_000, 10_000), "dipres_gastos": _anio_2025(40_000, 50_000),
          "dipres_balance": _anio_2025(-3_000, -7_000)}

MES, DIA, TRIMESTRE, ANIO = "2025-12-01", "2025-06-16", "2025-10-01", "2025-01-01"

# Indicador: (fecha del último dato, valor calculado a mano).
ESPERADO = {
    "inflacion": (MES, 5.0),  # de 100 a 105
    "inflacion_subyacente": (MES, 3.5),
    "inflacion_volatil": (MES, 7.0),
    "inflacion_mensual": (MES, 0.961538),  # de 104 a 105
    # Peso × lo que subió la parte, sobre un IPC de 100. Suman la inflación: 1 − 2 + 1,5 + 0,5 + 4 = 5.
    "inflacion_aporte_alimentos": (MES, 1.0),
    "inflacion_aporte_energia": (MES, -2.0),
    "inflacion_aporte_otros_volatiles": (MES, 1.5),
    "inflacion_aporte_bienes": (MES, 0.5),
    "inflacion_aporte_servicios": (MES, 4.0),
    "desempleo_dif12m": (MES, 1.5),  # 9,5 − 8
    "pib_crecimiento": (TRIMESTRE, 4.0),  # de 200 a 208
    "pib_per_capita": (ANIO, 50_000),  # 1.000 × 10⁹ / 20 millones
    "imacec_var12m": (MES, 2.1),
    "imacec_bienes_var12m": (MES, 3.2),
    "imacec_mineria_var12m": (MES, -4.3),
    "imacec_industria_var12m": (MES, 5.4),
    "imacec_resto_bienes_var12m": (MES, 6.5),
    "imacec_comercio_var12m": (MES, 7.6),
    "imacec_servicios_var12m": (MES, 8.7),
    "imacec_no_minero_var12m": (MES, 1.8),
    "dolar_var12m": (DIA, 11.0),
    "cobre_var12m": (DIA, 12.0),
    "petroleo_wti_var12m": (DIA, 13.0),
    "tc_cny_var12m": (DIA, 14.0),
    "tc_eur_var12m": (DIA, 15.0),
    "tc_ars_var12m": (DIA, -40.0),
    "tc_jpy_var12m": (DIA, -17.0),
    "tcr_var12m": (MES, -1.5),
    "tcr_5_var12m": (MES, -3.5),
    "dolar_global_var12m": (DIA, -6.0),
    "vix_var12m": (DIA, 50.0),
    # Sobre un PIB de 2.000.000 millones de pesos.
    "balance_fiscal_pib": (ANIO, -2.0),
    "ingresos_fiscales_pib": (ANIO, 22.5),
    "gasto_fiscal_pib": (ANIO, 24.5),
    "diferencial_tasas_2": (DIA, 0.9),  # 5 − 4,1
    "diferencial_tasas_5": (DIA, 1.3),  # 5,6 − 4,3
    "diferencial_tasas_10": (DIA, 1.7),  # 6,1 − 4,4
    "compensacion_inflacion_chile_5": (DIA, 3.1),  # 5,6 − 2,5
    "compensacion_inflacion_chile_10": (DIA, 3.7),  # 6,1 − 2,4
    "compensacion_inflacion_eeuu_5": (DIA, 2.8),  # 4,3 − 1,5
    "compensacion_inflacion_eeuu_10": (DIA, 2.5),  # 4,4 − 1,9
    "exportaciones_bienes_12m": (MES, 11_000),  # 11 × 900 + 1.100
    "exportaciones_bienes_var12m": (MES, 10.0),  # de 1.000 a 1.100
    "importaciones_bienes_12m": (MES, 8_300),  # 11 × 700 + 600
    "importaciones_bienes_var12m": (MES, -25.0),  # de 800 a 600
    "balanza_comercial": (MES, 500),  # 1.100 − 600
    "balanza_comercial_12m": (MES, 2_700),  # 11.000 − 8.300
    "inversion_total": (TRIMESTRE, 125),  # 110 + 15
    "gasto_gobierno": (TRIMESTRE, 65),
    "pib_total_var12m": (TRIMESTRE, 25.0),  # de 400 a 500
    "consumo_privado_var12m": (TRIMESTRE, 20.0),  # de 250 a 300
    "inversion_total_var12m": (TRIMESTRE, 56.25),  # de 80 a 125
    "gasto_gobierno_var12m": (TRIMESTRE, 30.0),  # de 50 (dato oficial) a 65
    "exportaciones_var12m": (TRIMESTRE, -20.0),  # de 200 a 160
    "importaciones_var12m": (TRIMESTRE, 50.0),  # de 100 a 150
    # Sobre un PIB trimestral de 500. Suman 100 restando las importaciones: 60 + 25 + 13 + 32 − 30.
    "peso_pib_consumo_privado": (TRIMESTRE, 60.0),
    "peso_pib_inversion_total": (TRIMESTRE, 25.0),
    "peso_pib_gasto_gobierno": (TRIMESTRE, 13.0),
    "peso_pib_exportaciones": (TRIMESTRE, 32.0),
    "peso_pib_importaciones": (TRIMESTRE, 30.0),
    "fuerza_de_trabajo_regiones": (MES, 2_960),
    "ocupados_regiones": (MES, 2_664),
    "desempleo_regiones": (MES, 10.0),  # 296 de 2.960
    # Regiones, de norte a sur: crecimiento (de 100 a 101, 102...) y PIB del año × 10⁹ / población.
    "pib_reg_XV_var12m": (TRIMESTRE, 1.0), "pib_per_capita_XV": (ANIO, 4_000_000),  # 1.000 / 250 mil
    "pib_reg_I_var12m": (TRIMESTRE, 2.0), "pib_per_capita_I": (ANIO, 2_500_000),  # 1.000 / 400 mil
    "pib_reg_II_var12m": (TRIMESTRE, 3.0), "pib_per_capita_II": (ANIO, 2_000_000),  # 1.200 / 600 mil
    "pib_reg_III_var12m": (TRIMESTRE, 4.0), "pib_per_capita_III": (ANIO, 3_000_000),  # 900 / 300 mil
    "pib_reg_IV_var12m": (TRIMESTRE, 5.0), "pib_per_capita_IV": (ANIO, 1_000_000),  # 800 / 800 mil
    "pib_reg_V_var12m": (TRIMESTRE, 6.0), "pib_per_capita_V": (ANIO, 500_000),  # 1.000 / 2 millones
    "pib_reg_RM_var12m": (TRIMESTRE, 7.0), "pib_per_capita_RM": (ANIO, 800_000),  # 4.000 / 5 millones
    "pib_reg_VI_var12m": (TRIMESTRE, 8.0), "pib_per_capita_VI": (ANIO, 1_800_000),  # 1.800 / 1 millón
    "pib_reg_VII_var12m": (TRIMESTRE, 9.0), "pib_per_capita_VII": (ANIO, 1_100_000),  # 1.100 / 1 millón
    "pib_reg_XVI_var12m": (TRIMESTRE, 10.0), "pib_per_capita_XVI": (ANIO, 1_500_000),  # 750 / 500 mil
    "pib_reg_VIII_var12m": (TRIMESTRE, 11.0), "pib_per_capita_VIII": (ANIO, 1_400_000),  # 2.100 / 1,5 millones
    "pib_reg_IX_var12m": (TRIMESTRE, 12.0), "pib_per_capita_IX": (ANIO, 1_200_000),  # 1.200 / 1 millón
    "pib_reg_XIV_var12m": (TRIMESTRE, 13.0), "pib_per_capita_XIV": (ANIO, 1_600_000),  # 640 / 400 mil
    "pib_reg_X_var12m": (TRIMESTRE, 14.0), "pib_per_capita_X": (ANIO, 1_300_000),  # 1.300 / 1 millón
    "pib_reg_XI_var12m": (TRIMESTRE, 15.0), "pib_per_capita_XI": (ANIO, 1_700_000),  # 510 / 300 mil
    "pib_reg_XII_var12m": (TRIMESTRE, 16.0), "pib_per_capita_XII": (ANIO, 1_900_000),  # 570 / 300 mil
}


def test_todo_indicador_tiene_su_caso():
    """Si falla: agregar a ESPERADO el indicador nuevo (o sacar el retirado), con su valor calculado a mano."""
    assert {definicion[0] for definicion in gold._definiciones()} == set(ESPERADO)


def test_cada_indicador_da_el_valor_calculado_a_mano(lago):
    for fuente, series in (("bcch", BCCH), ("mercados_eeuu", MERCADOS_EEUU), ("dipres", DIPRES)):
        for clave, datos in series.items():
            silver.escribir(fuente, f"{clave}.json", {"clave": clave, "datos": datos})
    gold.construir_indicadores()
    distintos = {}
    for ident, (fecha, valor) in ESPERADO.items():
        contenido = leer_serie(ident)
        ultimo = contenido["datos"][-1] if contenido and contenido["datos"] else None
        if ultimo is None or ultimo["date"] != fecha or ultimo["value"] != pytest.approx(valor, abs=1e-5):
            distintos[ident] = {"esperado": (fecha, valor), "resultado": ultimo}
    assert distintos == {}
