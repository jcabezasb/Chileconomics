"""Registro de revisiones: cada dato publicado que cambia, con su valor anterior y el nuevo.

Es una "máquina del tiempo" de los datos públicos. Cada vez que silver se reescribe, se compara el
archivo nuevo con el anterior, dato por dato, y cada diferencia se anota en
data/revisiones/<fuente>/<archivo>.jsonl (una línea JSON por cambio, solo se agregan líneas):

  {"detectado": "2026-12-07", "periodo": "2026-07-01", "tipo": "revision", "antes": 43305, "despues": 43307}

  tipo "nuevo"      dato que no existía (antes no se anota)
  tipo "revision"   la fuente cambió un dato ya publicado
  tipo "eliminado"  dato que la fuente dejó de publicar (despues no se anota)
  tipo "inicio"     primera línea de cada registro: desde ese día hay cobertura (antes, no se sabe qué
                    contenía el archivo y no se reconstruye)
  tipo "sin_registro"  ese día el archivo cambió sin poder compararse (cambió de forma o falló el
                    registro): no se puede reconstruir hacia atrás de esa fecha

En una serie, el dato se identifica por su fecha ("periodo"). En una tabla, por sus columnas que no son
valores ("fila", por ejemplo {"pais": "Chile", "anio": 2025}); los valores son VALORES.

Como el archivo de silver de hoy y el registro alcanzan para saber qué había antes, `reconstruir`
rehace cualquier versión pasada: parte de hoy y deshace, del más nuevo al más antiguo, los cambios
detectados después de la fecha pedida. Solo sirve desde el día en que empezó el registro de cada archivo
(la primera vez que se escribe un archivo no se anota nada: no hay con qué comparar).
"""

import json
from datetime import date
from pathlib import Path

from lago import rutas

VALORES = ("valor", "minimo", "maximo")


def hoy():
    return date.today().isoformat()


def ruta(fuente, nombre):
    """data/revisiones/<fuente>/<nombre sin .json>.jsonl"""
    return Path(rutas.REVISIONES) / fuente / f"{Path(nombre).stem}.jsonl"


def _indice(contenido):
    """{identificador: valor} de un archivo de silver, o None si no es serie ni tabla con valores, o si
    hay identificadores repetidos (no se sabría qué dato cambió)."""
    if not isinstance(contenido, dict):
        return None
    if "datos" in contenido:
        filas = [(fila["date"], fila["value"]) for fila in contenido["datos"]]
    elif "registros" in contenido and "columnas" in contenido:
        valores = [c for c in contenido["columnas"] if c in VALORES]
        dimensiones = [c for c in contenido["columnas"] if c not in VALORES]
        if not valores:
            return None
        filas = []
        for registro in contenido["registros"]:
            identificador = json.dumps({c: registro[c] for c in dimensiones}, ensure_ascii=False)
            valor = registro[valores[0]] if len(valores) == 1 else {c: registro[c] for c in valores}
            filas.append((identificador, valor))
    else:
        return None
    indice = dict(filas)
    return indice if len(indice) == len(filas) else None


def comparables(anterior, nuevo):
    """True si las dos versiones tienen la misma forma y se pueden comparar dato por dato."""
    if not isinstance(anterior, dict) or not isinstance(nuevo, dict) or ("datos" in anterior) != ("datos" in nuevo) \
            or anterior.get("columnas") != nuevo.get("columnas"):
        return False
    return _indice(anterior) is not None and _indice(nuevo) is not None


def diferencias(anterior, nuevo, detectado=None):
    """Lista de cambios (dicts) entre dos versiones de un archivo de silver. Vacía si no se pueden
    comparar (primera versión, forma distinta o identificadores repetidos)."""
    if not comparables(anterior, nuevo):
        return []
    antes, despues = _indice(anterior), _indice(nuevo)
    detectado = detectado or hoy()
    campo = "periodo" if "datos" in nuevo else "fila"

    def cambio(identificador, tipo, **valores):
        donde = identificador if campo == "periodo" else json.loads(identificador)
        return {"detectado": detectado, campo: donde, "tipo": tipo, **valores}

    cambios = []
    for identificador, valor in despues.items():
        if identificador not in antes:
            cambios.append(cambio(identificador, "nuevo", despues=valor))
        elif antes[identificador] != valor:
            cambios.append(cambio(identificador, "revision", antes=antes[identificador], despues=valor))
    for identificador, valor in antes.items():
        if identificador not in despues:
            cambios.append(cambio(identificador, "eliminado", antes=valor))
    return cambios


