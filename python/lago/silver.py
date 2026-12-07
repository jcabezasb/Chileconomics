"""Silver: datos limpios de cada fuente en data/silver/<fuente>/, más _estado.json (cuándo se revisó
la fuente). Silver se reconstruye desde bronze; si una fuente falla, queda el silver anterior.

Todo archivo de silver tiene una de dos formas, así cualquier programa (el sitio, el chatbot) los lee
con las mismas dos funciones:

  serie   {"clave", "unidad"?, "datos": [{"date": "YYYY-MM-DD", "value": número o null}]}
          Un archivo por serie de tiempo: <fuente>/<clave>.json. Series del Banco Central, de EE.UU. y
          cada partida de la DIPRES.

  tabla   {"clave", "unidad"?, "fuente"?, "nota"?, "columnas": [...], "registros": [{columna: valor}]}
          Una tabla "larga": una fila por dato, una columna por cada dimensión (país, año, edición...)
          y el número en "valor" (o "minimo"/"maximo" en un rango). Para lo que no es una sola serie:
          IED por país y sector, proyecciones, el listado de partidas de la DIPRES.
"""

from pathlib import Path

from lago import revisiones, rutas
from lago.archivos import escribir_json, leer_json

ESTADO = "_estado.json"


def ruta(fuente, nombre):
    return Path(rutas.SILVER) / fuente / nombre


def escribir(fuente, nombre, datos, compacto=True):
    """Escribe un archivo de silver. Si ya existía y cambió, anota después cada dato que cambió en el
    registro de revisiones (lago/revisiones.py)."""
    anterior = leer(fuente, nombre) if nombre != ESTADO else None
    escrito = escribir_json(ruta(fuente, nombre), datos, compacto)
    if nombre != ESTADO and not escrito:
        try:
            revisiones.iniciar(fuente, nombre)  # empieza la cobertura aunque el archivo no haya cambiado
        except Exception as error:
            print(f"Aviso: no se pudo iniciar el registro de {fuente}/{nombre}: {error}")
    if escrito and nombre != ESTADO:  # se anota solo lo que de verdad quedó publicado en silver
        try:
            revisiones.anotar(fuente, nombre, anterior, datos)
        except Exception as error:  # el registro nunca debe detener la actualización de los datos
            print(f"Aviso: no se pudo anotar revisiones de {fuente}/{nombre}: {error}")
            try:
                revisiones.anotar_brecha(fuente, nombre, f"falló el registro ({error})")
            except Exception as error_brecha:
                print(f"Aviso: tampoco se pudo marcar el hueco en {fuente}/{nombre}: {error_brecha}")
    return escrito


def leer(fuente, nombre, defecto=None):
    return leer_json(ruta(fuente, nombre), defecto)


def estado(fuente):
    return leer(fuente, ESTADO, {})


def guardar_estado(fuente, datos):
    return escribir(fuente, ESTADO, datos, compacto=False)


def _metadatos(meta):
    return {clave: valor for clave, valor in (meta or {}).items() if valor is not None}


def escribir_serie(fuente, clave, datos, meta=None):
    """Escribe <fuente>/<clave>.json con forma de serie. meta: {"unidad": ...} (opcional)."""
    return escribir(fuente, f"{clave}.json", {"clave": clave, **_metadatos(meta), "datos": datos})


def escribir_tabla(fuente, nombre, clave, columnas, registros, meta=None, compacto=True):
    """Escribe <fuente>/<nombre> con forma de tabla. Cada registro debe tener exactamente las columnas.
    meta: {"unidad", "fuente", "nota"} (opcionales)."""
    columnas = list(columnas)
    for registro in registros:
        if list(registro) != columnas:
            raise ValueError(f"Registro de {clave} con columnas {list(registro)}; se esperaban {columnas}")
    return escribir(fuente, nombre, {"clave": clave, **_metadatos(meta), "columnas": columnas,
                                     "registros": registros}, compacto)


def leer_registros(fuente, nombre):
    """Registros de una tabla de silver, o None si no existe."""
    tabla = leer(fuente, nombre)
    return None if tabla is None else tabla["registros"]
