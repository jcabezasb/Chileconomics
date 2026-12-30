"""Bronze: copia exacta de lo que entrega cada fuente, con historial de versiones.

En cada descarga se compara el contenido con la última versión guardada:
  - si es igual, no se guarda nada;
  - si cambió (aunque sea una celda o un número), se guarda la versión nueva y se anota en
    bronze/<fuente>/registro.jsonl qué cambió (fechas, filas o celdas).

Hay dos modos de guardar una versión nueva:
  - "copias": un archivo nuevo con la fecha, junto a los anteriores
    (bronze/dipres/<recurso>/2026-12-06.xlsx; un segundo cambio el mismo día va en 2026-12-06_2.xlsx).
    Para los Excel, que cambian pocas veces al año.
  - "git": se sobrescribe el archivo (bronze/bcch/dolar.json) y la versión anterior queda en el
    historial de git. Para las respuestas de API que cambian a diario: guardar una copia completa
    por día haría crecer el repositorio en gigabytes al año.

La comparación es por contenido, no por bytes: en un Excel se comparan los valores de las celdas
(no la fecha interna del archivo) y en el XML del FMI se ignora el encabezado, que trae la hora
de la consulta.
"""

import csv
import hashlib
import io
import json
import re
from datetime import date
from pathlib import Path

from openpyxl import load_workbook
from openpyxl.utils import get_column_letter

from lago import rutas
from lago.archivos import agregar_lineas, escribir_bytes

MODOS = ("git", "copias")
MAXIMO_DETALLE = 50  # elementos por lista en el registro de cambios
ENCABEZADO_SDMX = re.compile(rb"<message:Header>.*?</message:Header>", re.DOTALL)


def decodificar(contenido: bytes) -> str:
    """Texto de una respuesta: UTF-8 si se puede; si no, Latin-1 (la API del Banco Central responde en
    Latin-1, con tildes y eñes en los nombres de las series)."""
    try:
        return contenido.decode("utf-8")
    except UnicodeDecodeError:
        return contenido.decode("latin-1")


def nombre_recurso(texto):
    """Nombre de archivo seguro: letras, números, guion y guion bajo."""
    return re.sub(r"[^A-Za-z0-9_-]+", "-", str(texto)).strip("-")


# --- Huella del contenido -------------------------------------------------------------------------

def celdas_excel(contenido: bytes):
    """{(hoja, celda): valor} con las celdas no vacías de un Excel, o None si no es un Excel válido."""
    try:
        libro = load_workbook(io.BytesIO(contenido), read_only=True, data_only=True)
    except Exception:  # no es un xlsx (por ejemplo, una página de error)
        return None
    celdas = {}
    try:
        for hoja in libro.worksheets:
            for fila, valores in enumerate(hoja.iter_rows(values_only=True), start=1):
                for columna, valor in enumerate(valores, start=1):
                    if valor is not None and valor != "":
                        celdas[(hoja.title, f"{get_column_letter(columna)}{fila}")] = valor
    finally:
        libro.close()
    return celdas


def huella(contenido: bytes, extension: str) -> str:
    """Identificador del contenido: si dos descargas tienen la misma huella, son la misma versión."""
    extension = extension.lower().lstrip(".")
    datos = contenido
    if extension == "xlsx":
        celdas = celdas_excel(contenido)
        if celdas is not None:
            datos = json.dumps(sorted(celdas.items()), ensure_ascii=False, default=str).encode("utf-8")
    elif extension == "xml":
        datos = ENCABEZADO_SDMX.sub(b"", contenido)
    return "sha256:" + hashlib.sha256(datos).hexdigest()


# --- Qué cambió entre dos versiones ---------------------------------------------------------------

def _truncar(nombre, lista):
    resultado = {nombre: lista[:MAXIMO_DETALLE]}
    if len(lista) > MAXIMO_DETALLE:
        resultado[f"total_{nombre}"] = len(lista)
    return resultado


