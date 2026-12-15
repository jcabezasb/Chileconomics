"""Descarga el Excel de inversión extranjera directa por país y sector del Banco Central y lo pasa por
el lago de datos:

  bronze: data/bronze/ied_paises/ied_pais_sector_region/<fecha>.xlsx   copia exacta; una versión nueva
          solo si cambió alguna celda (la anterior se conserva al lado)
  silver: data/silver/ied_paises/ied.json   tabla larga: una fila por sentido, medida (flujo o stock),
          desglose (país o sector), fila (continente, país, sector, no asignado, total) y año

El JSON que usa la sección de IED (public/data/gold/ied_paises.json) lo arma construir_gold.py.

Uso: npm run import-ied-paises            (descarga el Excel)
     npm run import-ied-paises -- archivo.xlsx   (usa un archivo ya descargado)

Corre solo en la sincronización diaria de GitHub (no necesita credenciales: el archivo es público).

Se lee la hoja "País (Activo y Pasivo)", que trae cuatro bloques (millones de US$, anual):
  - flujos y stock de inversión directa ACTIVA: de Chile hacia el exterior ("outward").
  - flujos y stock de inversión directa PASIVA: del exterior hacia Chile ("inward").
Cada bloque tiene filas de continente (columna B), sus países (columna C), "No asignados" y
"TOTAL". Antes de escribir se verifica que países, continentes y total cuadren; si no, el formato
cambió y el script termina con error sin tocar el JSON (el sitio sigue con los datos anteriores).

De la hoja "Sector (Activo y Pasivo)" se lee el stock por sector económico en ambos sentidos
(filas: sector, "No asignados" y "TOTAL"); también se verifica que los sectores sumen el total.
El Banco Central no cruza sector con país: son dos desgloses del mismo total.
"""

import io
import re
import sys
import unicodedata
from datetime import date

import requests
from openpyxl import load_workbook

from config import encabezados, fuente
from lago import bronze, silver

FUENTE = "ied_paises"
# Dirección del Excel y tolerancia de las sumas: config/fuentes.yaml (ied_paises).
_CONFIG = fuente(FUENTE)
SOURCE_URL = _CONFIG["url"]
HEADERS = encabezados(_CONFIG)
TIMEOUT = _CONFIG["timeout_segundos"]
RECURSO = "ied_pais_sector_region"
UNIT = "Millones de dólares"
NOTE = "País del inversionista inmediato (puede diferir del país del controlador final)."
TOLERANCE = _CONFIG["tolerancia"]  # millones de US$: las sumas del Excel pueden diferir por redondeo

# Título de cada bloque (normalizado) -> (sentido, medida).
BLOCKS = {
    "flujos de inversion directa activa por pais": ("outward", "flows"),
    "stock de inversion directa activa por pais": ("outward", "stock"),
    "flujos de inversion directa pasiva por pais": ("inward", "flows"),
    "stock de inversion directa pasiva por pais": ("inward", "stock"),
}


# Bloques de la hoja de sectores (solo stock) -> sentido.
SECTOR_BLOCKS = {
    "stock de inversion directa activa por sector economico": "outward",
    "stock de inversion directa pasiva por sector economico": "inward",
}


def plain(text):
    """Minúsculas, sin tildes y con espacios simples."""
    text = unicodedata.normalize("NFKD", str(text or ""))
    text = "".join(c for c in text if not unicodedata.combining(c)).lower()
    return re.sub(r"\s+", " ", text).strip()


def normalize(text):
    """Como plain, pero además sin notas al pie como "(4)" o "(**)"."""
    return plain(re.sub(r"\([^)]*\)", " ", str(text or "")))


def clean_name(text):
    """Nombre para mostrar: sin notas al pie, p. ej. "Estados Unidos (4)" -> "Estados Unidos"."""
    return re.sub(r"\s+", " ", re.sub(r"\([^)]*\)", " ", str(text))).strip()


