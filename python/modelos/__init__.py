"""Modelos de series de tiempo y pronóstico (issue #56). Los estima estimar_modelos.py en
public/data/gold/modelos/<variable>.json.

Es un ejercicio académico, no un pronóstico oficial. Se ordena por variable: cada variable de
config/modelos.yaml tiene su muestra, sus horizontes y una lista de modelos que compiten. Cada tipo de
modelo vive en su propio archivo (arima.py) con una función
`estimar(config_modelo, valores, fechas_futuras, bandas) -> {especificacion, pronostico}`.
"""

import hashlib
import importlib
import json
from pathlib import Path

from config import ErrorDeConfiguracion, cargar
from modelos.series import fechas_siguientes, muestra

# Cada tipo es un archivo de esta carpeta. Se importa recién al estimar: así, revisar qué variables tienen
# datos nuevos (huella, pendientes) no necesita statsmodels y en GitHub no hay que instalarlo para eso.
TIPOS = ("arima",)


def _estimador(tipo):
    return importlib.import_module(f"modelos.{tipo}").estimar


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


def _version_codigo():
    """sha256 del código que estima (python/modelos/*.py y estimar_modelos.py), de las versiones fijas de sus
    librerías (requirements.txt y requirements-modelos.txt) y de la versión de Python (.python-version).
    Entra a la huella: si cambia alguno, todas las variables quedan pendientes, aunque la corrida que
    disparó el cambio no haya terminado."""
    carpeta = Path(__file__).resolve().parent
    raiz = carpeta.parents[1]
    archivos = [*sorted(carpeta.glob("*.py")), carpeta.parent / "estimar_modelos.py",
                raiz / "requirements.txt", raiz / "requirements-modelos.txt", raiz / ".python-version"]
    suma = hashlib.sha256()
    for archivo in archivos:
        suma.update(archivo.name.encode("utf-8") + b"\0")
        suma.update(archivo.read_bytes().replace(b"\r\n", b"\n") + b"\0")
    return suma.hexdigest()


VERSION_CODIGO = _version_codigo()

_CONFIG = cargar("modelos")
NOTA = _CONFIG["nota"]
BANDAS = _CONFIG["bandas"]
VARIABLES = validar(_CONFIG["variables"])


def huella(variable, indicador, bandas=BANDAS):
    """Huella (sha256) de todo lo que entra a la estimación de la variable: los datos de la muestra (desde la
    fecha de inicio), la unidad y la frecuencia del indicador, la configuración y la versión del código y de
    sus librerías (VERSION_CODIGO). Si la huella no cambió, el archivo de la variable saldría igual: no hace
    falta estimarla de nuevo. Cambia con un dato nuevo, con la corrección de un dato pasado de la muestra y
    con un cambio del código. Error (ValueError) si la muestra tiene huecos."""
    fechas, valores = muestra(indicador["datos"], variable["desde"], indicador["frecuencia"])
    entrada = {"variable": variable, "nota": NOTA, "bandas": bandas, "unidad": indicador.get("unidad"),
               "frecuencia": indicador["frecuencia"], "fechas": fechas, "valores": valores,
               "codigo": VERSION_CODIGO}
    texto = json.dumps(entrada, sort_keys=True, ensure_ascii=False, allow_nan=False)
    return hashlib.sha256(texto.encode("utf-8")).hexdigest()


def pendientes(leer_indicador, leer_publicado):
    """Ids de las variables que hay que estimar: las que no tienen archivo publicado o cuya huella cambió.

    leer_publicado(id) devuelve el modelos/<id>.json publicado (o None). Una variable a la que le falta su
    indicador o cuya muestra no se puede leer también queda pendiente: al estimarla, el error se avisa."""
    ids = []
    for variable in VARIABLES:
        publicado = leer_publicado(variable["id"])
        if not isinstance(publicado, dict):  # sin archivo, o un JSON que no es un objeto: se estima de nuevo
            publicado = {}
        indicador = leer_indicador(variable["indicador"])
        try:
            vigente = indicador and publicado.get("huella_datos") == huella(variable, indicador)
        except ValueError:
            vigente = False
        if not vigente:
            ids.append(variable["id"])
    return ids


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
        estimado = _estimador(modelo["tipo"])(modelo, valores, futuras, bandas)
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
        "huella_datos": huella(variable, indicador, bandas),
    }


def construir(leer_indicador, solo=None):
    """{id de variable: contenido de modelos/<id>.json} de las variables que se pudieron estimar (de todas,
    o solo de las de la lista `solo`).

    leer_indicador(id) devuelve el JSON del indicador de gold (o None). Si a una variable le falta su
    indicador o uno de sus modelos falla, no aparece en el resultado (y en gold queda su archivo anterior,
    con todos sus modelos de la misma corrida).
    """
    salidas = {}
    for variable in VARIABLES:
        if solo is not None and variable["id"] not in solo:
            continue
        indicador = leer_indicador(variable["indicador"])
        if not indicador:
            print(f"   {variable['id']}: falta el indicador {variable['indicador']}; queda el archivo anterior")
            continue
        try:
            salidas[variable["id"]] = estimar_variable(variable, indicador)
        except ValueError as error:
            print(f"   {variable['id']}: no se pudo estimar ({error}); queda el archivo anterior")
    return salidas