def _fecha_iso(texto):
    """'02-01-2020' (formato de la API del Banco Central) -> '2020-01-02'."""
    partes = str(texto).split("-")
    return f"{partes[2]}-{partes[1]}-{partes[0]}" if len(partes) == 3 and len(partes[2]) == 4 else str(texto)


def _observaciones_bcch(contenido):
    try:
        obs = json.loads(decodificar(contenido))["Series"]["Obs"]
    except (ValueError, KeyError, TypeError):
        return None
    if not isinstance(obs, list):
        return None
    return {_fecha_iso(o.get("indexDateString")): o.get("value") for o in obs}


def _cambios_por_clave(anterior, nuevo, nombre_nuevas, nombre_revisadas, nombre_eliminadas):
    nuevas = [clave for clave in nuevo if clave not in anterior]
    eliminadas = [clave for clave in anterior if clave not in nuevo]
    revisadas = [
        {"clave": clave, "antes": anterior[clave], "despues": nuevo[clave]}
        for clave in nuevo if clave in anterior and anterior[clave] != nuevo[clave]
    ]
    cambios = {}
    for nombre, lista in ((nombre_nuevas, nuevas), (nombre_revisadas, revisadas), (nombre_eliminadas, eliminadas)):
        if lista:
            cambios.update(_truncar(nombre, lista))
    return cambios


def _filas_csv(contenido):
    """{primera columna: fila completa}: en los CSV de las fuentes la primera columna es la fecha."""
    texto = contenido.decode("utf-8-sig", errors="replace")
    filas = list(csv.reader(io.StringIO(texto)))
    return {fila[0]: ",".join(fila) for fila in filas[1:] if fila}


def describir_cambios(anterior, nuevo: bytes, extension: str) -> dict:
    """Resumen legible de lo que cambió entre dos versiones de un archivo de bronze."""
    if anterior is None:
        return {"primera_version": True}
    extension = extension.lower().lstrip(".")
    if extension == "json":
        viejo, actual = _observaciones_bcch(anterior), _observaciones_bcch(nuevo)
        if viejo is not None and actual is not None:
            cambios = _cambios_por_clave(viejo, actual, "fechas_nuevas", "valores_revisados", "fechas_eliminadas")
            if "valores_revisados" in cambios:
                cambios["valores_revisados"] = [{"fecha": r["clave"], "antes": r["antes"], "despues": r["despues"]}
                                                for r in cambios["valores_revisados"]]
            return cambios or {"sin_cambios_en_datos": True}
    if extension == "csv":
        cambios = _cambios_por_clave(_filas_csv(anterior), _filas_csv(nuevo), "filas_nuevas", "filas_modificadas",
                                     "filas_eliminadas")
        return cambios or {"sin_cambios_en_datos": True}
    if extension == "xlsx":
        viejo, actual = celdas_excel(anterior), celdas_excel(nuevo)
        if viejo is not None and actual is not None:
            celdas = [
                {"hoja": hoja, "celda": celda, "antes": viejo.get((hoja, celda)), "despues": actual.get((hoja, celda))}
                for hoja, celda in sorted(set(viejo) | set(actual))
                if viejo.get((hoja, celda)) != actual.get((hoja, celda))
            ]
            for cambio in celdas:
                for lado in ("antes", "despues"):
                    if cambio[lado] is not None and not isinstance(cambio[lado], (int, float, str, bool)):
                        cambio[lado] = str(cambio[lado])
            return _truncar("celdas", celdas) if celdas else {"sin_cambios_en_datos": True}
    return {"distinto": True, "bytes_antes": len(anterior), "bytes_despues": len(nuevo)}


# --- Guardar versiones ----------------------------------------------------------------------------

def _carpeta(fuente):
    return Path(rutas.BRONZE) / fuente


def _validar_modo(modo):
    if modo not in MODOS:
        raise ValueError(f"Modo de bronze desconocido: {modo!r}")


