"""ARIMA: estimación, elección de rezagos y pronóstico con bandas, con statsmodels.

Un ARIMA(p, d, q) explica el valor de cada período con sus p valores anteriores (parte AR) y con las
q sorpresas anteriores (parte MA), después de diferenciar la serie d veces. Aquí se estiman todas las
combinaciones de p y q hasta el máximo de config/modelos.yaml y se elige la de menor criterio (AIC o
BIC). El resultado no tiene fecha de cálculo: el archivo de gold solo cambia si cambian los datos o la
configuración.
"""

import itertools
import warnings

import numpy as np
from statsmodels.tsa.arima.model import ARIMA

CRITERIOS = ("aic", "bic")
MESES_POR_PERIODO = {"M": 1, "T": 3}
DECIMALES = 4


def fechas_siguientes(ultima, pasos, frecuencia):
    """Las `pasos` fechas que siguen a `ultima` ('YYYY-MM-01'), mensuales ("M") o trimestrales ("T")."""
    salto = MESES_POR_PERIODO[frecuencia]
    anio, mes = int(ultima[:4]), int(ultima[5:7])
    fechas = []
    for _ in range(pasos):
        indice = anio * 12 + (mes - 1) + salto
        anio, mes = indice // 12, indice % 12 + 1
        fechas.append(f"{anio}-{mes:02d}-01")
    return fechas


def muestra(datos, desde, frecuencia):
    """(fechas, valores) desde `desde`, sin los vacíos de las puntas. Un vacío o un período que falta en
    medio es un error: el modelo supone que los datos son seguidos."""
    puntos = [p for p in datos if p["date"] >= desde]
    while puntos and puntos[0]["value"] is None:
        puntos.pop(0)
    while puntos and puntos[-1]["value"] is None:
        puntos.pop()
    for anterior, actual in zip(puntos, puntos[1:], strict=False):
        if actual["value"] is None:
            raise ValueError(f"dato vacío en {actual['date']}")
        esperada = fechas_siguientes(anterior["date"], 1, frecuencia)[0]
        if actual["date"] != esperada:
            raise ValueError(f"falta el dato de {esperada}")
    return [p["date"] for p in puntos], [float(p["value"]) for p in puntos]


def _tendencia(d, constante):
    """Término determinístico de statsmodels: media con d = 0, deriva (tendencia) con d = 1, nada sin constante."""
    if not constante:
        return "n"
    return "c" if d == 0 else "t"


def _ajustar(valores, orden, constante):
    """Modelo estimado, o None si la optimización no convergió."""
    with warnings.catch_warnings():
        # Avisos de los valores iniciales de la optimización: no cambian el resultado; la convergencia se revisa abajo.
        warnings.simplefilter("ignore")
        try:
            resultado = ARIMA(np.asarray(valores), order=orden, trend=_tendencia(orden[1], constante)).fit()
        except (np.linalg.LinAlgError, ValueError):
            return None
    return resultado if resultado.mle_retvals.get("converged", True) else None


def elegir(valores, config):
    """(modelo elegido, candidatos): estima cada (p, q) de la grilla y elige el de menor criterio.
    A igual criterio gana el modelo más chico."""
    d, criterio = config["d"], config["criterio"]
    estimados, candidatos = [], []
    for p, q in itertools.product(range(config["max_p"] + 1), range(config["max_q"] + 1)):
        resultado = _ajustar(valores, (p, d, q), config["constante"])
        if resultado is None:
            candidatos.append({"orden": [p, d, q], "convergio": False})
            continue
        aic, bic = round(float(resultado.aic), DECIMALES), round(float(resultado.bic), DECIMALES)
        candidatos.append({"orden": [p, d, q], "convergio": True, "aic": aic, "bic": bic})
        estimados.append(({"aic": aic, "bic": bic}[criterio], p + q, p, resultado))
    if not estimados:
        raise ValueError("ninguna combinación de rezagos convergió")
    return min(estimados, key=lambda e: e[:3])[3], candidatos


def _redondear(x):
    return round(float(x), DECIMALES)


def estimar(config, indicador, bandas):
    """Estima el modelo de `config` (una entrada de config/modelos.yaml) sobre el indicador de gold
    ({"unidad", "frecuencia", "datos"}) y devuelve especificación, muestra y pronóstico con bandas."""
    frecuencia = indicador["frecuencia"]
    fechas, valores = muestra(indicador["datos"], config["desde"], frecuencia)
    if len(valores) < config["minimo_observaciones"]:
        raise ValueError(f"hay {len(valores)} datos desde {config['desde']} y se piden al menos "
                         f"{config['minimo_observaciones']}")
    resultado, candidatos = elegir(valores, config)
    errores = np.asarray(resultado.bse)

    pasos = max(config["horizontes"])
    pronostico = resultado.get_forecast(pasos)
    media = np.asarray(pronostico.predicted_mean)
    intervalos = {nivel: np.asarray(pronostico.conf_int(alpha=1 - nivel / 100)) for nivel in bandas}
    camino = [{"date": fecha, "horizonte": h + 1, "value": _redondear(media[h]),
               "bandas": {str(nivel): [_redondear(intervalos[nivel][h][0]), _redondear(intervalos[nivel][h][1])]
                          for nivel in bandas}}
              for h, fecha in enumerate(fechas_siguientes(fechas[-1], pasos, frecuencia))]

    return {
        "serie": {"indicador": config["indicador"], "unidad": indicador.get("unidad"), "frecuencia": frecuencia},
        "muestra": {"desde": fechas[0], "hasta": fechas[-1], "observaciones": len(valores)},
        "ultimo_dato": {"date": fechas[-1], "value": valores[-1]},
        "especificacion": {
            "modelo": "ARIMA",
            "orden": list(resultado.model.order),
            "constante": config["constante"],
            "criterio": config["criterio"],
            "explicacion": config["explicacion"],
            "coeficientes": [{"nombre": nombre, "valor": _redondear(valor), "error_estandar": _redondear(error)}
                             for nombre, valor, error in zip(resultado.param_names, resultado.params, errores, strict=True)],
            "aic": _redondear(resultado.aic),
            "bic": _redondear(resultado.bic),
            "candidatos": candidatos,
        },
        "horizontes": config["horizontes"],
        "bandas": bandas,
        "pronostico": camino,
    }
