"""Descarga indicadores del Banco Mundial (World Development Indicators) para todos los países y los pasa
por el lago de datos (issue #55):

  bronze: data/bronze/banco_mundial/<recurso>.json   respuesta exacta de la API (paises y un archivo por
          indicador; la versión anterior queda en el historial de git)
  silver: data/silver/banco_mundial/paises.json      tabla: país (código ISO de 3 letras), nombre en español,
          región, nivel de ingreso y si es un agregado (una región, un nivel de ingreso, la OCDE, el mundo)
          data/silver/banco_mundial/<clave>.json     tabla larga por indicador: país, año, valor

Qué indicadores se bajan y sus textos: config/series/banco_mundial.yaml. Direcciones: config/fuentes.yaml.
Lo que lee el sitio (public/data/gold/mundo/) lo arma construir_gold.py.

Uso: npm run import-banco-mundial    (API pública, sin credenciales; corre solo en la sincronización)

Si un indicador falla se conserva lo anterior; si fallan todos, el script termina con error.
"""

import json
import sys
from datetime import date

import requests

from config import cargar, encabezados, fuente
from lago import bronze, silver

FUENTE = "banco_mundial"
_CONFIG = fuente(FUENTE)
HEADERS = encabezados(_CONFIG)
TIMEOUT = _CONFIG["timeout_segundos"]
POR_PAGINA = _CONFIG["por_pagina"]
DECIMALES = _CONFIG["decimales"]
MINIMA_HISTORIA = _CONFIG["minima_proporcion_historia"]  # bajo esto, la respuesta vino recortada
INDICADORES = cargar("series/banco_mundial")["indicadores"]


class RespuestaIncompleta(ValueError):
    """La API respondió con un error, sin datos o con solo una parte de ellos."""


def filas(contenido):
    """Filas de una respuesta de la API ([metadatos, filas]). Error si la API avisa un problema, si la respuesta no
    cabe en una página o si no trae todas las filas que dice tener (o ninguna)."""
    respuesta = json.loads(contenido)
    if not isinstance(respuesta, list) or len(respuesta) < 2:
        mensaje = respuesta[0].get("message") if isinstance(respuesta, list) and respuesta else respuesta
        raise RespuestaIncompleta(f"la API no entregó datos: {mensaje}")
    meta = respuesta[0]
    if int(meta.get("pages", 1)) > 1:
        raise RespuestaIncompleta(f"la respuesta tiene {meta['pages']} páginas: subir banco_mundial.por_pagina")
    datos = respuesta[1] or []
    if not datos or len(datos) < int(meta.get("total", 0)):
        raise RespuestaIncompleta(f"la respuesta trae {len(datos)} filas de {meta.get('total')}")
    return datos


def leer_paises(contenido):
    """Registros de silver paises.json desde la respuesta de /country."""
    registros = []
    for pais in filas(contenido):
        region = (pais.get("region") or {})
        agregado = region.get("id") == "NA"
        registros.append({
            "pais": pais["id"],
            "nombre": pais["name"].strip(),
            "region": None if agregado else region.get("value", "").strip() or None,
            "nivel_ingreso": None if agregado else (pais.get("incomeLevel") or {}).get("value", "").strip() or None,
            "agregado": agregado,
        })
    return sorted(registros, key=lambda r: r["pais"])


def leer_indicador(contenido):
    """Registros de silver (país, año, valor) desde la respuesta de un indicador: solo los años con dato."""
    registros = []
    for fila in filas(contenido):
        valor, pais, anio = fila.get("value"), fila.get("countryiso3code"), fila.get("date")
        if valor is None or not pais or not str(anio).isdigit():
            continue
        registros.append({"pais": pais, "anio": int(anio), "valor": round(float(valor), DECIMALES)})
    return sorted(registros, key=lambda r: (r["pais"], r["anio"]))


def bajar(url):
    respuesta = requests.get(url, headers=HEADERS, timeout=TIMEOUT)
    respuesta.raise_for_status()
    return respuesta.content


def revisar_historia(recurso, contenido):
    """Error si la respuesta trae muchos menos datos que los que ya hay en silver. El 30 de diciembre de 2026 la API
    entregó la inflación con un año por país (241 filas en vez de 17.556), sin avisar ningún error."""
    registros = leer_paises(contenido) if recurso == "paises" else leer_indicador(contenido)
    previos = len(silver.leer_registros(FUENTE, f"{recurso}.json") or [])
    if not registros or len(registros) < previos * MINIMA_HISTORIA:
        raise RespuestaIncompleta(f"llegaron {len(registros)} datos y ya había {previos}")


def _guardar(recurso, contenido):
    return bronze.guardar_version(FUENTE, recurso, contenido, "json", "git")


def _ultima(recurso):
    ruta = bronze.ultima_version(FUENTE, recurso, "json", "git")
    return ruta.read_bytes() if ruta else None


def descargar():
    """Baja países e indicadores a bronze. Devuelve (recursos revisados con éxito, fallidos)."""
    revisados, fallidos = [], []
    pedidos = [("paises", _CONFIG["url_paises"].format(por_pagina=POR_PAGINA))]
    pedidos += [(clave, _CONFIG["url_indicador"].format(codigo=datos["codigo"], por_pagina=POR_PAGINA))
                for clave, datos in INDICADORES.items()]
    for recurso, url in pedidos:
        try:
            contenido = bajar(url)
            revisar_historia(recurso, contenido)  # no se guarda en bronze una respuesta con error o incompleta
            nuevo = _guardar(recurso, contenido)
            revisados.append(recurso)
            print(f"{recurso}: {'versión nueva' if nuevo else 'sin cambios'}")
        except (requests.RequestException, ValueError) as error:
            fallidos.append(recurso)
            print(f"{recurso}: ERROR {error} (se conserva lo anterior)")
    return revisados, fallidos


def construir_silver():
    """Silver desde la última versión de bronze de cada recurso. Devuelve los recursos escritos."""
    escritos = []
    contenido = _ultima("paises")
    if contenido:
        silver.escribir(FUENTE, "paises.json", {
            "clave": "mundo_paises", "fuente": _CONFIG["nombre"],
            "nota": "Agregados: regiones, niveles de ingreso, OCDE y mundo, tal como los define el Banco Mundial.",
            "columnas": ["pais", "nombre", "region", "nivel_ingreso", "agregado"],
            "registros": leer_paises(contenido)}, compacto=False)
        escritos.append("paises")
    for clave, datos in INDICADORES.items():
        contenido = _ultima(clave)
        if not contenido:
            continue
        silver.escribir(FUENTE, f"{clave}.json", {
            "clave": clave, "fuente": _CONFIG["nombre"], "unidad": datos["unidad"], "codigo_fuente": datos["codigo"],
            "columnas": ["pais", "anio", "valor"], "registros": leer_indicador(contenido)})
        escritos.append(clave)
    return escritos


def main(hoy=None):
    hoy = hoy or date.today()
    revisados, fallidos = descargar()
    escritos = construir_silver()
    anterior = silver.estado(FUENTE)
    silver.guardar_estado(FUENTE, {
        "fuente": _CONFIG["nombre"], "pagina": _CONFIG["pagina"],
        "checked_at": hoy.isoformat() if not fallidos else anterior.get("checked_at"),
    })
    print(f"Silver: {len(escritos)} archivos en data/silver/{FUENTE}/")
    if not revisados:
        print("Fallaron todos los pedidos.")
        return 1
    return 1 if fallidos else 0


if __name__ == "__main__":
    sys.exit(main())