def as_number(value):
    return float(value) if isinstance(value, (int, float)) and not isinstance(value, bool) else None


def find_sheet(workbook, prefix="pais", label="País"):
    for sheet in workbook.worksheets:
        name = plain(sheet.title)
        if name.startswith(prefix) and "activo" in name and "pasivo" in name:
            return sheet
    raise ValueError(f"No se encontró la hoja '{label} (Activo y Pasivo)'.")


def year_columns(row):
    """{índice de columna: año} si la fila es la de encabezado de años."""
    years = {i: int(v) for i, v in enumerate(row) if as_number(v) is not None and 1990 < v < 2100 and float(v).is_integer()}
    return years if len(years) >= 2 else None


def parse_block(rows, start):
    """Lee un bloque desde su título: devuelve (años, datos, fila siguiente al TOTAL)."""
    index = start + 1
    while index < len(rows) and not year_columns(rows[index]):
        index += 1
    if index >= len(rows):
        raise ValueError("Un bloque no tiene la fila de años.")
    columns = year_columns(rows[index])
    years = [columns[i] for i in sorted(columns)]

    def values(row):
        out = [as_number(row[i]) if i < len(row) else None for i in sorted(columns)]
        return [round(v, 3) if v is not None else None for v in out]

    block = {"continents": [], "unassigned": None, "total": None}
    for fila in range(index + 1, len(rows)):
        row = rows[fila]
        continent = row[1] if len(row) > 1 else None
        country = row[2] if len(row) > 2 else None
        if continent and normalize(continent) == "total":
            block["total"] = values(row)
            return years, block, fila + 1
        if continent and normalize(continent).startswith("no asignado"):
            block["unassigned"] = values(row)
        elif continent and any(v is not None for v in values(row)):
            block["continents"].append({"name": clean_name(continent), "total": values(row), "countries": []})
        elif country and block["continents"]:
            block["continents"][-1]["countries"].append({"name": clean_name(country), "values": values(row)})
    raise ValueError("Un bloque no termina en una fila TOTAL.")


def check_block(block, where):
    """Cada continente es la suma de sus países, y el total la suma de continentes y no asignados."""
    def close(a, b):
        return a is None or b is None or abs(a - b) <= TOLERANCE

    for continent in block["continents"]:
        if not continent["countries"]:
            continue
        for i, value in enumerate(continent["total"]):
            parts = [c["values"][i] or 0 for c in continent["countries"]]
            if not close(value, sum(parts)):
                raise ValueError(f"{where}: {continent['name']} no es la suma de sus países (año {i}).")
    for i, value in enumerate(block["total"]):
        parts = [c["total"][i] or 0 for c in block["continents"]] + [(block["unassigned"] or [0] * len(block["total"]))[i] or 0]
        if not close(value, sum(parts)):
            raise ValueError(f"{where}: el TOTAL no es la suma de continentes y no asignados (año {i}).")


def parse_sector_block(rows, start):
    """Bloque de sectores desde su título: (años, {"items": [{name, values}], "unassigned", "total"})."""
    index = start + 1
    while index < len(rows) and not year_columns(rows[index]):
        index += 1
    if index >= len(rows):
        raise ValueError("Un bloque de sectores no tiene la fila de años.")
    columns = sorted(year_columns(rows[index]))
    years = [int(rows[index][i]) for i in columns]
    block = {"items": [], "unassigned": None, "total": None}
    for row in rows[index + 1:]:
        name = row[1] if len(row) > 1 else None
        if not name:
            continue
        values = [round(as_number(row[i]), 3) if i < len(row) and as_number(row[i]) is not None else None for i in columns]
        if normalize(name) == "total":
            block["total"] = values
            return years, block
        if normalize(name).startswith("no asignado"):
            block["unassigned"] = values
        else:
            block["items"].append({"name": clean_name(name), "values": values})
    raise ValueError("Un bloque de sectores no termina en una fila TOTAL.")


