"""Configuración del proyecto: lee los archivos YAML de la carpeta config/.

Todo lo que se puede querer cambiar sin tocar el código (direcciones de las fuentes, series que se
descargan, umbrales del semáforo, tolerancias) vive en config/ y se lee con `cargar`:

    from config import cargar
    cargar("fuentes")["bcch"]["api_url"]
    cargar("series/bcch")["nacionales"]["dolar"]

Ver config/README.md para saber qué hay en cada archivo.
"""

import copy
from functools import lru_cache
from pathlib import Path
from urllib.parse import urlsplit

import yaml
from urllib3.exceptions import LocationParseError
from urllib3.util import parse_url

LECTOR = getattr(yaml, "CSafeLoader", yaml.SafeLoader)  # el mismo lector seguro, pero en C: 10 veces más rápido

CARPETA = Path(__file__).resolve().parents[1] / "config"


class ErrorDeConfiguracion(ValueError):
    """Un archivo de config/ falta, no es YAML válido o le falta un campo."""


@lru_cache(maxsize=None)
def _leer(nombre):
    ruta = CARPETA / f"{nombre}.yaml"
    try:
        with open(ruta, encoding="utf-8") as archivo:
            contenido = yaml.load(archivo, Loader=LECTOR)
    except FileNotFoundError as error:
        raise ErrorDeConfiguracion(f"No existe config/{nombre}.yaml") from error
    except yaml.YAMLError as error:
        raise ErrorDeConfiguracion(f"config/{nombre}.yaml no es un YAML válido: {error}") from error
    if not isinstance(contenido, dict):
        raise ErrorDeConfiguracion(f"config/{nombre}.yaml debe ser un diccionario (clave: valor)")
    return contenido


def cargar(nombre):
    """Contenido de config/<nombre>.yaml. Es una copia: modificarla no cambia lo que leen los demás."""
    return copy.deepcopy(_leer(nombre))


def fuente(nombre):
    """Configuración de una fuente de config/fuentes.yaml, con los valores de `comun` completados."""
    todo = _leer("fuentes")
    if nombre not in todo:
        raise ErrorDeConfiguracion(f"config/fuentes.yaml no tiene la fuente {nombre!r}")
    return {**copy.deepcopy(todo.get("comun", {})), **copy.deepcopy(todo[nombre])}


def encabezados(config_fuente):
    """Encabezados HTTP para pedir archivos a una fuente (el nombre con que se presenta el sitio)."""
    return {"User-Agent": config_fuente["user_agent"]}


# Único servidor al que se mandan BCCH_USER y BCCH_PASSWORD. Va en el código a propósito: cambiarlo
# exige tocar Python, no solo un YAML.
DOMINIO_BCCH = "bcentral.cl"


def url_para_credenciales(url, dominio=DOMINIO_BCCH):
    """La URL de config/, solo si es https://<dominio o un subdominio>/... sin nada ambiguo.

    Se llama antes de mandar credenciales, para que un error al editar un YAML no las envíe a otro
    servidor. Se rechaza todo lo que distintas librerías podrían leer de forma distinta (usuario
    en la URL con @, barras invertidas, espacios, puerto), y el servidor se compara con el que
    entiende urllib3, la librería que usa requests para conectarse.
    """
    texto = str(url)
    partes = urlsplit(texto)
    servidor = (partes.hostname or "").lower()
    ambigua = any(c in texto for c in "@\\") or any(c.isspace() or ord(c) < 32 for c in texto)
    try:
        servidor_urllib3 = (parse_url(texto).host or "").lower()
    except LocationParseError:
        servidor_urllib3 = None
    valida = (
        not ambigua
        and partes.scheme == "https"
        and partes.port is None
        and servidor_urllib3 == servidor
        and (servidor == dominio or servidor.endswith(f".{dominio}"))
    )
    if not valida:
        raise ErrorDeConfiguracion(f"La dirección {texto!r} no es https://…{dominio}/: no se le mandan credenciales")
    return texto
