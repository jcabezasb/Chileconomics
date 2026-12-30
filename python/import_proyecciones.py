"""Descarga las proyecciones de crecimiento del PIB de Chile del Banco Central (IPoM) y del FMI
(World Economic Outlook) y las pasa por el lago de datos:

  bronze: data/bronze/proyecciones/ipom/<fecha>.xlsx            Excel del IPoM (versión nueva si cambió una celda)
          data/bronze/proyecciones/fmi_<edición>_<versión>.xml   respuesta del FMI por edición del WEO
  silver: data/silver/proyecciones/ipom.json y fmi.json          tablas largas: una fila por edición y año

El JSON de la sección de proyecciones (public/data/gold/proyecciones.json) lo arma construir_gold.py.

Uso: npm run import-proyecciones

Corre solo en la sincronización diaria de GitHub (no necesita credenciales: las fuentes son públicas).
La tercera fuente, la Encuesta de Expectativas Económicas (EEE), viene de la API del Banco Central
y la descarga sync_bcch_data.py (claves eee_pib_<año>).

- IPoM: el Banco Central publica con cada IPoM un Excel ("Proyecciones IPoM 2010-20xx") con todas
  las proyecciones desde 2010. El enlace cambia con cada informe, así que se busca en la página del
  IPoM. La fila "PIB" trae rangos ("1,5 / 2,5", "4,25-5,25") o un número (estimación puntual).
- FMI: la API SDMX del FMI tiene la edición vigente del WEO y algunas anteriores
  (WEO_2025_OCT_VINTAGE...). Cada edición queda en bronze; si una deja de estar en la API, su archivo
  sigue ahí y además silver conserva las ediciones que ya tenía: el historial crece con cada edición.

Si una fuente falla se conserva lo anterior; si fallan las dos, el script termina con error.
"""

import io
import re
import sys
import xml.etree.ElementTree as ET
from datetime import date, datetime
from urllib.parse import quote

import requests
from openpyxl import load_workbook

from config import encabezados, fuente
from lago import bronze, silver

FUENTE = "proyecciones"
NOTE = ("Crecimiento anual del PIB de Chile proyectado (%). IPoM: rango [mín, máx] del Banco Central; "
        "WEO: proyección puntual del FMI.")
# Direcciones de las páginas y APIs: config/fuentes.yaml (proyecciones).
_CONFIG = fuente(FUENTE)
IPOM_PAGE = _CONFIG["ipom"]["pagina"]
BCCH_SITE = _CONFIG["ipom"]["sitio"]
IPOM_MIN_VINTAGES = _CONFIG["ipom"]["minimo_ediciones"]
IMF_API = _CONFIG["fmi"]["api"]
IMF_SERIES = _CONFIG["fmi"]["serie"]  # Chile, PIB a precios constantes, variación anual (%)
WEO_MONTHS = _CONFIG["fmi"]["meses_edicion"]
HEADERS = encabezados(_CONFIG)
TIMEOUT = _CONFIG["timeout_segundos"]
DECIMALS = _CONFIG["decimales"]

MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre",
          "octubre", "noviembre", "diciembre"]
MONTH_CODES = {"JAN": 1, "APR": 4, "JUL": 7, "OCT": 10}
NUMBER = r"-?\d+(?:[.,]\d+)?"


def month_label(prefix, year, month):
    return f"{prefix} {MONTHS[month - 1]} {year}"


def is_year(value):
    return (isinstance(value, (int, float)) and not isinstance(value, bool) and float(value).is_integer()
            and 2000 <= value <= 2100)


def to_number(text):
    return float(text.replace(",", "."))


