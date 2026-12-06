"""Silver: datos limpios de cada fuente en data/silver/<fuente>/, más _estado.json (cuándo se revisó
la fuente). Silver se reconstruye desde bronze; si una fuente falla, queda el silver anterior."""

from pathlib import Path

from lago import rutas
from lago.archivos import escribir_json, leer_json

ESTADO = "_estado.json"


def ruta(fuente, nombre):
    return Path(rutas.SILVER) / fuente / nombre


def escribir(fuente, nombre, datos, compacto=True):
    return escribir_json(ruta(fuente, nombre), datos, compacto)


def leer(fuente, nombre, defecto=None):
    return leer_json(ruta(fuente, nombre), defecto)


def estado(fuente):
    return leer(fuente, ESTADO, {})


def guardar_estado(fuente, datos):
    return escribir(fuente, ESTADO, datos, compacto=False)
