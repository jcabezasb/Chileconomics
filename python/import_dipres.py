"""Importa los informes de ejecución presupuestaria de la DIPRES y los pasa por el lago de datos:

  bronze: data/bronze/dipres/<recurso>/<fecha>.xlsx   copia exacta de cada Excel anual; una versión
          nueva solo si cambió alguna celda (la anterior se conserva al lado)
  silver: data/silver/dipres/partidas.json            tabla con el listado de partidas (id, nombre, padre)
          data/silver/dipres/dipres_<id>.json          serie mensual de cada partida (todos los años)

El JSON que lee la sección de finanzas públicas (public/data/gold/finanzas_publicas.json) lo arma
construir_gold.py.

Uso: npm run import-dipres                          (descarga el informe más reciente)
     npm run import-dipres -- --todos               (descarga los Excel de todos los años de la página)
     npm run import-dipres -- ruta/al/archivo.xlsx   (usa archivos ya descargados; se pueden pasar varios)

Corre solo en la sincronización diaria de GitHub: busca en la página de la DIPRES
(https://www.dipres.gob.cl/598/w3-propertyvalue-15492.html) el Excel "Informes de Ejecución
Presupuestaria" más reciente, que es el primero de la lista, y lo importa. Si la DIPRES aún no publica
un trimestre nuevo, el resultado es el mismo de antes.

Cada archivo trae los meses publicados de un año. Silver se arma con la última versión de cada Excel
de bronze: los años se ordenan y cada archivo aporta los meses de su año (la DIPRES revisa cifras
anteriores, así que manda la versión más nueva).

Se leen dos hojas:
  - "Total": estado de operaciones del Gobierno Central Total (cuadro 1.a).
  - "IngTrib": detalle de los ingresos tributarios (cuadro 4.a).
Antes de escribir se verifica que cada partida sea la suma de sus componentes; si no cuadra, el
formato del Excel cambió y el script termina con error sin tocar el JSON.
"""

import io
import os
import re
import sys
import unicodedata
import zipfile
from datetime import date
from urllib.parse import urljoin, urlparse

import requests
from openpyxl import load_workbook

from lago import bronze, silver

FUENTE = "dipres"
SOURCE_URL = "https://www.dipres.gob.cl/598/w3-propertyvalue-15492.html"
MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio",
          "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]
TOLERANCE = 5  # millones de pesos: las sumas del Excel pueden diferir por redondeo
HEADERS = {"User-Agent": "Mozilla/5.0 (compatible; Chileconomics/1.0; +https://chileconomics.cl)"}
TIMEOUT = 120


def row(sheet, label, after=None):
    return {"sheet": sheet, "label": label, "after": after}


def node(node_id, label, source=None, children=None, sum_of_children=False):
    return {"id": node_id, "label": label, "source": source, "children": children or [],
            "sum_of_children": sum_of_children}