def parse_range(value):
    """Celda de la fila PIB -> [mínimo, máximo] (iguales si es un número) o None si no se entiende.

    Formatos del Excel: "4,5 - 5,5", "4,25-5,25", "-2,5 / -1,5", "-0,5 /0", "5,2" o un número. También con
    guion largo ("4,5 – 5,5"), que Excel y Word ponen solos al escribir.
    """
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, (int, float)):
        number = round(float(value), DECIMALS)
        return [number, number]
    text = re.sub("[\u2010-\u2015\u2212]", "-", str(value)).strip()  # todos los guiones y el signo menos -> "-"
    match = re.fullmatch(rf"({NUMBER})\s*(?:/|-)\s*({NUMBER})", text)
    if match:
        low, high = sorted([to_number(match.group(1)), to_number(match.group(2))])
        return [round(low, DECIMALS), round(high, DECIMALS)]
    if re.fullmatch(NUMBER, text):
        number = round(to_number(text), DECIMALS)
        return [number, number]
    return None


def find_ipom_link(html):
    """Enlace al Excel "Proyecciones IPoM ..." dentro de la página del IPoM (URL absoluta)."""
    for href in re.findall(r'href="([^"]+)"', html):
        if "proyecciones ipom" in href.lower() and ".xlsx" in href.lower():
            return BCCH_SITE + quote(href, safe="/-._~") if href.startswith("/") else href
    return None


def parse_ipom(rows):
    """Filas de la hoja del Excel -> vintages [{date, label, values: {año: [mín, máx]}}].

    Cada bloque de columnas es un año proyectado (fila de años) y cada columna un IPoM (fila de
    fechas). Se usa la fila cuya primera celda es "PIB".
    """
    years_row = dates_row = pib_row = None
    for index, row in enumerate(rows):
        if pib_row is None and str(row[0] or "").strip().lower() == "pib":
            pib_row = index
        if years_row is None and sum(is_year(cell) for cell in row) >= 2:
            years_row = index
        if dates_row is None and sum(isinstance(cell, (datetime, date)) for cell in row) >= 3:
            dates_row = index
    if None in (years_row, dates_row, pib_row):
        raise ValueError("No se encontraron las filas de años, fechas o PIB en el Excel del IPoM")

    def cell(row, column):
        return rows[row][column] if column < len(rows[row]) else None

    by_date = {}
    target = None
    for column, published in enumerate(rows[dates_row]):
        # El año va en la primera columna de cada bloque; las columnas siguientes son del mismo año.
        if is_year(cell(years_row, column)):
            target = int(cell(years_row, column))
        if not isinstance(published, (datetime, date)):
            continue
        text = cell(pib_row, column)
        if target is None or text is None or not str(text).strip():
            continue  # vacía: ese IPoM no proyectó ese año
        value = parse_range(text)
        key = f"{published.year}-{published.month:02d}-01"
        if value is None:  # saltarla borraría la proyección sin que nadie se entere
            raise ValueError(f"No se entiende la proyección de {target} del IPoM {key[:7]}: {text!r}")
        vintage = by_date.setdefault(key, {
            "date": key,
            "label": month_label("IPoM", published.year, published.month),
            "values": {},
        })
        vintage["values"][str(target)] = value
    return sorted(by_date.values(), key=lambda vintage: vintage["date"])


def read_ipom_excel(content):
    book = load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    sheet = book["Tabla"] if "Tabla" in book.sheetnames else book.worksheets[0]
    vintages = parse_ipom([list(row) for row in sheet.iter_rows(values_only=True)])
    if len(vintages) < IPOM_MIN_VINTAGES:
        raise ValueError(f"El Excel del IPoM trae solo {len(vintages)} informes: ¿cambió el formato?")
    return vintages


def download_ipom(today):
    """Descarga el Excel del IPoM, lo valida y lo guarda en bronze. Devuelve el enlace."""
    page = requests.get(IPOM_PAGE, headers=HEADERS, timeout=TIMEOUT)
    page.raise_for_status()
    link = find_ipom_link(page.text)
    if not link:
        raise ValueError("No se encontró el Excel de proyecciones en la página del IPoM")
    response = requests.get(link, headers=HEADERS, timeout=TIMEOUT)
    response.raise_for_status()
    vintages = read_ipom_excel(response.content)
    previous = {row["edicion"] for row in silver.leer_registros(FUENTE, "ipom.json") or []}
    lost = previous - {vintage["label"] for vintage in vintages}
    if lost:
        raise ValueError(f"El Excel del IPoM ya no trae ediciones que antes traía: {', '.join(sorted(lost))}")
    bronze.guardar_version(FUENTE, "ipom", response.content, "xlsx", "copias", hoy=today)
    print(f"ipom: {len(vintages)} ediciones, la última {vintages[-1]['label']}")
    return link


