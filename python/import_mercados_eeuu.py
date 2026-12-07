"""Descarga tasas y precios de mercado de EE.UU. y los pasa por el lago de datos:

  bronze: data/bronze/mercados_eeuu/   CSV y JSON exactos de cada fuente (uno por año en Tesoro y NY Fed)
  silver: data/silver/mercados_eeuu/<clave>.json   {"clave", "datos": [{"date", "value"}]}

El JSON que lee la sección Mercados (public/data/gold/mercados_eeuu.json) lo arma construir_gold.py.

Uso: npm run import-mercados-eeuu

Corre solo en la sincronización diaria de GitHub (no necesita credenciales: las fuentes son públicas).

Fuentes (todas diarias, porcentaje anual salvo los índices):
  - Departamento del Tesoro: curva de bonos del Tesoro (1, 2, 3, 5 y 10 años) y curva real de los
    bonos indexados a la inflación, TIPS (5 y 10 años). Un CSV por año.
  - Fed de Nueva York: tasa efectiva de fondos federales (EFFR) y rango meta de la Fed.
  - FRED (Fed de St. Louis): índice amplio del dólar (Reserva Federal) y VIX (Cboe).

Si bronze ya tiene la historia de una fuente, solo se vuelven a bajar los dos últimos años (el Tesoro
corrige días recientes); los años anteriores quedan en bronze. Silver se arma con todos los archivos de
bronze. Si una fuente falla se conserva lo anterior; si fallan todas, el script termina con error.
"""

import csv
import io
import json
import sys
from datetime import date, datetime

import requests

from lago import bronze, silver

FUENTE = "mercados_eeuu"
START = "2015-01-01"
HEADERS = {"User-Agent": "Mozilla/5.0 (compatible; Chileconomics/1.0; +https://chileconomics.cl)"}
TIMEOUT = 120

TREASURY_URL = ("https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/"
                "{year}/all?type={kind}&field_tdr_date_value={year}&page&_format=csv")
NYFED_URL = "https://markets.newyorkfed.org/api/rates/unsecured/effr/search.json?startDate={start}&endDate={end}"
NYFED_START = 2016
NYFED_FIRST_DAY = "2016-03-01"  # la Fed cambió la metodología de la tasa efectiva el 1 de marzo de 2016
FRED_URL = "https://fred.stlouisfed.org/graph/fredgraph.csv?id={id}&cosd={start}"

# Fuente -> (clave en el JSON, columna o código en la fuente).
TREASURY_NOMINAL = {"ust_1": "1 Yr", "ust_2": "2 Yr", "ust_3": "3 Yr", "ust_5": "5 Yr", "ust_10": "10 Yr"}
TREASURY_REAL = {"tips_5": "5 YR", "tips_10": "10 YR"}
# Curvas del Tesoro: nombre corto del recurso en bronze -> (tipo en la URL, columnas).
TREASURY = {
    "nominal": ("daily_treasury_yield_curve", TREASURY_NOMINAL),
    "real": ("daily_treasury_real_yield_curve", TREASURY_REAL),
}
FRED = {"dolar_global": "DTWEXBGS", "vix": "VIXCLS"}

SOURCES = {
    "treasury": {"name": "Departamento del Tesoro de EE.UU.", "url": "https://home.treasury.gov/resource-center/data-chart-center/interest-rates"},
    "nyfed": {"name": "Fed de Nueva York", "url": "https://www.newyorkfed.org/markets/reference-rates/effr"},
    "fred": {"name": "FRED, Fed de St. Louis", "url": "https://fred.stlouisfed.org"},
}


def to_number(text):
    try:
        return float(text)
    except (TypeError, ValueError):
        return None


def parse_treasury_csv(text, columns):
    """CSV del Tesoro (fechas MM/DD/YYYY) -> {clave: {fecha ISO: valor}} para las columnas pedidas."""
    out = {key: {} for key in columns}
    for row in csv.DictReader(io.StringIO(text)):
        day = datetime.strptime(row["Date"], "%m/%d/%Y").date().isoformat()
        for key, column in columns.items():
            value = to_number(row.get(column))
            if value is not None:
                out[key][day] = value
    return out


def parse_effr(payload):
    """Respuesta de la API del NY Fed -> tasa efectiva y límites del rango meta, por fecha."""
    out = {"effr": {}, "fed_low": {}, "fed_high": {}}
    for rate in payload.get("refRates", []):
        day = rate.get("effectiveDate")
        for key, field in (("effr", "percentRate"), ("fed_low", "targetRateFrom"), ("fed_high", "targetRateTo")):
            value = to_number(rate.get(field))
            if day and value is not None:
                out[key][day] = value
    return out


def parse_fred_csv(text):
    """CSV de FRED (observation_date, valor; "." si no hay dato) -> {fecha: valor}."""
    reader = csv.reader(io.StringIO(text))
    next(reader, None)
    return {row[0]: float(row[1]) for row in reader if len(row) == 2 and to_number(row[1]) is not None}


def get(url):
    response = requests.get(url, headers=HEADERS, timeout=TIMEOUT)
    response.raise_for_status()
    return response