# Árbol de la sección. "source" dice de qué fila sale cada partida; las que tienen
# sum_of_children se calculan sumando sus componentes.
TREE = [
    node("ingresos", "Ingresos totales", row("Total", "TOTAL INGRESOS"), [
        node("tributarios", "Ingresos tributarios netos", row("Total", "Ingresos tributarios netos"), [
            node("renta", "Impuesto a la renta", row("IngTrib", "1. Impuestos a la Renta"), [
                node("renta_anual", "Declaración anual (operación renta)", row("IngTrib", "Declaración Anual"), [
                    node("renta_anual_impuesto", "Impuesto declarado", row("IngTrib", "Impuestos", after="Declaración Anual")),
                    node("renta_anual_pagos", "Pagos y créditos ya imputados", row("IngTrib", "Sistemas de Pago", after="Declaración Anual")),
                ]),
                node("renta_mensual", "Declaración y pago mensual", row("IngTrib", "Declaración y Pago Mensual")),
                node("ppm", "Pagos provisionales mensuales (PPM)", row("IngTrib", "Pagos Provisionales Mensuales")),
            ]),
            node("iva", "Impuesto al valor agregado (IVA)", row("IngTrib", "2. Impuesto al Valor Agregado"), [
                node("iva_declarado", "IVA declarado", row("IngTrib", "I.V.A. Declarado")),
                node("iva_constructoras", "Crédito especial empresas constructoras", row("IngTrib", "Crédito Especial Empresas Constructoras")),
                node("iva_devoluciones", "Devoluciones", row("IngTrib", "Devoluciones")),
            ]),
            node("especificos", "Impuestos a productos específicos", row("IngTrib", "3. Impuestos a Productos Específicos"), [
                node("tabacos", "Tabacos, cigarros y cigarrillos", row("IngTrib", "Tabacos, Cigarros y Cigarrillos")),
                node("combustibles", "Combustibles", row("IngTrib", "Combustibles")),
                node("pesca", "Derechos de extracción (Ley de Pesca)", row("IngTrib", "Derechos de Extracción Ley de Pesca")),
            ]),
            node("actos_juridicos", "Impuestos a los actos jurídicos", row("IngTrib", "4. Impuestos a los Actos Jurídicos")),
            node("comercio_exterior", "Impuestos al comercio exterior", row("IngTrib", "5. Impuestos al Comercio Exterior")),
            node("otros_tributarios", "Otros impuestos", row("IngTrib", "6. Otros"), [
                node("otros_tributarios_fluctuacion", "Fluctuación de deudores y diferencias pendientes",
                     row("IngTrib", "Fluctuación Deudores más Diferencias Pendientes")),
                node("otros_tributarios_resto", "Otros", row("IngTrib", "Otros", after="Fluctuación Deudores más Diferencias Pendientes")),
            ]),
        ]),
        node("cobre", "Cobre bruto (Codelco)", row("Total", "Cobre bruto")),
        node("imposiciones", "Imposiciones previsionales", row("Total", "Imposiciones previsionales")),
        node("donaciones", "Donaciones", row("Total", "Donaciones")),
        node("rentas_propiedad", "Rentas de la propiedad", row("Total", "Rentas de la propiedad")),
        node("ingresos_operacion", "Ingresos de operación", row("Total", "Ingresos de operación")),
        node("otros_ingresos", "Otros ingresos", row("Total", "Otros ingresos")),
        node("venta_activos", "Venta de activos físicos", row("Total", "Venta de activos físicos")),
    ]),
    node("gastos", "Gastos totales", row("Total", "TOTAL GASTOS"), [
        node("gasto_corriente", "Gasto corriente", row("Total", "GASTOS"), [
            node("personal", "Personal", row("Total", "Personal")),
            node("bienes_servicios", "Bienes y servicios de consumo y producción", row("Total", "Bienes y servicios de consumo y producción")),
            node("intereses", "Intereses de la deuda", row("Total", "Intereses")),
            node("subsidios", "Subsidios y donaciones", row("Total", "Subsidios y donaciones")),
            node("prestaciones", "Prestaciones previsionales", row("Total", "Prestaciones previsionales")),
            node("otros_gastos", "Otros", row("Total", "Otros", after="Prestaciones previsionales")),
        ]),
        node("gasto_capital", "Gasto de capital", None, [
            node("inversion", "Inversión", row("Total", "Inversión")),
            node("transferencias_capital", "Transferencias de capital", row("Total", "Transferencias de capital")),
        ], sum_of_children=True),
    ]),
]

# Series que no son parte del árbol pero se muestran en la sección.
EXTRA = [
    node("balance", "Balance efectivo", row("Total", "PRESTAMO NETO/ENDEUDAMIENTO NETO")),
    node("resultado_operativo", "Resultado operativo bruto", row("Total", "RESULTADO OPERATIVO BRUTO")),
    node("mineria_privada", "Tributación minería privada", row("Total", "Tributación minería privada")),
    node("resto_contribuyentes", "Tributación resto de contribuyentes", row("Total", "Tributación resto contribuyentes")),
]


def normalize(text):
    """'  Prestaciones previsionales 1/' -> 'prestaciones previsionales' (sin tildes ni notas)."""
    text = unicodedata.normalize("NFKD", str(text)).encode("ascii", "ignore").decode()
    text = re.sub(r"\s+\d+/\s*$", "", text)
    return re.sub(r"\s+", " ", text).strip().lower()


def walk(nodes):
    for item in nodes:
        yield item
        yield from walk(item["children"])


