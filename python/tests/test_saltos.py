"""Pruebas de la revisión de saltos: cada serie medida contra su propia historia (python/saltos.py)."""

import math
import random

import calidad
import saltos
from config import cargar

CFG = cargar("calidad")["saltos"]


def mensual(valores, anio=2010):
    return [{"date": f"{anio + i // 12}-{i % 12 + 1:02d}-01", "value": v} for i, v in enumerate(valores)]


def diaria(valores):
    # Días hábiles ficticios: solo importa el orden.
    return [{"date": f"{2000 + i // 300}-{(i // 25) % 12 + 1:02d}-{i % 25 + 1:02d}", "value": v}
            for i, v in enumerate(valores)]


def ruido(n, semilla, escala=0.01, base=100.0):
    azar = random.Random(semilla)
    valor, salida = base, []
    for _ in range(n):
        valor *= math.exp(azar.gauss(0, escala))
        salida.append(valor)
    return salida


def evaluar(puntos, frecuencia="M", tipo_variacion="porcentual"):
    metodo = saltos.elegir_metodo(puntos, frecuencia, tipo_variacion, CFG)
    return metodo, saltos.evaluar(puntos, frecuencia, metodo, CFG)


# --- Qué cambio se mide ----------------------------------------------------------------------------

def test_positive_series_use_log_changes_and_rates_use_differences():
    assert evaluar(mensual(ruido(60, 1)))[0]["medida"] == "log"
    assert evaluar(mensual([5 + 0.1 * math.sin(i) for i in range(60)]), tipo_variacion="diferencia")[0]["medida"] == "dif"


def test_series_that_change_sign_use_differences():
    saldo = [10 * math.sin(i / 3) for i in range(60)]
    assert evaluar(mensual(saldo))[0]["medida"] == "dif"


def test_series_with_zero_months_get_a_floor():
    # Fruta de temporada: 4 meses con exportaciones y 8 casi en cero.
    temporada = [100, 120, 80, 40] + [0.01] * 8
    metodo, _ = evaluar(mensual(temporada * 8))
    assert metodo["medida"] == "log" and metodo["piso"] and metodo["estacional"]


def test_policy_rates_move_in_steps_and_use_the_fixed_limit():
    tpm = [5.0] * 200 + [5.25] * 60 + [5.0] * 40
    metodo, medido = evaluar(diaria(tpm), "D", "diferencia")
    assert metodo["medida"] == "escalonada" and medido is None


# --- Estacionalidad --------------------------------------------------------------------------------

def test_strong_seasonal_pattern_is_not_a_jump_but_an_unusual_month_is():
    azar = random.Random(3)
    patron = [1.0, 0.9, 1.0, 1.0, 1.1, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.6]  # cada diciembre sube 60%
    valores = [100 * patron[i % 12] * math.exp(azar.gauss(0, 0.01)) for i in range(120)]
    metodo, medido = evaluar(mensual(valores))
    assert metodo["estacional"]
    assert abs(medido[1]) < CFG["desviaciones"]["M"]  # otro diciembre más: normal
    # Un diciembre que en vez de subir 60% baja 20% sí es anormal.
    valores[-1] = valores[-2] * 0.8
    assert abs(evaluar(mensual(valores))[1][1]) > CFG["desviaciones"]["M"]


# --- Cuándo es anormal -----------------------------------------------------------------------------

def test_wrongly_loaded_value_is_flagged_and_normal_noise_is_not():
    valores = ruido(120, 5)
    assert abs(evaluar(mensual(valores))[1][1]) < CFG["desviaciones"]["M"]
    valores[-1] = valores[-2] * 10  # un dato 10 veces más grande
    fecha, z, texto = evaluar(mensual(valores))[1]
    assert z > CFG["desviaciones"]["M"] and fecha == "2019-12-01" and "+900,0%" in texto