def check_sectors(block, where):
    """Los sectores y los no asignados suman el total, año por año."""
    for i, value in enumerate(block["total"]):
        unassigned = (block["unassigned"] or [0] * len(block["total"]))[i] or 0
        parts = sum(item["values"][i] or 0 for item in block["items"]) + unassigned
        if value is not None and abs(value - parts) > TOLERANCE:
            raise ValueError(f"{where}: el TOTAL no es la suma de los sectores (año {i}).")


def parse_sectors(workbook, years):
    """Stock por sector en ambos sentidos, con los mismos años que la hoja de países."""
    rows = [list(row) for row in find_sheet(workbook, "sector", "Sector").iter_rows(values_only=True)]
    sectors = {}
    for index, row in enumerate(rows):
        direction = SECTOR_BLOCKS.get(normalize(row[1] if len(row) > 1 else ""))
        if direction:
            block_years, block = parse_sector_block(rows, index)
            if block_years != years:
                raise ValueError("La hoja de sectores no tiene los mismos años que la de países.")
            check_sectors(block, f"sectores {direction}")
            sectors[direction] = block
    missing = [d for d in SECTOR_BLOCKS.values() if d not in sectors]
    if missing:
        raise ValueError(f"Faltan bloques de sectores en el Excel: {', '.join(missing)}")
    return sectors


def parse_workbook(source):
    workbook = load_workbook(source, read_only=True, data_only=True)
    rows = [list(row) for row in find_sheet(workbook).iter_rows(values_only=True)]
    data = {"inward": {}, "outward": {}}
    years = None
    for index, row in enumerate(rows):
        title = normalize(row[1] if len(row) > 1 else "")
        if title in BLOCKS:
            direction, measure = BLOCKS[title]
            block_years, block, _ = parse_block(rows, index)
            if years and block_years != years:
                raise ValueError("Los bloques no tienen los mismos años.")
            years = block_years
            check_block(block, f"{direction}/{measure}")
            data[direction][measure] = block
    missing = [f"{d}/{m}" for d, m in BLOCKS.values() if m not in data[d]]
    if missing:
        raise ValueError(f"Faltan bloques en el Excel: {', '.join(missing)}")
    for direction, block in parse_sectors(workbook, years).items():
        data[direction]["sectors"] = block
    return years, data


def download():
    response = requests.get(SOURCE_URL, timeout=TIMEOUT, headers=HEADERS)
    response.raise_for_status()
    return response.content


# Silver es una tabla larga: una fila por (sentido, medida, desglose, fila del Excel, año).
DIRECCIONES = {"inward": "hacia_chile", "outward": "desde_chile"}
# Bloque del JSON del sitio -> (medida, desglose).
BLOQUES_SITIO = {"flows": ("flujo", "pais"), "stock": ("stock", "pais"), "sectors": ("stock", "sector")}
COLUMNAS = ["direccion", "medida", "desglose", "nivel", "grupo", "nombre", "anio", "valor"]
NO_ASIGNADO, TOTAL = "No asignado", "Total"


def a_registros(years, data):
    """Bloques del Excel -> registros de la tabla larga.

    nivel: "continente", "pais" (grupo = su continente), "sector", "no_asignado" o "total".
    """
    registros = []
    for sentido, direccion in DIRECCIONES.items():
        for bloque, (medida, desglose) in BLOQUES_SITIO.items():
            datos = data[sentido][bloque]
            filas = []  # (nivel, grupo, nombre, valores por año)
            if desglose == "pais":
                for continente in datos["continents"]:
                    filas.append(("continente", None, continente["name"], continente["total"]))
                    filas += [("pais", continente["name"], pais["name"], pais["values"]) for pais in continente["countries"]]
            else:
                filas += [("sector", None, sector["name"], sector["values"]) for sector in datos["items"]]
            filas += [("no_asignado", None, NO_ASIGNADO, datos["unassigned"]), ("total", None, TOTAL, datos["total"])]
            for nivel, grupo, nombre, valores in filas:
                registros += [{"direccion": direccion, "medida": medida, "desglose": desglose, "nivel": nivel,
                               "grupo": grupo, "nombre": nombre, "anio": anio, "valor": valor}
                              for anio, valor in zip(years, valores, strict=True)]
    return registros


