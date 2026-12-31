"""Pruebas del laboratorio de series de tiempo (python/modelos/laboratorio.py)."""

import pytest

from modelos import arima, laboratorio
from modelos.series import redondear
from test_modelos import ARIMA, VARIABLE, _ar1, _mensual

LABORATORIO = {"serie_mensual": "inflacion_mensual", "modelo": "arima_automatico", "rezagos": 24,
               "residuos_iniciales": 12, "significancia": 0.05}
CON_LABORATORIO = {**VARIABLE, "modelos": [{**ARIMA, "max_p": 2, "max_q": 2}], "laboratorio": LABORATORIO}


def _serie(valores):
    return {"unidad": "%", "frecuencia": "M", "datos": _mensual(valores)}


@pytest.fixture(scope="module")
def salida():
    # La anual, sin redondear, como sale de gold.
    anual = [x / 3 for x in _ar1(240)]
    # La mensual: ruido chico y un salto cada diciembre.
    mensual = [round(0.2 + (0.8 if i % 12 == 11 else 0) + x / 100, 4) for i, x in enumerate(_ar1(240))]
    return laboratorio.armar(CON_LABORATORIO, _serie(anual), _serie(mensual))


def _candidato(salida, orden):
    return next(c for c in salida["candidatos"] if c["orden"] == orden)


def test_estan_todos_los_candidatos_con_su_pronostico(salida):
    assert len(salida["candidatos"]) == 9
    for c in salida["candidatos"]:
        assert c["convergio"]
        assert len(c["acf"]) == 24
        assert len(c["pronostico"]) == max(salida["horizontes"])
        assert set(c["pronostico"][0]["bandas"]) == {"68", "95"}
    assert _candidato(salida, [2, 0, 1])["parametros"] == 5  # 2 AR, 1 MA, la media y la varianza


def test_autocorrelaciones_sin_el_rezago_cero(salida):
    anual = salida["series"]["anual"]
    assert len(anual["acf"]) == len(anual["pacf"]) == 24
    assert 0.5 < anual["acf"][0] < 0.85  # un AR(1) con phi = 0,7
    assert anual["acf"][0] == pytest.approx(anual["pacf"][0], abs=0.01)
    assert anual["banda"] == pytest.approx(1.96 / 240**0.5, abs=1e-4)


def test_el_modelo_correcto_deja_residuos_limpios_y_uno_sin_memoria_no(salida):
    assert _candidato(salida, [1, 0, 0])["ljung_box"]["pasa"] is True
    sin_memoria = _candidato(salida, [0, 0, 0])["ljung_box"]
    assert sin_memoria["pasa"] is False
    assert sin_memoria["p_valor"] < 0.01


def test_ljung_box_descuenta_los_parametros_estimados(salida):
    from statsmodels.stats.diagnostic import acorr_ljungbox
    valores = [redondear(x / 3) for x in _ar1(240)]
    residuos = arima._ajustar(valores, (2, 0, 1), CON_LABORATORIO["modelos"][0]).resid[12:]
    esperado = acorr_ljungbox(residuos, lags=[24], model_df=3)["lb_pvalue"].iloc[0]
    assert _candidato(salida, [2, 0, 1])["ljung_box"]["estadistico"] > 0
    assert _candidato(salida, [2, 0, 1])["ljung_box"]["p_valor"] == pytest.approx(esperado, abs=1e-4)


def test_elegidos_coinciden_con_la_busqueda_del_arima(salida):
    elegido = arima.especificar(CON_LABORATORIO["modelos"][0], [x / 3 for x in _ar1(240)])
    assert salida["elegidos"]["aic"] == elegido["orden"]
    assert set(salida["elegidos"]) == {"aic", "bic"}


def test_promedio_por_mes_muestra_la_estacionalidad(salida):
    por_mes = salida["series"]["mensual"]["por_mes"]
    assert len(por_mes) == 12
    assert por_mes[11] == max(por_mes)
    assert por_mes[11] - por_mes[0] == pytest.approx(0.8, abs=0.05)


def test_un_candidato_que_no_converge_queda_sin_pronostico():
    variable = {**CON_LABORATORIO, "modelos": [{**ARIMA, "max_p": 2, "max_q": 2, "max_iteraciones": 20}]}
    candidatos = laboratorio.armar(variable, _serie(_ar1(120)), _serie(_ar1(120)))["candidatos"]
    fallidos = [c for c in candidatos if not c["convergio"]]
    assert 0 < len(fallidos) < 9
    assert all(set(c) == {"orden", "convergio"} for c in fallidos)


def test_la_autocorrelacion_parcial_nunca_pasa_de_uno():
    # Suma móvil de 12 meses, como la inflación anual: con el método por defecto de statsmodels daba 21,7.
    meses = _ar1(320, phi=0.6, media=0.3, semilla=2)
    anual = [round(sum(meses[i - 12:i]), 4) for i in range(12, len(meses))]
    pacf = laboratorio._serie(_serie(anual), "2001-01-01", LABORATORIO)["pacf"]
    assert max(abs(r) for r in pacf) <= 1


def test_los_modelos_se_estiman_con_los_datos_que_se_publican(salida):
    # Los cuadernos parten de los datos publicados (redondeados): tienen que llegar al mismo AIC.
    publicados = [punto["value"] for punto in salida["series"]["anual"]["datos"]]
    for orden in ([1, 0, 0], [2, 0, 2]):
        resultado = arima._ajustar(publicados, tuple(orden), CON_LABORATORIO["modelos"][0])
        assert _candidato(salida, orden)["aic"] == pytest.approx(resultado.aic, abs=1e-4)
