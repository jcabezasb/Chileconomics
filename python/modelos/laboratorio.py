"""Datos del laboratorio de series de tiempo (/laboratorio, issue #56): material para aprender, no un pronóstico.

Por variable con bloque `laboratorio` en config/modelos.yaml, public/data/gold/modelos/laboratorio/<id>.json trae:

  - series: la variable y su versión mensual, con lo que se mira antes de elegir un modelo: autocorrelación (ACF),
    autocorrelación parcial (PACF), pruebas de raíz unitaria y promedio de cada mes del año;
  - candidatos: todos los modelos de la grilla del ARIMA automático, cada uno con su ajuste, su pronóstico y la
    autocorrelación de sus residuos.

La prueba de Ljung-Box pregunta si a los residuos les queda autocorrelación (hipótesis nula: no les queda). Se
descuentan los p + q rezagos estimados: sin eso, la prueba aprueba modelos de más.
"""

import itertools
import math
from statistics import fmean

import numpy as np
from statsmodels.stats.diagnostic import acorr_ljungbox
from statsmodels.tsa.stattools import acf, pacf

from modelos import arima
from modelos.series import camino, fechas_siguientes, muestra, redondear


def _autocorrelacion(valores, rezagos):
    """{acf, banda}: la autocorrelación en los rezagos 1..rezagos y ±banda, donde cae el 95% si no hay ninguna."""
    return {"acf": [redondear(r) for r in acf(valores, nlags=rezagos)[1:]],
            "banda": redondear(1.96 / math.sqrt(len(valores)))}


def _serie(indicador, desde, config):
    fechas, valores = muestra(indicador["datos"], desde, indicador["frecuencia"])
    por_mes = [[v for f, v in zip(fechas, valores, strict=True) if int(f[5:7]) == mes] for mes in range(1, 13)]
    return {
        "unidad": indicador.get("unidad"),
        "datos": [{"date": f, "value": redondear(v)} for f, v in zip(fechas, valores, strict=True)],
        **_autocorrelacion(valores, config["rezagos"]),
        # "ywm": el método por defecto pasa de 1 en series muy persistentes, como la inflación anual.
        "pacf": [redondear(r) for r in pacf(valores, nlags=config["rezagos"], method="ywm")[1:]],
        **{prueba: arima.probar(valores, prueba, config["significancia"]) for prueba in arima.PRUEBAS},
        "por_mes": [redondear(fmean(mes)) for mes in por_mes],
    }


def _candidato(orden, valores, modelo, config, futuras, bandas):
    resultado = arima._ajustar(valores, orden, modelo)
    if resultado is None:
        return {"orden": list(orden), "convergio": False}
    p, _, q = orden
    residuos = np.asarray(resultado.resid)[config["residuos_iniciales"]:]
    prueba = acorr_ljungbox(residuos, lags=[config["rezagos"]], model_df=p + q)
    estadistico, p_valor = (float(prueba[columna].iloc[0]) for columna in ("lb_stat", "lb_pvalue"))
    media, intervalos = arima.caminos(resultado, len(futuras), bandas)
    return {
        "orden": list(orden),
        "convergio": True,
        "parametros": len(resultado.params),
        "aic": redondear(resultado.aic),
        "bic": redondear(resultado.bic),
        **_autocorrelacion(residuos, config["rezagos"]),
        "ljung_box": {"rezagos": config["rezagos"], "estadistico": redondear(estadistico), "p_valor": redondear(p_valor),
                      "pasa": p_valor > config["significancia"]},
        "pronostico": camino(futuras, media, intervalos),
    }


def _menor(candidatos, criterio):
    """El orden de menor criterio; a igual criterio, el modelo más chico (como en arima.elegir)."""
    convergidos = [c for c in candidatos if c["convergio"]]
    if not convergidos:
        raise ValueError("ningún candidato del laboratorio convergió")
    return min(convergidos, key=lambda c: (c[criterio], c["orden"][0] + c["orden"][2], c["orden"][0]))["orden"]


def armar(variable, anual, mensual, bandas=(68, 95)):
    """Contenido de modelos/laboratorio/<id>.json. `anual` y `mensual`: los indicadores de gold (leer_serie)."""
    config = variable["laboratorio"]
    modelo = next(m for m in variable["modelos"] if m["id"] == config["modelo"])
    fechas, valores = muestra(anual["datos"], variable["desde"], anual["frecuencia"])
    valores = [redondear(v) for v in valores]  # los mismos que se publican: con ellos parten los cuadernos
    futuras = fechas_siguientes(fechas[-1], max(variable["horizontes"]), anual["frecuencia"])
    d, _ = arima.elegir_d(valores, modelo)
    candidatos = [_candidato((p, d, q), valores, modelo, config, futuras, bandas)
                  for p, q in itertools.product(range(modelo["max_p"] + 1), range(modelo["max_q"] + 1))]
    return {
        "id": variable["id"],
        "nombre": variable["nombre"],
        "horizontes": variable["horizontes"],
        "muestra": {"desde": fechas[0], "hasta": fechas[-1], "observaciones": len(valores)},
        "significancia": config["significancia"],
        "series": {"anual": _serie(anual, variable["desde"], config),
                   "mensual": _serie(mensual, variable["desde"], config)},
        "candidatos": candidatos,
        "elegidos": {criterio: _menor(candidatos, criterio) for criterio in arima.CRITERIOS},
    }