def _agregar(fuente, nombre, lineas):
    destino = ruta(fuente, nombre)
    destino.parent.mkdir(parents=True, exist_ok=True)
    # Si una escritura anterior quedó a medias (sin salto de línea), se empieza en una línea nueva.
    cortado = destino.exists() and destino.stat().st_size and not destino.read_bytes().endswith(b"\n")
    with open(destino, "a", encoding="utf-8") as archivo:
        if cortado:
            archivo.write("\n")
        # Todo en una sola escritura: si algo se corta, queda a lo más una línea incompleta (que leer
        # detecta como hueco).
        archivo.write("".join(json.dumps(linea, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n"
                              for linea in lineas))


def iniciar(fuente, nombre):
    """Si el registro no tiene línea "inicio", la agrega con la fecha de hoy (desde ahí hay cobertura).
    Se revisa la línea y no solo el archivo: si un inicio anterior falló a medias, se recupera hoy."""
    if any(c.get("tipo") == "inicio" for c in leer(fuente, nombre)):
        return 0
    _agregar(fuente, nombre, [{"detectado": hoy(), "tipo": "inicio"}])
    return 1


def anotar(fuente, nombre, anterior, nuevo):
    """Agrega al registro las diferencias entre `anterior` y `nuevo`. Devuelve cuántas líneas anotó.
    Si el archivo ya existía pero no se puede comparar (cambió de forma), anota una brecha."""
    iniciar(fuente, nombre)
    if anterior is None:
        return 0  # primera versión: no hay con qué comparar
    if not comparables(anterior, nuevo):
        return anotar_brecha(fuente, nombre, "el archivo cambió de forma")
    cambios = diferencias(anterior, nuevo)
    if cambios:
        _agregar(fuente, nombre, cambios)
    return len(cambios)


def anotar_brecha(fuente, nombre, motivo):
    """Marca que ese día el archivo cambió sin registro: reconstruir no puede cruzar esa fecha."""
    _agregar(fuente, nombre, [{"detectado": hoy(), "tipo": "sin_registro", "motivo": motivo}])
    return 1


def leer(fuente, nombre):
    """Líneas del registro. Una línea que no se puede leer (quedó cortada por una interrupción) se trata
    como un hueco "sin_registro", para que `reconstruir` no cruce ese punto."""
    destino = ruta(fuente, nombre)
    if not destino.exists():
        return []
    lineas = []
    # errors="replace": un corte dentro de un carácter con tilde no impide leer el resto.
    with open(destino, encoding="utf-8", errors="replace") as archivo:
        for linea in archivo:
            if not linea.strip():
                continue
            try:
                lineas.append(json.loads(linea))
            except ValueError:
                lineas.append({"detectado": None, "tipo": "sin_registro", "motivo": "una línea quedó cortada"})
    # No se sabe cuándo ocurrió el corte: se le pone la fecha de la siguiente línea válida (o "9999-12-31"
    # si no hay), así reconstruir no da versiones anteriores a ese punto.
    siguiente = "9999-12-31"
    for c in reversed(lineas):
        if c["detectado"] is None:
            c["detectado"] = siguiente
        else:
            siguiente = c["detectado"]
    return lineas

def reconstruir(actual, cambios, fecha):
    """El archivo de silver tal como estaba al terminar el día `fecha` (YYYY-MM-DD).

    `actual` es el archivo de hoy y `cambios` su registro. Se deshacen, del último al primero, los
    cambios detectados después de `fecha`."""
    es_serie = "datos" in actual
    campo = "periodo" if es_serie else "fila"
    if es_serie:
        datos = {fila["date"]: fila["value"] for fila in actual["datos"]}
    else:
        valores = [c for c in actual["columnas"] if c in VALORES]
        dimensiones = [c for c in actual["columnas"] if c not in VALORES]
        datos = {json.dumps({c: r[c] for c in dimensiones}, ensure_ascii=False):
                 r[valores[0]] if len(valores) == 1 else {c: r[c] for c in valores}
                 for r in actual["registros"]}

    # Se deshacen, del más nuevo al más antiguo, los cambios detectados después de `fecha`. Se ordena por
    # fecha (sin alterar el orden de un mismo día) por si el archivo quedó desordenado.
    inicio = next((c["detectado"] for c in cambios if c["tipo"] == "inicio"), None)
    if inicio is None or fecha < inicio:
        desde = f"desde el {inicio}" if inicio else "todavía"
        raise ValueError(f"No hay registro de este archivo para el {fecha}: la cobertura empieza {desde}.")
    posteriores = [c for c in sorted(cambios, key=lambda c: c["detectado"])
                   if c["detectado"] > fecha and c["tipo"] != "inicio"]
    for c in reversed(posteriores):
        if c["tipo"] == "sin_registro":
            raise ValueError(f"No se puede reconstruir antes del {c['detectado']}: ese día {c['motivo']} "
                             "y el cambio no quedó registrado.")
        identificador = c[campo] if es_serie else json.dumps(c[campo], ensure_ascii=False)
        if c["tipo"] == "nuevo":
            datos.pop(identificador, None)
        else:
            datos[identificador] = c["antes"]

    if es_serie:
        return {**actual, "datos": [{"date": d, "value": v} for d, v in sorted(datos.items())]}
    registros = []
    for identificador, valor in datos.items():
        fila = json.loads(identificador)
        fila.update(valor if isinstance(valor, dict) else {valores[0]: valor})
        registros.append({c: fila[c] for c in actual["columnas"]})
    return {**actual, "registros": registros}