def read_sheet(workbook, name):
    """Filas de una hoja como [(etiqueta normalizada, {mes: valor})], más el año del cuadro."""
    sheet = next((ws for ws in workbook.worksheets if ws.title.strip() == name), None)
    if sheet is None:
        raise ValueError(f"No se encontró la hoja '{name}'")

    year, month_columns, rows = None, None, []
    for cells in sheet.iter_rows(values_only=True):
        texts = [normalize(cell) for cell in cells if isinstance(cell, str)]
        if year is None:
            for text in texts:
                found = re.search(r"(?:gobierno|tributarios|consolidados)\s+(\d{4})", text)
                if found:
                    year = int(found.group(1))
        if month_columns is None:
            # Desde el informe 2026 la fila de meses llega solo hasta el último mes publicado.
            if "enero" in texts and "febrero" in texts:
                month_columns = {
                    MONTHS.index(normalize(cell)) + 1: index
                    for index, cell in enumerate(cells)
                    if isinstance(cell, str) and normalize(cell) in MONTHS
                }
            continue
        # La etiqueta es la primera celda con letras: algunas filas traen antes una marca de nota (" */").
        label = next((cell for cell in cells[:3] if isinstance(cell, str) and re.search(r"[A-Za-z]", cell)), None)
        if label is None:
            continue
        values = {
            month: float(cells[column])
            for month, column in month_columns.items()
            if column < len(cells) and isinstance(cells[column], (int, float))
        }
        rows.append((normalize(label), values))

    if month_columns is None:
        raise ValueError(f"La hoja '{name}' no tiene la fila de meses (Enero, Febrero, ...)")
    return year, rows


def find_row(rows, label, after=None):
    target, start = normalize(label), 0
    if after:
        anchor = normalize(after)
        start = next((i for i, (text, _) in enumerate(rows) if text == anchor), None)
        if start is None:
            raise ValueError(f"No se encontró la fila '{after}'")
    for text, values in rows[start:]:
        if text == target or (target == "cobre bruto" and "codelco" in text):
            return values
    raise ValueError(f"No se encontró la fila '{label}'")


def parse_workbook(path, name=None):
    """{'year', 'months': [1..n publicados], 'series': {id: {mes: valor}}} de un archivo.

    path puede ser una ruta o el archivo ya descargado (BytesIO); name es cómo se nombra en los errores.
    """
    where = name or path
    workbook = load_workbook(path, read_only=True, data_only=True)
    try:
        sheets = {name: read_sheet(workbook, name) for name in ("Total", "IngTrib")}
    except ValueError as error:
        raise ValueError(f"{where}: {error}") from error
    year = sheets["Total"][0]
    if year is None:
        raise ValueError(f"{where}: no se encontró el año en el título de la hoja Total")
    # Algunos años el cuadro tributario no lleva el año en el título.
    if sheets["IngTrib"][0] not in (None, year):
        raise ValueError(f"{where}: las hojas Total e IngTrib son de años distintos")

    # Meses publicados: los que tienen dato de ingresos totales (los demás vienen vacíos o en 0).
    published = sorted(find_row(sheets["Total"][1], "TOTAL INGRESOS"))
    if not published or published != list(range(1, len(published) + 1)):
        raise ValueError(f"{where}: meses publicados inesperados {published}")

    series = {}
    for item in list(walk(TREE)) + EXTRA:
        source = item["source"]
        if source is None:
            continue
        values = find_row(sheets[source["sheet"]][1], source["label"], source["after"])
        series[item["id"]] = {month: values.get(month, 0.0) for month in published}
    for item in walk(TREE):
        if item["sum_of_children"]:
            series[item["id"]] = {
                month: sum(series[child["id"]][month] for child in item["children"]) for month in published
            }
    check_totals(series, published, f"{where} ({year})")
    return {"year": year, "months": published, "series": series}


def check_totals(series, months, where):
    """Cada partida debe ser la suma de sus componentes (salvo diferencias de redondeo)."""
    errors = []
    for item in walk(TREE):
        if not item["children"]:
            continue
        for month in months:
            total = series[item["id"]][month]
            parts = sum(series[child["id"]][month] for child in item["children"])
            if abs(total - parts) > TOLERANCE:
                errors.append(f"{item['id']} mes {month}: {total:,.0f} vs suma {parts:,.0f}")
    if errors:
        raise ValueError(f"{where}: las sumas no cuadran\n  " + "\n  ".join(errors[:10]))


def month_key(year, month):
    return f"{year}-{month:02d}"


