"""ARIMA automático: elige la diferenciación, los rezagos y pronostica con bandas, con statsmodels.

Un ARIMA(p, d, q) explica el valor de cada período con sus p valores anteriores (parte AR) y con las
q sorpresas anteriores (parte MA), después de diferenciar la serie d veces. Nada queda fijo:

  1. d: una prueba de raíz unitaria (KPSS o ADF) decide si la serie es estacionaria; si no lo es, se
     diferencia y se vuelve a probar, hasta max_d. Va primero y por separado porque el AIC de modelos
     con distinto d no se puede comparar (miden el ajuste de series distintas).
  2. p y q: se estiman todas las combinaciones hasta max_p y max_q y se elige la de menor criterio.

Con `orden` fijo en la configuración (por ejemplo [1, 0, 0], un AR(1)) no se busca nada: se estima ese
modelo. Así se arman las referencias simples contra las que compite el ARIMA automático.

Las reglas están en config/modelos.yaml. El resultado no tiene fecha de cálculo: el archivo de gold
solo cambia si cambian los datos o la configuración.
"""

import itertools
import warnings

import numpy as np
from statsmodels.tsa.arima.model import ARIMA
from statsmodels.tsa.stattools import adfuller, kpss

from modelos.series import camino, redondear

CRITERIOS = ("aic", "bic")
PRUEBAS = ("kpss", "adf")


def probar(valores, prueba, significancia):
    """{estadistico, p_valor, estacionaria} de la prueba de raíz unitaria sobre `valores`."""
    with warnings.catch_warnings():
        # KPSS avisa cuando el p-valor cae fuera de su tabla (entre 0,01 y 0,10) y lo deja en el borde.
        warnings.simplefilter("ignore")
        if prueba == "kpss":
            # Hipótesis nula: la serie es estacionaria (alrededor de una media).
            estadistico, p_valor = kpss(valores, regression="c", nlags="auto")[:2]
            estacionaria = p_valor > significancia
        else:
            # Hipótesis nula: la serie tiene raíz unitaria (no es estacionaria).
            estadistico, p_valor = adfuller(valores, autolag="AIC")[:2]
            estacionaria = p_valor < significancia
    return {"estadistico": redondear(estadistico), "p_valor": redondear(p_valor), "estacionaria": bool(estacionaria)}


def elegir_d(valores, config):
    """(d, pruebas): el menor d hasta max_d con el que la serie diferenciada resulta estacionaria
    (max_d si ninguna lo es) y el resultado de cada prueba hecha."""
    pruebas = []
    for d in range(config["max_d"] + 1):
        resultado = {"d": d, **probar(np.diff(valores, n=d), config["prueba"], config["significancia"])}
        pruebas.append(resultado)
        if resultado["estacionaria"]:
            return d, pruebas
    return config["max_d"], pruebas


def _tendencia(d, constante):
    """Término determinístico de statsmodels: media con d = 0, deriva (tendencia) con d = 1, nada sin constante."""
    if not constante:
        return "n"
    return "c" if d == 0 else "t"


def _ajustar(valores, orden, config):
    """Modelo estimado, o None si la optimización no convergió en `max_iteraciones` pasos."""
    with warnings.catch_warnings():
        # Avisos de los valores iniciales de la optimización: no cambian el resultado; la convergencia se revisa abajo.
        warnings.simplefilter("ignore")
        try:
            modelo = ARIMA(np.asarray(valores), order=orden, trend=_tendencia(orden[1], config["constante"]))
            resultado = modelo.fit(method_kwargs={"maxiter": config["max_iteraciones"]})
        except (np.linalg.LinAlgError, ValueError):
            return None
    return resultado if resultado.mle_retvals.get("converged", True) else None


def elegir(valores, d, config):
    """(modelo elegido, candidatos): estima cada (p, q) de la grilla con el d dado y elige el de menor
    criterio. A igual criterio gana el modelo más chico."""
    criterio = config["criterio"]
    estimados, candidatos = [], []
    for p, q in itertools.product(range(config["max_p"] + 1), range(config["max_q"] + 1)):
        resultado = _ajustar(valores, (p, d, q), config)
        if resultado is None:
            candidatos.append({"orden": [p, d, q], "convergio": False})
            continue
        aic, bic = redondear(resultado.aic), redondear(resultado.bic)
        candidatos.append({"orden": [p, d, q], "convergio": True, "aic": aic, "bic": bic})
        estimados.append(({"aic": aic, "bic": bic}[criterio], p + q, p, resultado))
    if not estimados:
        raise ValueError("ninguna combinación de rezagos convergió")
    return min(estimados, key=lambda e: e[:3])[3], candidatos


def especificar(config, valores):
    """La especificación elegida con los datos `valores`: {orden, pruebas, candidatos, resultado (el modelo
    estimado)}. Con `orden` fijo en la configuración no hay búsqueda."""
    if "orden" in config:
        orden = tuple(config["orden"])
        resultado = _ajustar(valores, orden, config)
        if resultado is None:
            raise ValueError(f"el ARIMA{orden} no convergió")
        return {"orden": list(orden), "pruebas": [], "candidatos": [], "resultado": resultado}
    d, pruebas = elegir_d(valores, config)
    resultado, candidatos = elegir(valores, d, config)
    return {"orden": list(resultado.model.order), "pruebas": pruebas, "candidatos": candidatos, "resultado": resultado}


def pronosticar(config, especificacion, valores, pasos):
    """Pronóstico puntual (lista de `pasos` valores) con la especificación ya elegida, reestimando sus
    coeficientes con `valores`. Lo usa la evaluación fuera de muestra. None si no convergió."""
    resultado = _ajustar(valores, tuple(especificacion["orden"]), config)
    if resultado is None:
        return None
    return [float(x) for x in np.asarray(resultado.get_forecast(pasos).predicted_mean)]


def caminos(resultado, pasos, bandas):
    """(media, {nivel: [(bajo, alto) por horizonte]}) del pronóstico de un modelo ya estimado."""
    pronostico = resultado.get_forecast(pasos)
    return (np.asarray(pronostico.predicted_mean),
            {nivel: np.asarray(pronostico.conf_int(alpha=1 - nivel / 100)) for nivel in bandas})


def estimar(config, valores, fechas_futuras, bandas):
    """Busca (o toma, si el orden es fijo) y estima el ARIMA de `config` (un modelo de config/modelos.yaml)
    sobre `valores` y pronostica en `fechas_futuras`. Devuelve {especificacion, pronostico}."""
    elegido = especificar(config, valores)
    resultado, pruebas, candidatos = elegido["resultado"], elegido["pruebas"], elegido["candidatos"]
    media, intervalos = caminos(resultado, len(fechas_futuras), bandas)
    coeficientes = zip(resultado.param_names, resultado.params, np.asarray(resultado.bse), strict=True)
    return {
        "especificacion": {
            "modelo": "ARIMA",
            "busqueda": "orden fijo" if "orden" in config else "automática",
            "orden": list(resultado.model.order),
            "constante": config["constante"],
            "diferenciacion": ({"fija": True} if "orden" in config else
                               {"prueba": config["prueba"], "significancia": config["significancia"],
                                "max_d": config["max_d"], "pruebas": pruebas}),
            "criterio": config.get("criterio"),
            "coeficientes": [{"nombre": nombre, "valor": redondear(valor), "error_estandar": redondear(error)}
                             for nombre, valor, error in coeficientes],
            "aic": redondear(resultado.aic),
            "bic": redondear(resultado.bic),
            "candidatos": candidatos,
        },
        "pronostico": camino(fechas_futuras, media, intervalos),
    }

