"""Modelos de series de tiempo y pronóstico (issue #56). Los arma construir_gold.py en
public/data/gold/modelos/<variable>.json.

Es un ejercicio académico, no un pronóstico oficial. Se ordena por variable: cada variable de
config/modelos.yaml tiene su muestra, sus horizontes y una lista de modelos que compiten. Cada tipo de
modelo vive en su propio archivo (arima.py) con una función
`estimar(config_modelo, valores, fechas_futuras, bandas) -> {especificacion, pronostico}`.
"""

from config import ErrorDeConfiguracion, cargar
from modelos import arima
from modelos.series import fechas_siguientes, muestra

TIPOS = {"arima": arima.estimar}


def validar(variables):
    """Error al cargar si una combinación de config/modelos.yaml no se puede estimar."""
    for variable in variables:
        for modelo in variable["modelos"]:
            if modelo["tipo"] == "arima" and modelo["constante"] and modelo["max_d"] > 1:
                # Con d = 2, statsmodels solo acepta tendencias de orden 2 o más (una cuadrática, sin sentido
                # económico aquí): todos los candidatos fallarían.
                raise ErrorDeConfiguracion(
                    f"config/modelos.yaml, {variable['id']}/{modelo['id']}: con constante: true, max_d puede ser "
                    "0 o 1 (con d = 2 no se puede estimar una deriva)")
    return variables


_CONFIG = cargar("modelos")
NOTA = _CONFIG["nota"]
BANDAS = _CONFIG["bandas"]
VARIABLES = validar(_CONFIG["variables"])


def estimar_variable(variable, indicador, bandas=BANDAS):
    """Contenido de modelos/<variable>.json: la muestra y el pronóstico de cada modelo de la variable.
    Error (ValueError) si faltan datos o algún modelo no se puede estimar."""
    frecuencia = indicador["frecuencia"]
    fechas, valores = muestra(indicador["datos"], variable["desde"], frecuencia)
    if len(valores) < variable["minimo_observaciones"]:
        raise ValueError(f"hay {len(valores)} datos desde {variable['desde']} y se piden al menos "
                         f"{variable['minimo_observaciones']}")
    futuras = fechas_siguientes(fechas[-1], max(variable["horizontes"]), frecuencia)
    resultados = []
    for modelo in variable["modelos"]:
        estimado = TIPOS[modelo["tipo"]](modelo, valores, futuras, bandas)
        resultados.append({"id": modelo["id"], "nombre": modelo["nombre"], "tipo": modelo["tipo"],
                           "explicacion": modelo["explicacion"], **estimado})
    return {
        "id": variable["id"],
        "nombre": variable["nombre"],
        "nota": NOTA,
        "serie": {"indicador": variable["indicador"], "unidad": indicador.get("unidad"), "frecuencia": frecuencia},
        "muestra": {"desde": fechas[0], "hasta": fechas[-1], "observaciones": len(valores)},
        "ultimo_dato": {"date": fechas[-1], "value": valores[-1]},
        "horizontes": variable["horizontes"],
        "bandas": bandas,
        "modelos": resultados,
    }


def construir(leer_indicador):
    """{id de variable: contenido de modelos/<id>.json} de las variables que se pudieron estimar.

    leer_indicador(id) devuelve el JSON del indicador de gold (o None). Si a una variable le falta su
    indicador o uno de sus modelos falla, no aparece en el resultado (y en gold queda su archivo anterior,
    con todos sus modelos de la misma corrida).
    """
    salidas = {}
    for variable in VARIABLES:
        indicador = leer_indicador(variable["indicador"])
        if not indicador:
            print(f"   {variable['id']}: falta el indicador {variable['indicador']}; queda el archivo anterior")
            continue
        try:
            salidas[variable["id"]] = estimar_variable(variable, indicador)
        except ValueError as error:
            print(f"   {variable['id']}: no se pudo estimar ({error}); queda el archivo anterior")
    return salidas