FUENTE_NOMBRE = "Dirección de Presupuestos (DIPRES), Estado de Operaciones del Gobierno Central Total"
UNIDAD = "millones de pesos"
PARTIDAS = "partidas.json"
COLUMNAS_PARTIDAS = ["id", "nombre", "padre", "grupo"]


def merge(by_month, parsed_files):
    """Junta los meses anteriores ({partida: {'YYYY-MM': valor}}) con los de los archivos nuevos: cada
    archivo reemplaza todos los meses de su año (los nuevos mandan). Devuelve un diccionario nuevo."""
    by_month = {series_id: dict(values) for series_id, values in (by_month or {}).items()}
    for parsed in sorted(parsed_files, key=lambda item: item["year"]):
        for series_id, values in parsed["series"].items():
            target = by_month.setdefault(series_id, {})
            for key in [k for k in target if k.startswith(f"{parsed['year']}-")]:
                del target[key]
            for month, value in values.items():
                target[month_key(parsed["year"], month)] = round(value)
    return by_month


def tabla_partidas():
    """Listado de partidas: id, nombre, padre (id de la partida que la contiene) y grupo ("arbol" para
    ingresos y gastos, "extra" para los balances, que no son parte del árbol)."""
    registros = []

    def visitar(nodes, padre):
        for item in nodes:
            registros.append({"id": item["id"], "nombre": item["label"], "padre": padre, "grupo": "arbol"})
            visitar(item["children"], item["id"])

    visitar(TREE, None)
    registros += [{"id": item["id"], "nombre": item["label"], "padre": None, "grupo": "extra"} for item in EXTRA]
    return registros


def escribir_silver(by_month):
    """Silver: la tabla de partidas y una serie mensual por partida (dipres_<id>.json)."""
    partidas = tabla_partidas()
    silver.escribir_tabla(FUENTE, PARTIDAS, "dipres_partidas", COLUMNAS_PARTIDAS, partidas,
                          {"fuente": FUENTE_NOMBRE, "unidad": UNIDAD}, compacto=False)
    for partida in partidas:
        meses = by_month.get(partida["id"], {})
        silver.escribir_serie(FUENTE, f"dipres_{partida['id']}",
                              [{"date": f"{key}-01", "value": meses[key]} for key in sorted(meses)], {"unidad": UNIDAD})


def leer_silver():
    """(partidas, {partida: {'YYYY-MM': valor}}) desde silver, o (None, None) si no hay."""
    partidas = silver.leer_registros(FUENTE, PARTIDAS)
    if partidas is None:
        return None, None
    by_month = {}
    for partida in partidas:
        serie = silver.leer(FUENTE, f"dipres_{partida['id']}.json") or {"datos": []}
        by_month[partida["id"]] = {p["date"][:7]: p["value"] for p in serie["datos"] if p["value"] is not None}
    return partidas, by_month