def test_same_change_is_normal_for_a_volatile_series_and_anormal_for_a_stable_one():
    # Una caída de 30% es normal en una serie que se mueve ±30% y muy rara en una que se mueve ±1%.
    volatil, estable = ruido(120, 7, escala=0.3), ruido(120, 7, escala=0.01)
    volatil[-1], estable[-1] = volatil[-2] * 0.7, estable[-2] * 0.7
    assert abs(evaluar(mensual(volatil))[1][1]) < CFG["desviaciones"]["M"]
    assert abs(evaluar(mensual(estable))[1][1]) > CFG["desviaciones"]["M"]


def test_short_history_cannot_be_measured():
    assert evaluar(mensual(ruido(20, 2)))[1] is None


def test_history_measures_each_point_with_the_data_known_that_day():
    valores = ruido(120, 9)
    valores[60] = valores[59] * 3
    medidos = saltos.historial(mensual(valores), "M", evaluar(mensual(valores))[0], CFG)
    anormales = [fecha for fecha, _, z in medidos if abs(z) > CFG["desviaciones"]["M"]]
    assert anormales[0] == "2015-01-01"  # el dato 61 (enero de 2015), al subir; y febrero, al volver


def test_amounts_keep_the_thousands_separator():
    valores = [1019.27 + i % 5 for i in range(119)] + [0.0]
    texto = evaluar(mensual(valores))[1][2]
    assert "pasó de 1.022,27 a 0,00" in texto and " veces su variación habitual" in texto


# --- En calidad.py ---------------------------------------------------------------------------------

def entrada(clave, frecuencia="M", tipo_variacion="porcentual"):
    return {"clave": clave, "tipo": "serie", "nombre": clave, "frecuencia": frecuencia,
            "tipo_variacion": tipo_variacion, "archivo": f"bcch/{clave}.json"}


def test_quality_check_warns_on_anormal_data_and_skips_ignored_series():
    malo = ruido(120, 11)
    malo[-1] = 0.0001  # la fuente entregó casi cero
    datos = {"bcch/a.json": mensual(malo), "bcch/b.json": mensual(ruido(120, 12)),
             "bcch/pob_x.json": mensual(malo), "bcch/dipres_balance.json": mensual(malo)}
    avisos = calidad.revisar_saltos([entrada(c) for c in ("a", "b", "pob_x", "dipres_balance")], CFG, datos.get)
    assert [a["clave"] for a in avisos] == ["a", "dipres_balance"]  # pob_* se ignora; el balance se revisa igual
    assert "muy anormal" in avisos[0]["detalle"] and "-100,0%" in avisos[0]["detalle"]


def test_short_series_fall_back_to_the_fixed_limit():
    datos = {"bcch/a.json": [{"date": "2026-01-01", "value": 100}, {"date": "2026-01-02", "value": 130}]}
    avisos = calidad.revisar_saltos([entrada("a", "D")], CFG, datos.get)
    assert len(avisos) == 1 and "límite 15 %" in avisos[0]["detalle"]


# --- Series de temporada (fruta) ---------------------------------------------------------------------

def cereza(ultimo_noviembre):
    """12 temporadas: ene, feb, nov y dic con exportaciones muy variables; el resto del año, casi nada.
    Termina en un noviembre."""
    azar = random.Random(7)
    valores = []
    for _ in range(12):
        fuerza = {0: 1000, 1: 300, 10: 60, 11: 600}
        valores += [fuerza[mes] * math.exp(azar.gauss(0, 0.4)) if mes in fuerza else 0.01 for mes in range(12)]
    return mensual(valores[:-2] + [ultimo_noviembre])


def test_a_normal_season_start_is_not_a_jump_even_if_most_months_are_empty():
    # El caso real de la cereza en noviembre de 2026: el doble de lo habitual en ese mes es normal.
    metodo, (_, z, _) = evaluar(cereza(130))
    assert metodo["piso"] and metodo["estacional"]
    assert abs(z) < CFG["desviaciones"]["M"]


def test_a_season_start_a_thousand_times_larger_is_still_a_jump():
    _, (_, z, _) = evaluar(cereza(60000))
    assert z > CFG["desviaciones"]["M"]
