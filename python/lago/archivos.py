"""Lectura y escritura de archivos del lago: atómica (archivo temporal + reemplazo) y solo si el
contenido cambió, para que el commit diario traiga únicamente lo que de verdad cambió."""

import json
import os
from pathlib import Path


def escribir_bytes(ruta, contenido: bytes) -> bool:
    """Escribe `contenido` en `ruta`. Devuelve False (y no toca el archivo) si ya era igual."""
    ruta = Path(ruta)
    if ruta.exists() and ruta.read_bytes() == contenido:
        return False
    ruta.parent.mkdir(parents=True, exist_ok=True)
    temporal = ruta.with_name(ruta.name + ".tmp")
    temporal.write_bytes(contenido)
    os.replace(temporal, ruta)
    return True


def a_json(datos, compacto=True) -> bytes:
    if compacto:
        texto = json.dumps(datos, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    else:
        texto = json.dumps(datos, ensure_ascii=False, indent=1, allow_nan=False) + "\n"
    return texto.encode("utf-8")


def escribir_json(ruta, datos, compacto=True) -> bool:
    """JSON sin NaN (allow_nan=False: un NaN es un error, en JSON debe ir null)."""
    return escribir_bytes(ruta, a_json(datos, compacto))


def agregar_lineas(ruta, texto):
    """Agrega `texto` (líneas completas) al final de un registro .jsonl. Si una escritura anterior quedó a medias (sin
    salto de línea), empieza en una línea nueva para no pegarse a la cortada."""
    ruta = Path(ruta)
    ruta.parent.mkdir(parents=True, exist_ok=True)
    cortado = ruta.exists() and ruta.stat().st_size and not ruta.read_bytes().endswith(b"\n")
    with open(ruta, "a", encoding="utf-8") as archivo:
        # Todo en una sola escritura: si algo se corta, queda a lo más una línea incompleta.
        archivo.write("\n" * bool(cortado) + texto)


def leer_json(ruta, defecto=None):
    ruta = Path(ruta)
    if not ruta.exists():
        return defecto
    with open(ruta, encoding="utf-8") as archivo:
        return json.load(archivo)
