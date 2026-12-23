"""Modelos de referencia: la vara mínima que tiene que superar cualquier modelo (issue #56, etapa 2).

  paseo_aleatorio      el próximo dato es igual al último. Para la inflación, "el año que viene será como
                       este". Bandas: el cambio típico de un mes (desviación estándar de las diferencias),
                       que se acumula con el horizonte (crece con la raíz de h).
  promedio_historico   todos los datos futuros son el promedio de la muestra. Bandas: la desviación estándar
                       de la serie (más la incertidumbre del promedio), igual en todos los horizontes.

No necesitan statsmodels ni numpy: es aritmética simple. Mismas funciones que arima.py (especificar,
pronosticar, estimar), para que la evaluación los trate igual.
"""

import math
from statistics import NormalDist, fmean, stdev

from modelos.series import camino, redondear

NOMBRES = {"paseo_aleatorio": "Paseo aleatorio", "promedio_historico": "Promedio histórico"}


def _z(nivel):
    """Cuántas desviaciones estándar abarca una banda de `nivel`% en una normal (68 -> ~1, 95 -> ~1,96)."""
    return NormalDist().inv_cdf(0.5 + nivel / 200)


def especificar(config, valores):
    """Sin nada que elegir: la especificación es el tipo mismo."""
    return {}


def pronosticar(config, especificacion, valores, pasos):
    if config["tipo"] == "paseo_aleatorio":
        return [float(valores[-1])] * pasos
    return [fmean(valores)] * pasos


def estimar(config, valores, fechas_futuras, bandas):
    pasos = len(fechas_futuras)
    media = pronosticar(config, {}, valores, pasos)
    if config["tipo"] == "paseo_aleatorio":
        desviacion = stdev(b - a for a, b in zip(valores, valores[1:], strict=False))
        anchos = [desviacion * math.sqrt(h) for h in range(1, pasos + 1)]
        parametros = {"ultimo_valor": redondear(valores[-1]), "desviacion_mensual": redondear(desviacion)}
    else:
        desviacion = stdev(valores)
        anchos = [desviacion * math.sqrt(1 + 1 / len(valores))] * pasos
        parametros = {"promedio": redondear(media[0]), "desviacion": redondear(desviacion)}
    intervalos = {nivel: [(m - _z(nivel) * a, m + _z(nivel) * a) for m, a in zip(media, anchos, strict=True)]
                  for nivel in bandas}
    return {"especificacion": {"modelo": NOMBRES[config["tipo"]], "parametros": parametros},
            "pronostico": camino(fechas_futuras, media, intervalos)}
