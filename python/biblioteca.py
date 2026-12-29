"""Fichas de la biblioteca (biblioteca/*.md): las lee y revisa que estén completas.

Cada ficha resume un documento por tema y dice en qué página está cada idea. El formato está en
biblioteca/README.md y los temas y tipos permitidos, en config/biblioteca.yaml.
"""

import re
from datetime import date
from pathlib import Path
from urllib.parse import urlsplit

import yaml

from config import cargar
from lago import rutas
from lago.archivos import leer_json

CARPETA = Path(__file__).resolve().parents[1] / "biblioteca"
OBLIGATORIOS = {"titulo": str, "nombre_corto": str, "institucion": str, "fecha": date, "enlace": str,
                "tipo": str, "paginas": int, "desfase_pdf": int, "series": list}
OPCIONALES = {"cierre": date, "enlace_pdf": str, "copia_leida": str}
# "Texto de la idea. (p. 4, 31-32)": la idea y sus páginas impresas.
IDEA = re.compile(r"^(?P<texto>.+?)\s*\(p\. (?P<paginas>\d+(?:-\d+)?(?:, \d+(?:-\d+)?)*)\)$")


# El nombre del archivo es el id con que el chat cita el documento: "ipom-2026-12".
NOMBRE = re.compile(r"[a-z][a-z0-9]*(-[a-z0-9]+)*-[0-9]{4}-[0-9]{2}\.md")


class FichaInvalida(ValueError):
    """A una ficha le falta algo o no sigue el formato."""


def _exigir(condicion, nombre, mensaje):
    if not condicion:
        raise FichaInvalida(f"{nombre}: {mensaje}")


def _es_https(enlace):
    try:
        partes = urlsplit(enlace)
    except ValueError:  # por ejemplo, un corchete suelto
        return False
    return partes.scheme == "https" and bool(partes.hostname)


def _paginas(texto, ultima, nombre):
    """"4, 31-32" -> [4, 31, 32], sin páginas que el documento no tiene."""
    paginas = []
    for tramo in texto.split(", "):
        desde, _, hasta = tramo.partition("-")
        desde, hasta = int(desde), int(hasta or desde)
        _exigir(1 <= desde <= hasta <= ultima, nombre, f"la página {tramo} no existe en el documento")
        paginas.extend(range(desde, hasta + 1))
    return paginas


def _revisar_datos(datos, nombre):
    _exigir(isinstance(datos, dict), nombre, "faltan los datos del documento")
    for campo, tipo in OBLIGATORIOS.items():
        _exigir(campo in datos, nombre, f"falta {campo}")
        _exigir(type(datos[campo]) is tipo and datos[campo] not in ("", []), nombre, f"{campo} no es válido")
    for campo, valor in datos.items():
        _exigir(campo in OBLIGATORIOS or campo in OPCIONALES, nombre, f"el campo {campo} no existe")
        _exigir(campo not in OPCIONALES or type(valor) is OPCIONALES[campo], nombre, f"{campo} no es válido")
        if campo in ("enlace", "enlace_pdf", "copia_leida"):
            _exigir(_es_https(valor), nombre, f"{campo} no es un enlace https")
        if campo == "enlace_pdf":  # el sitio y el chat le agregan "#page=N"
            _exigir("#" not in valor, nombre, "enlace_pdf no lleva # (la página se agrega sola)")
    _exigir(datos["tipo"] in cargar("biblioteca")["tipos"], nombre, f"el tipo {datos['tipo']!r} no existe")
    _exigir(datos["paginas"] > datos["desfase_pdf"] >= 0, nombre, "paginas o desfase_pdf no son válidos")


def leer_texto(texto, nombre):
    """La ficha como diccionario: datos del documento y `temas` ({tema: [{"texto", "paginas"}]})."""
    _exigir(NOMBRE.fullmatch(nombre), nombre, "el nombre del archivo debe ser como ipom-2026-12.md")
    partes = re.split(r"^---$", texto, maxsplit=2, flags=re.MULTILINE)
    _exigir(len(partes) == 3 and not partes[0].strip(), nombre, "debe partir con los datos entre dos líneas ---")
    try:
        datos = yaml.safe_load(partes[1])
    except (yaml.YAMLError, ValueError) as error:  # ValueError: una fecha que no existe
        raise FichaInvalida(f"{nombre}: los datos del documento no son válidos: {error}") from error
    _revisar_datos(datos, nombre)

    identificador = {titulo: tema for tema, titulo in cargar("biblioteca")["temas"].items()}
    ultima = datos["paginas"] - datos["desfase_pdf"]
    antes, *secciones = re.split(r"^## ", partes[2], flags=re.MULTILINE)
    _exigir(not antes.strip(), nombre, "hay texto antes del primer tema")
    _exigir(secciones, nombre, "no tiene temas")
    temas = {}
    for seccion in secciones:
        titulo, _, cuerpo = seccion.partition("\n")
        _exigir(titulo in identificador, nombre, f"el tema {titulo!r} no está en config/biblioteca.yaml")
        _exigir(identificador[titulo] not in temas, nombre, f"el tema {titulo!r} está repetido")
        antes, *puntos = re.split(r"^- ", cuerpo, flags=re.MULTILINE)
        _exigir(not antes.strip() and puntos, nombre, f"{titulo}: cada idea va en un punto que parte con '- '")
        ideas = []
        for punto in puntos:
            punto = " ".join(punto.split())
            calce = IDEA.match(punto)
            _exigir(calce, nombre, f"{titulo}: falta la página al final de «{punto[:60]}…»")
            ideas.append({"texto": calce["texto"], "paginas": _paginas(calce["paginas"], ultima, nombre)})
        temas[identificador[titulo]] = ideas
    return {"id": Path(nombre).stem, **datos, "temas": temas}


def _contenido(ruta):
    try:
        return ruta.read_text(encoding="utf-8")
    except UnicodeDecodeError as error:
        raise FichaInvalida(f"{ruta.name}: no está guardada en UTF-8") from error


def leer_fichas(carpeta=CARPETA):
    """Todas las fichas de la carpeta, de la más nueva a la más antigua."""
    fichas = [leer_texto(_contenido(ruta), ruta.name)
              for ruta in sorted(Path(carpeta).glob("*.md")) if ruta.name != "README.md"]
    return sorted(fichas, key=lambda ficha: ficha["fecha"], reverse=True)


def formato_sitio():
    """Contenido de gold biblioteca.json: los temas, los documentos (con las fechas como texto) y el nombre de cada
    serie que explican."""
    documentos = [{campo: valor.isoformat() if isinstance(valor, date) else valor for campo, valor in ficha.items()}
                  for ficha in leer_fichas()]
    config = cargar("biblioteca")
    citadas = {clave for ficha in documentos for clave in ficha["series"]}
    catalogo = leer_json(Path(rutas.SILVER) / "catalogo.json", {"series": []})["series"]
    nombres = {serie["clave"]: serie["nombre"] for serie in catalogo if serie["clave"] in citadas}
    return {"temas": config["temas"], "grafico_por_tema": config["grafico_por_tema"], "series": nombres,
            "documentos": documentos}