def formato_sitio():
    """El JSON de la sección de finanzas públicas, desde silver: árbol de partidas y, por partida, los
    montos de cada mes desde `start` hasta `last_period` (null si falta el mes). None si no hay silver."""
    partidas, by_month = leer_silver()
    all_keys = sorted({key for values in (by_month or {}).values() for key in values})
    if not all_keys:
        return None
    first_year, first_month = map(int, all_keys[0].split("-"))
    last_year, last_month = map(int, all_keys[-1].split("-"))
    count = (last_year - first_year) * 12 + (last_month - first_month) + 1
    keys = [month_key(first_year + (first_month - 1 + i) // 12, (first_month - 1 + i) % 12 + 1) for i in range(count)]

    nodos = {p["id"]: {"id": p["id"], "label": p["nombre"]} for p in partidas}
    tree = []
    for partida in partidas:
        if partida["grupo"] != "arbol":
            continue
        padre = nodos.get(partida["padre"])
        (padre.setdefault("children", []) if padre else tree).append(nodos[partida["id"]])
    tabla = silver.leer(FUENTE, PARTIDAS)
    return {
        "source": tabla.get("fuente"),
        "source_url": SOURCE_URL,
        "unit": tabla.get("unidad"),
        "start": keys[0],
        "last_period": keys[-1],
        "tree": tree,
        "extra": [{"id": p["id"], "label": p["nombre"]} for p in partidas if p["grupo"] == "extra"],
        "series": {p["id"]: [by_month[p["id"]].get(key) for key in keys] for p in partidas},
    }


def find_excels(html):
    """Enlaces (URL absolutas) a los Excel "Informes de Ejecución Presupuestaria", del más nuevo al más antiguo.

    La página lista los informes por año y cada archivo se llama articles-<número>_doc_xls_informes.xlsx.
    """
    links = re.findall(r'href="([^"]*_doc_xls_informes\.xlsx[^"]*)"', html)
    return list(dict.fromkeys(urljoin(SOURCE_URL, link) for link in links))


def find_latest_excel(html):
    """El primero de la lista es el último trimestre publicado."""
    links = find_excels(html)
    return links[0] if links else None


def resource_name(link_or_path):
    """articles-410030_doc_xls_informes.xlsx?ts=1 -> articles-410030_doc_xls_informes"""
    name = os.path.basename(urlparse(str(link_or_path)).path)
    return os.path.splitext(name)[0]


def download(all_years=False):
    """Descarga el informe más reciente (o todos): [(contenido, URL)]."""
    page = requests.get(SOURCE_URL, headers=HEADERS, timeout=TIMEOUT)
    page.raise_for_status()
    links = find_excels(page.text)
    if not links:
        raise ValueError("No se encontró el Excel de informes en la página de la DIPRES")
    files = []
    for link in links if all_years else links[:1]:
        response = requests.get(link, headers=HEADERS, timeout=TIMEOUT)
        response.raise_for_status()
        files.append((response.content, link))
    return files


def save_bronze(files, today=None):
    """Guarda cada Excel en bronze (solo si cambió) y lo valida.

    Un archivo que no es Excel (por ejemplo, una página de error) no se guarda. Un Excel que no se
    puede leer (cambió el formato) sí se guarda, para poder corregir el lector con el archivo real,
    pero el error se informa y silver no lo usa.
    """
    errors = []
    for content, name in files:
        if bronze.celdas_excel(content) is None:
            raise ValueError(f"{name}: lo descargado no es un Excel")
        entry = bronze.guardar_version(FUENTE, resource_name(name), content, "xlsx", "copias", hoy=today)
        try:
            parsed = parse_workbook(io.BytesIO(content), name=name)
        except ValueError as error:
            errors.append(str(error))
            continue
        print(f"{parsed['year']}: {len(parsed['months'])} meses ({name})"
              + (" -> versión nueva en bronze" if entry else " -> sin cambios"))
    if errors:
        raise ValueError("\n".join(errors))


def construir_silver():
    """Silver desde la última versión de cada Excel en bronze, sobre el silver anterior: los años que
    trae bronze reemplazan a los que había y los demás se conservan. Los Excel que no se pueden leer
    se saltan (queda lo anterior de ese año)."""
    parsed = []
    for resource in bronze.recursos(FUENTE, "xlsx", "copias"):
        path = bronze.ultima_version(FUENTE, resource, "xlsx", "copias")
        try:
            item = parse_workbook(io.BytesIO(path.read_bytes()), name=f"{resource}/{path.name}")
        except (ValueError, zipfile.BadZipFile) as error:
            print(f"Se omite {resource}/{path.name}: {error}")
            continue
        parsed.append({**item, "version": path.stem})
    if not parsed:
        return None
    # Si dos archivos traen el mismo año, manda la versión más nueva (merge aplica en orden).
    parsed.sort(key=lambda item: (item["year"], item["version"]))
    by_month = merge(leer_silver()[1], parsed)
    escribir_silver(by_month)
    return by_month


def main(args):
    today = date.today()
    try:
        if "--todos" in args or not args:
            files = download(all_years="--todos" in args)
        else:
            files = []
            for path in args:
                with open(path, "rb") as handle:
                    files.append((handle.read(), path))
        try:
            save_bronze(files, today)
        finally:
            data = construir_silver()  # con lo que haya en bronze, aunque un archivo haya fallado
    except (requests.RequestException, ValueError, zipfile.BadZipFile) as error:
        # BadZipFile: lo descargado no es un Excel (por ejemplo, una página de error).
        print(f"No se actualizó la DIPRES: {error}")
        return 1

    # checked_at: día en que se revisó la fuente (lo muestra la sección Fuentes).
    silver.guardar_estado(FUENTE, {"checked_at": today.isoformat(), "source_url": SOURCE_URL,
                                   "informe": files[0][1]})
    if data:
        meses = sorted({key for values in data.values() for key in values})
        print(f"Silver actualizado: {meses[0]} -> {meses[-1]}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
