"""Evaluación fuera de muestra: qué tan bien habría pronosticado cada modelo (issue #56, etapa 2).

Se repite lo que habría pasado si cada modelo se hubiera usado en el pasado. Para cada mes desde
`evaluacion.desde` (el "origen"):

  1. se toman solo los datos hasta ese mes;
  2. cada modelo pronostica los meses siguientes con esos datos;
  3. el pronóstico a h meses se compara con el dato que se conoció después.

Con todos los orígenes se calculan, por modelo y horizonte, el RMSE (raíz del error cuadrático medio: castiga
más los errores grandes), el MAE (error absoluto medio) y el sesgo (error medio: positivo si el modelo tiende
a pronosticar de más). Gana en cada horizonte el de menor RMSE. El RMSE relativo al paseo aleatorio dice si un
modelo le gana a "el futuro será igual que hoy" (menos de 1) o no.

Cada modelo repite su búsqueda (los rezagos del ARIMA, por ejemplo) cada `reespecificar_cada` orígenes y en
los demás solo reestima sus coeficientes: repetir la búsqueda en cada uno de los ~200 orígenes tomaría casi una
hora. Todos los modelos se evalúan en los mismos orígenes, así que sus errores se pueden comparar.

Los datos son los de hoy cortados en cada origen (ver `evaluacion.nota` en config/modelos.yaml).
"""

import importlib
import math
from statistics import fmean

from modelos.series import redondear


def _modulo(tipo, tipos):
    return importlib.import_module(f"modelos.{tipos[tipo]}")


def origenes(fechas, desde):
    """Índices de los orígenes: los meses desde `desde` que tienen al menos un dato después."""
    return [i for i, fecha in enumerate(fechas[:-1]) if fecha >= desde]


def errores_del_modelo(modelo, valores, indices, horizontes, cada, tipos):
    """{h: [error = pronóstico − dato]} de un modelo en los orígenes `indices`."""
    modulo = _modulo(modelo["tipo"], tipos)
    pasos = max(horizontes)
    errores = {h: [] for h in horizontes}
    especificacion = None
    for k, i in enumerate(indices):
        conocidos = valores[:i + 1]
        if especificacion is None or k % cada == 0:
            especificacion = modulo.especificar(modelo, conocidos)
        pronostico = modulo.pronosticar(modelo, especificacion, conocidos, pasos)
        if pronostico is None:  # con los coeficientes nuevos no convergió: se busca de nuevo
            especificacion = modulo.especificar(modelo, conocidos)
            pronostico = modulo.pronosticar(modelo, especificacion, conocidos, pasos)
        if pronostico is None:
            raise ValueError(f"{modelo['id']} no se pudo estimar con los datos hasta la posición {i}")
        for h in horizontes:
            if i + h < len(valores):
                errores[h].append(pronostico[h - 1] - valores[i + h])
    return errores


def resumen(errores):
    """{rmse, mae, sesgo, n} de una lista de errores (None si está vacía)."""
    if not errores:
        return None
    return {"rmse": redondear(math.sqrt(fmean(e * e for e in errores))), "mae": redondear(fmean(abs(e) for e in errores)),
            "sesgo": redondear(fmean(errores)), "n": len(errores)}


def evaluar(variable, fechas, valores, tipos):
    """Bloque `evaluacion` de modelos/<variable>.json, o None si la variable no tiene evaluación configurada o no
    hay orígenes desde `evaluacion.desde`."""
    config = variable.get("evaluacion")
    if not config:
        return None
    indices = origenes(fechas, config["desde"])
    if not indices:
        return None
    horizontes = variable["horizontes"]
    por_modelo = {m["id"]: errores_del_modelo(m, valores, indices, horizontes, config["reespecificar_cada"], tipos)
                  for m in variable["modelos"]}
    referencia = config.get("referencia")
    tabla = []
    for modelo in variable["modelos"]:
        filas = []
        for h in horizontes:
            fila = resumen(por_modelo[modelo["id"]][h])
            if fila is None:
                continue
            base = resumen(por_modelo[referencia][h]) if referencia in por_modelo else None
            fila["relativo_referencia"] = redondear(fila["rmse"] / base["rmse"]) if base and base["rmse"] else None
            filas.append({"horizonte": h, **fila})
        tabla.append({"id": modelo["id"], "nombre": modelo["nombre"], "errores": filas})
    ganadores = []
    for h in horizontes:
        # A igual RMSE gana el primero de la lista de config/modelos.yaml.
        con_dato = [(fila["rmse"], orden, m["id"]) for orden, m in enumerate(tabla)
                    for fila in m["errores"] if fila["horizonte"] == h]
        if con_dato:
            ganadores.append({"horizonte": h, "modelo": min(con_dato)[2]})
    return {
        "metodo": "Fuera de muestra con origen móvil: en cada mes se estima solo con los datos hasta ese mes y se "
                  "compara el pronóstico con lo que pasó después.",
        "nota": config["nota"],
        "desde": fechas[indices[0]],
        "hasta": fechas[indices[-1]],
        "origenes": len(indices),
        "reespecificar_cada": config["reespecificar_cada"],
        "referencia": referencia,
        "modelos": tabla,
        "ganadores": ganadores,
    }
