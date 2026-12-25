"""Busca series en el catálogo de la API del Banco Central (BDE) por palabras del título.

Uso: python python/buscar_series.py inversion directa
     python python/buscar_series.py canada --frecuencia ANNUAL
     python python/buscar_series.py inversion extranjera directa por region --datos

Muestra el código, la frecuencia, el período, cuándo la actualizó el Banco y el título de cada serie
cuyo título (en español o en inglés) contiene todas las palabras buscadas, sin importar tildes ni
mayúsculas. Con --datos muestra además los valores de cada serie encontrada.
Requiere BCCH_USER y BCCH_PASSWORD en .env (o como variables de entorno).
"""

import argparse
import os
import sys
import unicodedata
from concurrent.futures import ThreadPoolExecutor

import requests
from dotenv import load_dotenv

from config import fuente, url_para_credenciales

_CONFIG = fuente("bcch")
API_URL = _CONFIG["api_url"]  # se valida con url_para_credenciales antes de mandar las credenciales
TIMEOUT = _CONFIG["timeout_segundos"]
FRECUENCIAS = ["DAILY", "MONTHLY", "QUARTERLY", "ANNUAL"]


def normalizar(texto):
    """Minúsculas y sin tildes, para comparar 'Inversión' con 'inversion'."""
    sin_tildes = unicodedata.normalize("NFKD", texto or "")
    return "".join(c for c in sin_tildes if not unicodedata.combining(c)).lower()


def coincide(serie, palabras):
    titulo = normalizar(f"{serie.get('spanishTitle', '')} {serie.get('englishTitle', '')}")
    return all(normalizar(palabra) in titulo for palabra in palabras)


def descargar_catalogo(usuario, clave, frecuencia):
    params = {"user": usuario, "pass": clave, "frequency": frecuencia, "function": "SearchSeries"}
    respuesta = requests.get(API_URL, params=params, timeout=TIMEOUT)
    respuesta.raise_for_status()
    datos = respuesta.json()
    if datos.get("Codigo") != 0:
        raise RuntimeError(f"La API respondió: {datos.get('Descripcion')}")
    return datos.get("SeriesInfos") or []


def descargar_catalogos(usuario, clave, frecuencias=FRECUENCIAS):
    """[(frecuencia, series)] de cada catálogo. Se piden a la vez porque el Banco tarda unos 20 s en armar cada
    uno; son 4 consultas y la API permite 5 por segundo."""
    with ThreadPoolExecutor(len(frecuencias)) as grupo:
        return list(zip(frecuencias, grupo.map(lambda f: descargar_catalogo(usuario, clave, f), frecuencias), strict=True))


def descargar_valores(usuario, clave, serie_id):
    """Observaciones de una serie como [(fecha, valor)], con la fecha tal como la entrega la API."""
    params = {"user": usuario, "pass": clave, "timeseries": serie_id, "function": "GetSeries"}
    respuesta = requests.get(API_URL, params=params, timeout=TIMEOUT)
    respuesta.raise_for_status()
    observaciones = (respuesta.json().get("Series") or {}).get("Obs") or []
    return [(obs.get("indexDateString"), obs.get("value")) for obs in observaciones]


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("palabras", nargs="+", help="palabras que deben aparecer en el título")
    parser.add_argument("--frecuencia", choices=FRECUENCIAS, help="buscar solo en una frecuencia")
    parser.add_argument("--datos", action="store_true", help="mostrar también los valores de cada serie")
    args = parser.parse_args()

    load_dotenv()
    usuario, clave = os.getenv("BCCH_USER"), os.getenv("BCCH_PASSWORD")
    if not usuario or not clave:
        sys.exit("Faltan BCCH_USER y BCCH_PASSWORD (en .env o como variables de entorno).")
    url_para_credenciales(API_URL)

    total = 0
    for frecuencia, series in descargar_catalogos(usuario, clave, [args.frecuencia] if args.frecuencia else FRECUENCIAS):
        encontradas = [s for s in series if coincide(s, args.palabras)]
        total += len(encontradas)
        for serie in encontradas:
            periodo = f"{serie.get('firstObservation', '?')} a {serie.get('lastObservation', '?')}"
            print(f"{serie['seriesId']}\t{frecuencia}\t{periodo}\t"
                  f"actualizada {serie.get('updatedAt', '?')}\t{serie.get('spanishTitle', '')}")
            if args.datos:
                for fecha, valor in descargar_valores(usuario, clave, serie["seriesId"]):
                    print(f"  {fecha}\t{valor}")
    print(f"-- {total} series con: {' '.join(args.palabras)}")


if __name__ == "__main__":
    main()
