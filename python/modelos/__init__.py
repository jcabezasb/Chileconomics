"""Modelos de series de tiempo y pronóstico (issue #56). Los arma construir_gold.py en
public/data/gold/modelos/<id>.json.

Es un ejercicio académico, no un pronóstico oficial. Qué se modela y cómo (serie, muestra, rezagos,
horizontes, bandas) está en config/modelos.yaml; aquí solo se estima. Cada tipo de modelo vive en su
propio archivo (arima.py) con una función `estimar(config_modelo, indicador, bandas)`.
"""

from config import cargar
from modelos import arima

_CONFIG = cargar("modelos")
NOTA = _CONFIG["nota"]
BANDAS = _CONFIG["bandas"]
MODELOS = _CONFIG["modelos"]

TIPOS = {"arima": arima.estimar}


def construir(leer_indicador):
    """{id: contenido de modelos/<id>.json} de los modelos que se pudieron estimar.

    leer_indicador(id) devuelve el JSON del indicador de gold (o None). Si a un modelo le falta su
    indicador o la estimación falla, no aparece en el resultado (y en gold queda su archivo anterior).
    """
    salidas = {}
    for modelo in MODELOS:
        indicador = leer_indicador(modelo["indicador"])
        if not indicador:
            print(f"   {modelo['id']}: falta el indicador {modelo['indicador']}; queda el archivo anterior")
            continue
        try:
            resultado = TIPOS[modelo["tipo"]](modelo, indicador, BANDAS)
        except ValueError as error:
            print(f"   {modelo['id']}: no se pudo estimar ({error}); queda el archivo anterior")
            continue
        salidas[modelo["id"]] = {"id": modelo["id"], "nombre": modelo["nombre"], "nota": NOTA, **resultado}
    return salidas