def ultima_version(fuente, recurso, extension, modo):
    """Ruta de la última versión guardada de un recurso, o None si no hay ninguna."""
    _validar_modo(modo)
    extension = extension.lstrip(".")
    recurso = nombre_recurso(recurso)
    if modo == "git":
        ruta = _carpeta(fuente) / f"{recurso}.{extension}"
        return ruta if ruta.exists() else None
    todas = versiones(fuente, recurso, extension)
    return todas[-1] if todas else None


def _orden(ruta):
    """Orden de una copia: por fecha y, dentro del mismo día, por número ("2026-12-15", "2026-12-15_2", ...)."""
    fecha, _, numero = ruta.stem.partition("_")
    return fecha, int(numero) if numero.isdigit() else 1


def versiones(fuente, recurso, extension):
    """Todas las versiones con fecha de un recurso en modo copias, de la más antigua a la más nueva."""
    return sorted((_carpeta(fuente) / nombre_recurso(recurso)).glob(f"*.{extension.lstrip('.')}"), key=_orden)


def recursos(fuente, extension, modo):
    """Nombres de los recursos guardados de una fuente."""
    _validar_modo(modo)
    carpeta = _carpeta(fuente)
    if not carpeta.exists():
        return []
    extension = extension.lstrip(".")
    if modo == "git":
        return sorted(ruta.name[: -len(extension) - 1] for ruta in carpeta.glob(f"*.{extension}"))
    return sorted(ruta.name for ruta in carpeta.iterdir() if ruta.is_dir() and any(ruta.glob(f"*.{extension}")))


def registrar(fuente, entrada):
    """Agrega una línea al registro de versiones de la fuente."""
    agregar_lineas(_carpeta(fuente) / "registro.jsonl", json.dumps(entrada, ensure_ascii=False, default=str) + "\n")


def leer_registro(fuente):
    """Entradas del registro. Una línea cortada por una interrupción se salta con un aviso."""
    ruta = _carpeta(fuente) / "registro.jsonl"
    if not ruta.exists():
        return []
    entradas = []
    # errors="replace": un corte dentro de un carácter con tilde no impide leer el resto.
    with open(ruta, encoding="utf-8", errors="replace") as archivo:
        for numero, linea in enumerate(archivo, start=1):
            try:
                entradas += [json.loads(linea)] if linea.strip() else []
            except ValueError:
                print(f"Aviso: {fuente}/registro.jsonl, línea {numero}: quedó cortada y se salta")
    return entradas


def guardar_version(fuente, recurso, contenido: bytes, extension, modo, hoy=None):
    """Guarda `contenido` como versión nueva del recurso si cambió respecto de la última.

    Devuelve la entrada del registro, o None si el contenido era igual (no se guarda nada).
    """
    _validar_modo(modo)
    extension = extension.lstrip(".")
    recurso = nombre_recurso(recurso)
    fecha = (hoy or date.today()).isoformat()
    anterior_ruta = ultima_version(fuente, recurso, extension, modo)
    anterior = anterior_ruta.read_bytes() if anterior_ruta else None
    if anterior == contenido:  # lo más común; abrir los dos Excel para comparar celdas toma varios segundos
        return None
    nueva_huella = huella(contenido, extension)
    if anterior is not None and huella(anterior, extension) == nueva_huella:
        return None

    if modo == "git":
        destino = _carpeta(fuente) / f"{recurso}.{extension}"
    else:
        # Si ese día ya hay una copia (la sincronización corre varias veces al día), la nueva va con número
        # para no pisar la anterior: 2026-12-15.xlsx, 2026-12-15_2.xlsx, ...
        destino = _carpeta(fuente) / recurso / f"{fecha}.{extension}"
        numero = 2
        while destino.exists():
            destino = destino.with_name(f"{fecha}_{numero}.{extension}")
            numero += 1
    escribir_bytes(destino, contenido)

    entrada = {
        "fecha": fecha,
        "recurso": recurso,
        "archivo": destino.relative_to(Path(rutas.BRONZE)).as_posix(),
        "huella": nueva_huella,
        "bytes": len(contenido),
        "cambios": describir_cambios(anterior, contenido, extension),
    }
    registrar(fuente, entrada)
    return entrada
