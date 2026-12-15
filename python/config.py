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

import yaml

CARPETA = Path(__file__).resolve().parents[1] / "config"


class ErrorDeConfiguracion(ValueError):
    """Un archivo de config/ falta, no es YAML válido o le falta un campo."""


@lru_cache(maxsize=None)
def _leer(nombre):
    ruta = CARPETA / f"{nombre}.yaml"
    try:
        with open(ruta, encoding="utf-8") as archivo:
            contenido = yaml.safe_load(archivo)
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