def years_to_fetch(years_saved, first_year, today):
    """Años a descargar, según los años que ya hay en bronze (un archivo por año):
    - los que faltan entre first_year y hoy (la primera vez, todos);
    - desde el último año guardado (o el año pasado, si es más antiguo) hasta hoy, porque el último año
      guardado pudo quedar incompleto si la sincronización estuvo caída un tiempo.
    Así un corte largo se corrige solo en la siguiente corrida exitosa."""
    todos = range(first_year, today.year + 1)
    guardados = {anio for anio in years_saved if first_year <= anio <= today.year}
    desde = min(max(guardados, default=first_year), today.year - 1)
    return [anio for anio in todos if anio not in guardados or anio >= desde]


def _years_saved(prefijo, extension):
    """Años que ya tienen archivo en bronze, por ejemplo tesoro_nominal_2024 -> 2024."""
    return {int(r.rsplit("_", 1)[1]) for r in bronze.recursos(FUENTE, extension, "git")
            if r.startswith(prefijo) and r.rsplit("_", 1)[1].isdigit()}


def _guardar(recurso, contenido, extension):
    return bronze.guardar_version(FUENTE, recurso, contenido, extension, "git")


def download_treasury(today):
    nuevos = 0
    for short, (kind, _) in TREASURY.items():
        for year in years_to_fetch(_years_saved(f"tesoro_{short}_", "csv"), int(START[:4]), today):
            nuevos += bool(_guardar(f"tesoro_{short}_{year}", get(TREASURY_URL.format(year=year, kind=kind)).content, "csv"))
    return nuevos


def download_nyfed(today):
    nuevos = 0
    for year in years_to_fetch(_years_saved("nyfed_effr_", "json"), NYFED_START, today):
        url = NYFED_URL.format(start=f"{year}-01-01", end=min(today, date(year, 12, 31)).isoformat())
        nuevos += bool(_guardar(f"nyfed_effr_{year}", get(url).content, "json"))
    return nuevos


def download_fred(today):
    return sum(bool(_guardar(f"fred_{code}", get(FRED_URL.format(id=code, start=START)).content, "csv"))
               for code in FRED.values())


def _contenidos(prefijo, extension):
    """Contenido de los recursos de bronze que empiezan con prefijo, en orden (los años en orden)."""
    for recurso in bronze.recursos(FUENTE, extension, "git"):
        if recurso.startswith(prefijo):
            yield recurso, bronze.ultima_version(FUENTE, recurso, extension, "git").read_bytes()


def read_bronze():
    """{fuente: {clave: {fecha: valor}}} con todo lo que hay en bronze."""
    out = {"treasury": {}, "nyfed": {}, "fred": {}}
    for short, (_, columns) in TREASURY.items():
        for _, content in _contenidos(f"tesoro_{short}_", "csv"):
            for key, values in parse_treasury_csv(content.decode("utf-8-sig"), columns).items():
                out["treasury"].setdefault(key, {}).update(values)
    for _, content in _contenidos("nyfed_effr_", "json"):
        for key, values in parse_effr(json.loads(content)).items():
            out["nyfed"].setdefault(key, {}).update({day: v for day, v in values.items() if day >= NYFED_FIRST_DAY})
    for key, code in FRED.items():
        for _, content in _contenidos(f"fred_{code}", "csv"):
            out["fred"][key] = parse_fred_csv(content.decode("utf-8-sig"))
    return out


def construir_silver(checked, today):
    """Silver de cada serie desde bronze y estado de cada fuente. `checked`: fuentes revisadas hoy."""
    estado = silver.estado(FUENTE).get("fuentes", {})
    for source, series in read_bronze().items():
        series = {key: values for key, values in series.items() if values}
        if not series:
            continue
        for key, values in series.items():
            datos = [{"date": day, "value": round(value, 4)} for day, value in sorted(values.items()) if day >= START]
            silver.escribir(FUENTE, f"{key}.json", {"clave": key, "datos": datos})
        anterior = estado.get(source, {})
        estado[source] = {**SOURCES[source],
                          "checked_at": today.isoformat() if source in checked else anterior.get("checked_at"),
                          "series": sorted(series)}
    silver.guardar_estado(FUENTE, {"fuentes": {key: estado[key] for key in SOURCES if key in estado}})
    return estado


def main(today=None):
    today = today or date.today()
    checked, failures = [], 0
    for source, download in (("treasury", download_treasury), ("nyfed", download_nyfed), ("fred", download_fred)):
        try:
            nuevos = download(today)
            checked.append(source)
            print(f"{source}: {nuevos} archivos con versión nueva en bronze")
        except (requests.RequestException, ValueError, KeyError) as error:
            failures += 1
            print(f"{source}: ERROR {error} (se conserva lo anterior)")
    estado = construir_silver(checked, today)
    for source, info in estado.items():
        print(f"{source}: {', '.join(info['series'])} (revisado {info['checked_at']})")
    if failures == len(SOURCES):
        print("Fallaron todas las fuentes.")
        return 1
    print("Silver actualizado en data/silver/mercados_eeuu/")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