def weo_flows(structure_xml):
    """Dataflows del WEO en el catálogo del FMI: [(id, versión)], sin repetir."""
    return sorted(set(re.findall(r'id="(WEO[A-Z0-9_]*)"\s+version="([^"]+)"', structure_xml)))


def parse_weo(data_xml):
    """Respuesta SDMX -> ({año: valor}, fecha de publicación 'YYYY-MM-DD' o None)."""
    root = ET.fromstring(data_xml)
    values = {}
    published = None
    for element in root.iter():
        tag = element.tag.split("}")[-1]
        if tag == "DataSet" and element.get("PUBLICATION_DATE"):
            published = element.get("PUBLICATION_DATE")[:10]
        if tag == "Obs" and element.get("TIME_PERIOD") and element.get("OBS_VALUE") not in (None, "", "NaN"):
            values[element.get("TIME_PERIOD")[:4]] = round(float(element.get("OBS_VALUE")), DECIMALS)
    return values, published


def weo_vintage(flow, values, published):
    """Edición del WEO a partir del nombre del dataflow (WEO_2025_OCT_VINTAGE) o de la fecha de
    publicación (dataflow WEO, la edición vigente). Solo se guardan los años desde el de la edición.
    Si el FMI corrige la vigente meses después, sigue siendo la última de abril u octubre."""
    match = re.fullmatch(r"WEO_(\d{4})_([A-Z]{3})_VINTAGE", flow)
    if match and match.group(2) in MONTH_CODES:
        year, month = int(match.group(1)), MONTH_CODES[match.group(2)]
    elif flow == "WEO" and published:
        year, month = int(published[:4]), int(published[5:7])
        if month < WEO_MONTHS[0]:  # antes de la primera del año: la última del año anterior
            year, month = year - 1, WEO_MONTHS[-1]
        month = max(m for m in WEO_MONTHS if m <= month)
    else:
        return None
    projected = {key: value for key, value in values.items() if int(key) >= year}
    if not projected:
        return None
    return {"date": f"{year}-{month:02d}-01", "label": month_label("WEO", year, month), "values": projected}


def weo_resource(flow, version):
    return f"fmi_{flow}_{version}"


def flow_of_resource(resource):
    """fmi_WEO_2025_OCT_VINTAGE_1-0-0 -> WEO_2025_OCT_VINTAGE"""
    return resource[len("fmi_"):].rsplit("_", 1)[0]


def download_weo(today):
    """Descarga cada edición del WEO y guarda en bronze las que traen proyecciones. Error si falta la vigente:
    con solo las antiguas, una edición nueva podría faltar sin aviso."""
    catalog = requests.get(f"{IMF_API}/dataflow/IMF.RES/all/all", headers=HEADERS, timeout=TIMEOUT)
    catalog.raise_for_status()
    flows = weo_flows(catalog.text)
    latest = max((version for flow, version in flows if flow == "WEO"),
                 key=lambda v: [int(part) for part in v.split(".")], default=None)
    wanted = [(flow, version) for flow, version in flows if flow != "WEO"]
    if latest:
        wanted.append(("WEO", latest))

    found = set()
    for flow, version in wanted:
        response = requests.get(f"{IMF_API}/data/IMF.RES,{flow},{version}/{IMF_SERIES}", headers=HEADERS,
                                timeout=TIMEOUT)
        if not response.ok:
            print(f"   FMI {flow} {version}: HTTP {response.status_code}")
            continue
        vintage = weo_vintage(flow, *parse_weo(response.text))
        if vintage:
            bronze.guardar_version(FUENTE, weo_resource(flow, version), response.content, "xml", "git", hoy=today)
            found.add(flow)
            print(f"   FMI {flow} {version}: {vintage['label']}")
    if "WEO" not in found:
        raise ValueError(f"La API del FMI no entregó la edición vigente del WEO (sí {len(found)} anteriores)")