def formato_sitio(registros):
    """Tabla larga de silver -> (años, {"inward": {...}, "outward": {...}}) con la forma que lee el sitio."""
    years = sorted({r["anio"] for r in registros})
    posicion = {anio: i for i, anio in enumerate(years)}
    filas = {}  # (direccion, medida, desglose, nivel, grupo, nombre) -> valores por año, en el orden de silver
    for r in registros:
        clave = (r["direccion"], r["medida"], r["desglose"], r["nivel"], r["grupo"], r["nombre"])
        filas.setdefault(clave, [None] * len(years))[posicion[r["anio"]]] = r["valor"]

    def bloque_del_sitio(direccion, medida, desglose):
        del_bloque = [(nivel, grupo, nombre, valores)
                      for (d, m, g, nivel, grupo, nombre), valores in filas.items() if (d, m, g) == (direccion, medida, desglose)]
        de_nivel = [fila for fila in del_bloque if fila[0] in ("no_asignado", "total")]
        resto = {nivel: valores for nivel, _, _, valores in de_nivel}
        if desglose == "sector":
            items = [{"name": nombre, "values": valores} for nivel, _, nombre, valores in del_bloque if nivel == "sector"]
            return {"items": items, "unassigned": resto.get("no_asignado"), "total": resto.get("total")}
        continentes = []
        for nivel, _, nombre, valores in del_bloque:
            if nivel == "continente":
                continentes.append({"name": nombre, "total": valores, "countries": []})
            elif nivel == "pais":
                continentes[-1]["countries"].append({"name": nombre, "values": valores})
        return {"continents": continentes, "unassigned": resto.get("no_asignado"), "total": resto.get("total")}

    data = {sentido: {bloque: bloque_del_sitio(direccion, medida, desglose)
                      for bloque, (medida, desglose) in BLOQUES_SITIO.items()}
            for sentido, direccion in DIRECCIONES.items()}
    return years, data


def construir_silver():
    """Silver desde la última versión del Excel en bronze. Sin bronze, queda el silver anterior."""
    path = bronze.ultima_version(FUENTE, RECURSO, "xlsx", "copias")
    if path is None:
        return None
    years, data = parse_workbook(io.BytesIO(path.read_bytes()))
    registros = a_registros(years, data)
    silver.escribir_tabla(FUENTE, "ied.json", "ied_paises", COLUMNAS, registros,
                          {"unidad": UNIT, "fuente": "Banco Central de Chile", "nota": NOTE})
    return registros


def main(args, today=None):
    if args:
        with open(args[0], "rb") as file:
            content = file.read()
    else:
        content = download()
    parse_workbook(io.BytesIO(content))  # si el formato cambió, falla antes de guardar nada
    entry = bronze.guardar_version(FUENTE, RECURSO, content, "xlsx", "copias", hoy=today)
    print("Bronze: versión nueva" if entry else "Bronze: sin cambios")
    years, data = formato_sitio(construir_silver())
    silver.guardar_estado(FUENTE, {"checked_at": (today or date.today()).isoformat(), "source": SOURCE_URL})
    stock = data["inward"]["stock"]["total"]
    print(f"IED por país: {years[0]}-{years[-1]}, stock en Chile {years[-1]}: {stock[-1]:,.0f} millones de US$")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except (requests.RequestException, ValueError) as error:
        print(f"No se actualizó la IED por país: {error}", file=sys.stderr)
        sys.exit(1)