# Silver: dos tablas largas, una fila por edición y año proyectado.
COLUMNAS_IPOM = ["edicion", "fecha_edicion", "anio", "minimo", "maximo"]
COLUMNAS_FMI = ["edicion", "fecha_edicion", "anio", "valor"]
UNIDAD = "% de crecimiento anual del PIB"


def a_registros(vintages, rango):
    """Ediciones [{date, label, values: {año: valor o [mín, máx]}}] -> registros de la tabla larga."""
    registros = []
    for vintage in vintages:
        for anio, valor in vintage["values"].items():
            fila = {"edicion": vintage["label"], "fecha_edicion": vintage["date"], "anio": int(anio)}
            fila.update({"minimo": valor[0], "maximo": valor[1]} if rango else {"valor": valor})
            registros.append(fila)
    return registros


def a_vintages(registros):
    """Registros de la tabla larga -> ediciones con la forma que lee el sitio (al revés de a_registros)."""
    vintages = {}
    for fila in registros or []:
        vintage = vintages.setdefault(fila["fecha_edicion"], {"date": fila["fecha_edicion"], "label": fila["edicion"],
                                                              "values": {}})
        vintage["values"][str(fila["anio"])] = [fila["minimo"], fila["maximo"]] if "minimo" in fila else fila["valor"]
    return list(vintages.values())


def escribir_tabla(nombre, clave, vintages, fuente):
    rango = nombre == "ipom.json"
    silver.escribir_tabla(FUENTE, nombre, clave, COLUMNAS_IPOM if rango else COLUMNAS_FMI, a_registros(vintages, rango),
                          {"unidad": UNIDAD, "fuente": fuente}, compacto=False)


def construir_silver():
    """ipom.json desde el último Excel de bronze; fmi.json = ediciones que ya tenía silver + las de bronze."""
    ipom_path = bronze.ultima_version(FUENTE, "ipom", "xlsx", "copias")
    if ipom_path is not None:
        escribir_tabla("ipom.json", "proyecciones_ipom", read_ipom_excel(ipom_path.read_bytes()),
                       "Banco Central de Chile, Informe de Política Monetaria (rango: mínimo y máximo)")

    vintages = {v["date"]: v for v in a_vintages(silver.leer_registros(FUENTE, "fmi.json"))}
    for resource in bronze.recursos(FUENTE, "xml", "git"):
        content = bronze.ultima_version(FUENTE, resource, "xml", "git").read_bytes()
        vintage = weo_vintage(flow_of_resource(resource), *parse_weo(content))
        if vintage:
            vintages[vintage["date"]] = vintage
    if vintages:
        escribir_tabla("fmi.json", "proyecciones_fmi", sorted(vintages.values(), key=lambda v: v["date"]),
                       "FMI, World Economic Outlook")


def main(today=None):
    today = today or date.today()
    estado = silver.estado(FUENTE)
    estado["nota"] = NOTE
    failures = 0
    for key, download in (("ipom", download_ipom), ("weo", download_weo)):
        try:
            link = download(today)
            # checked_at: día en que se revisó la fuente. Si falla, queda el de la versión anterior.
            source = link if key == "ipom" else f"{IMF_API}/data/IMF.RES,WEO/{IMF_SERIES}"
            estado[key] = {"source": source, "checked_at": today.isoformat()}
        except Exception as error:  # red, formato o API: se conserva lo anterior
            failures += 1
            print(f"{key}: ERROR {error} (se conserva lo anterior)")
    construir_silver()
    silver.guardar_estado(FUENTE, estado)
    if failures == 2:
        print("Fallaron las dos fuentes.")
        return 1
    print("Silver actualizado en data/silver/proyecciones/")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
