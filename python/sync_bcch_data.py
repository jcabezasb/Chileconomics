"""Descarga las series de SERIES_CONFIG desde la API del Banco Central y las pasa por el lago:

  bronze: data/bronze/bcch/<clave>.json   respuesta exacta de la API (sin credenciales), solo si cambió
  silver: data/silver/bcch/<clave>.json   {"clave", "datos": [{"date": "YYYY-MM-DD", "value"}]}

Primero pregunta en el catálogo de la API cuándo actualizó el Banco cada serie y baja solo las que cambiaron
(`por_bajar`): son unas 15 consultas en vez de ~450. Si el catálogo falla, las baja todas.

Lo que lee el sitio (public/data/gold/series y paquetes) lo arma después construir_gold.py.

Uso: npm run sync-data                    (requiere BCCH_USER y BCCH_PASSWORD en .env)
     Qué series se bajan: config/series/bcch.yaml. Dirección y reintentos: config/fuentes.yaml.
     python python/sync_bcch_data.py --solo-silver   (rehace silver desde bronze, sin descargar)

Si una serie falla, se conserva su versión anterior. Si fallan demasiadas (problema de la API o de
credenciales) no se escribe nada y el script termina con error, para que el sitio siga mostrando los
últimos datos buenos. Las series de comercio exterior (bcch_shared.COMERCIO_EXTERIOR) se cuentan aparte:
si fallan demasiadas de ellas, se conservan todas en su versión anterior y el resto de la sincronización
sigue igual; tampoco ayudan a que las demás series pasen el tope.
"""

import json
import math
import os
import sys
import time
from datetime import date, datetime
from itertools import pairwise
from zoneinfo import ZoneInfo

import requests
from dotenv import load_dotenv

from bcch_shared import COMERCIO_EXTERIOR, SERIES_CONFIG
from buscar_series import CredencialesRechazadas, ErrorApi, descargar_catalogos, leer_json_api
from buscar_series import motivo as _motivo
from config import ErrorDeConfiguracion, fuente, url_para_credenciales
from lago import bronze, silver

FUENTE = "bcch"
# Dirección de la API, reintentos, tolerancia a fallas y decimales: config/fuentes.yaml (bcch).
_CONFIG = fuente(FUENTE)
API_URL = _CONFIG["api_url"]  # se valida con url_para_credenciales antes de mandar las credenciales
MAX_FAILURE_SHARE = _CONFIG["maximo_proporcion_fallidas"]  # sobre esto se aborta sin escribir
MIN_HISTORY_SHARE = _CONFIG["minima_proporcion_historia"]  # bajo esto, la respuesta vino recortada
RETRIES = _CONFIG["reintentos"]
DECIMALS = _CONFIG["decimales"]  # más que suficiente para cualquier serie; reduce el tamaño de los archivos
TIMEOUT = _CONFIG["timeout_segundos"]
MAX_STRAIGHT_FAILURES = _CONFIG["maximo_fallas_seguidas"]  # con tantas, la API está caída: no se pide más
MAX_DAYS_WITHOUT_DOWNLOAD = _CONFIG["maximo_dias_sin_bajar"]


# Series que se cuentan aparte para el tope de fallas (ver el docstring del módulo).
GRUPO_APARTE = set(COMERCIO_EXTERIOR)


def descargar_serie(sesion, usuario, clave, codigo):
    """Respuesta de la API (bytes exactos) para una serie. Mismos parámetros que usa bcchapi."""
    respuesta = sesion.get(API_URL, timeout=TIMEOUT, params={
        "user": usuario,
        "pass": clave,
        "firstdate": "",
        "lastdate": "",
        "timeseries": codigo,
        "function": "GetSeries",
    })
    leer_json_api(respuesta)
    return respuesta.content


def _fecha_iso(texto):
    """'02-01-2020' (formato de la API) -> '2020-01-02', o None si no es una fecha. Recortar el texto tarda 8
    veces menos que strptime, y son 200 mil fechas por corrida."""
    try:
        fecha = f"{texto[6:]}-{texto[3:5]}-{texto[:2]}"
        date.fromisoformat(fecha)
    except (TypeError, ValueError):
        return None
    return fecha


def fechas_del_catalogo(usuario, clave):
    """{código: día en que el Banco actualizó la serie}, o {} si el catálogo no responde. Con la clave rechazada, error."""
    try:
        return {serie["seriesId"]: _fecha_iso(serie.get("updatedAt"))
                for _, series in descargar_catalogos(usuario, clave) for serie in series}
    except CredencialesRechazadas:
        raise
    except Exception as error:
        print(f"El catálogo no respondió ({_motivo(error)}): se bajan todas las series.")
        return {}


def por_bajar(series, actualizadas, bajadas, hoy):
    """Claves que hay que bajar: las que el Banco actualizó desde nuestra última descarga (o ese mismo día: el
    catálogo no trae la hora), las que no están en el catálogo o nunca se bajaron, y las que llevan demasiados
    días sin bajarse."""
    def cambio(clave, codigo):
        bajada, actualizada = bajadas.get(clave), actualizadas.get(codigo)
        return (not bajada or not actualizada or actualizada >= bajada
                or (hoy - date.fromisoformat(bajada)).days > MAX_DAYS_WITHOUT_DOWNLOAD)
    return [clave for clave, config in series.items() if cambio(clave, config["id"])]


def _numero(texto):
    try:
        valor = float(str(texto).strip())
    except (TypeError, ValueError):
        return None
    return valor if math.isfinite(valor) else None  # "NaN" (sin dato) -> None


def leer_respuesta(contenido):
    """Respuesta de la API -> [{"date": "YYYY-MM-DD", "value": float | None}] en orden de fecha, desde el primer valor
    no nulo. Error si una fecha viene dos veces (no se sabría cuál dato vale)."""
    observaciones = json.loads(bronze.decodificar(contenido)).get("Series", {}).get("Obs") or []
    registros = []
    for obs in observaciones:
        fecha = _fecha_iso(obs.get("indexDateString"))
        if fecha is None:
            continue
        valor = _numero(obs.get("value"))
        registros.append({"date": fecha, "value": None if valor is None else round(valor, DECIMALS)})
    registros.sort(key=lambda registro: registro["date"])
    repetida = next((a["date"] for a, b in pairwise(registros) if a["date"] == b["date"]), None)
    if repetida:
        raise ErrorApi(f"la fecha {repetida} viene repetida")
    primero = next((i for i, registro in enumerate(registros) if registro["value"] is not None), None)
    return [] if primero is None else registros[primero:]


def _con_dato(registros):
    return sum(1 for registro in registros if registro["value"] is not None)


def historia_recortada(clave, registros):
    """True si la respuesta trae muchos menos datos que los que ya hay en silver (respuesta a medias)."""
    anterior = silver.leer(FUENTE, f"{clave}.json")
    previos = _con_dato(anterior["datos"]) if anterior else 0
    return previos > 0 and _con_dato(registros) < previos * MIN_HISTORY_SHARE


def descargar_con_reintentos(sesion, usuario, clave, codigo):
    for intento in range(RETRIES + 1):
        try:
            return descargar_serie(sesion, usuario, clave, codigo)
        except ErrorApi:
            raise  # reintentar no cambia un error de la API
        except Exception as error:
            if intento == RETRIES:
                raise
            print(f"   reintento {intento + 1} ({_motivo(error)})")
            time.sleep(2 * (intento + 1))
    return b""


def conservadas_y_previas(claves, fallidas):
    """(fallidas que ya tenían silver, claves que ya tenían silver), dentro de `claves`."""
    previas = [clave for clave in claves if silver.ruta(FUENTE, f"{clave}.json").exists()]
    return [clave for clave in fallidas if clave in previas], previas


def demasiadas_fallas(conservadas, previas):
    return bool(previas) and len(conservadas) / len(previas) > MAX_FAILURE_SHARE


def _hijas(claves):
    """{padre: [hijas]} de las series de comercio exterior incluidas en `claves`."""
    hijas = {}
    for clave in claves:
        padre = COMERCIO_EXTERIOR.get(clave, {}).get("padre")
        if padre:
            hijas.setdefault(padre, []).append(clave)
    return hijas


def descartar_sumas_inconsistentes(series, hijas, cfg):
    """Deja sin valor los datos de una serie que es la suma de sus partes cuando se alejan demasiado de esa suma.

    `series`: {clave: [{"date", "value"}]} (se modifica). Una serie es "suma de sus partes" si en casi todos
    los meses coincide con la suma de sus hijas (cfg: tolerancia, proporcion_minima, minimo_meses); entonces
    un dato que se aleja más de cfg["maxima_diferencia"] es un error de la fuente, no un dato.
    Devuelve [(clave, fecha, valor, suma de las partes)] de lo descartado."""
    descartados = []
    for padre, claves_hijas in hijas.items():
        if padre not in series or not all(h in series for h in claves_hijas):
            continue
        partes = [{r["date"]: r["value"] for r in series[h] if r["value"] is not None} for h in claves_hijas]
        comparables = []
        for registro in series[padre]:
            if registro["value"] is None or not all(registro["date"] in p for p in partes):
                continue
            suma = sum(p[registro["date"]] for p in partes)
            if suma:
                comparables.append((registro, suma, abs(registro["value"] - suma) / abs(suma)))
        if len(comparables) < cfg["minimo_meses"]:
            continue
        dentro = sum(1 for _, _, diferencia in comparables if diferencia <= cfg["tolerancia"])
        if dentro / len(comparables) < cfg["proporcion_minima"]:
            continue  # no es la suma de sus partes (detalla solo algunos productos)
        for registro, suma, diferencia in comparables:
            if diferencia > cfg["maxima_diferencia"]:
                descartados.append((padre, registro["date"], registro["value"], suma))
                registro["value"] = None
    return descartados


def construir_silver(claves):
    """Silver de cada serie desde su última versión en bronze. Sin bronze, queda el silver anterior.
    Antes de escribir se descartan los datos imposibles de las series que son suma de sus partes."""
    series = {}
    for clave in claves:
        ruta = bronze.ultima_version(FUENTE, clave, "json", "git")
        if ruta is None:
            continue
        datos = leer_respuesta(ruta.read_bytes())
        if datos:
            series[clave] = datos
    for clave, fecha, valor, suma in descartar_sumas_inconsistentes(series, _hijas(series), _CONFIG["sumas"]):
        print(f"Descartado {clave} {fecha}: la fuente entregó {valor}, pero sus partes suman {round(suma, 2)}")
    escritas = 0
    for clave, datos in series.items():
        escritas += silver.escribir(FUENTE, f"{clave}.json", {"clave": clave, "datos": datos})
    return escritas


def _bajar(claves, usuario, clave_api):
    """Baja las series pedidas: ({clave: respuesta de la API}, [claves sin datos]). Si fallan varias seguidas por red
    (la API está caída o colgada), las que quedan cuentan como fallidas sin pedirlas. Con la clave rechazada, error."""
    sesion = requests.Session()
    exitosas, fallidas = {}, []
    seguidas = 0  # fallas de red seguidas
    for i, clave in enumerate(claves):
        if seguidas == MAX_STRAIGHT_FAILURES:
            print(f"La API del Banco Central no responde ({seguidas} series seguidas): no se piden las "
                  f"{len(claves) - i} que faltan.")
            return exitosas, fallidas + claves[i:]
        config = SERIES_CONFIG[clave]
        print(f"{clave}: {config['name']} ({config['id']})")
        try:
            contenido = descargar_con_reintentos(sesion, usuario, clave_api, config["id"])
            seguidas = 0
            registros = leer_respuesta(contenido)
        except CredencialesRechazadas:
            raise
        except Exception as error:
            print(f"   ERROR: {_motivo(error)}")
            seguidas = 0 if isinstance(error, ErrorApi) else seguidas + 1  # un ErrorApi es una respuesta de la API
            registros = []
        if registros and historia_recortada(clave, registros):
            print(f"   ERROR: llegaron solo {len(registros)} datos, muchos menos que los que ya había")
            registros = []
        if registros:
            exitosas[clave] = contenido
            print(f"   OK: {len(registros)} registros, {registros[0]['date']} -> {registros[-1]['date']}")
        else:
            fallidas.append(clave)
            print("   sin datos: se conserva la versión anterior (si existe)")
    return exitosas, fallidas


def sync_data():
    try:
        return _sincronizar()
    except CredencialesRechazadas as error:
        print(f"El Banco Central rechazó las credenciales ({error}): revisar BCCH_USER y BCCH_PASSWORD (.env o secretos "
              "de GitHub). No se escribe nada.")
        return 1


def _sincronizar():
    load_dotenv()
    usuario = os.getenv("BCCH_USER")
    clave_api = os.getenv("BCCH_PASSWORD")
    if not usuario or not clave_api:
        print("Error: faltan BCCH_USER y BCCH_PASSWORD (archivo .env o secretos de GitHub).")
        return 1
    url_para_credenciales(API_URL)
    if not 0 <= MAX_FAILURE_SHARE < 1:
        raise ErrorDeConfiguracion("bcch.maximo_proporcion_fallidas debe estar entre 0 y 1 (sin llegar a 1)")

    anterior = silver.estado(FUENTE)
    hoy = datetime.now(ZoneInfo("America/Santiago")).date()  # el catálogo usa el día de Chile
    bajadas = anterior.get("bajadas", {})
    claves = por_bajar(SERIES_CONFIG, fechas_del_catalogo(usuario, clave_api), bajadas, hoy)
    print(f"Series por bajar: {len(claves)} de {len(SERIES_CONFIG)}\n")

    exitosas, fallidas = _bajar(claves, usuario, clave_api)

    conservadas, _ = conservadas_y_previas(SERIES_CONFIG, fallidas)
    print(f"\nResumen: {len(exitosas)} descargadas, {len(conservadas)} conservadas, "
          f"{len(fallidas) - len(conservadas)} sin datos.")
    principales = [clave for clave in SERIES_CONFIG if clave not in GRUPO_APARTE]
    if demasiadas_fallas(*conservadas_y_previas(principales, fallidas)):
        print("Demasiadas series fallaron: no se escribe nada para no publicar datos incompletos.")
        return 1
    aparte = [clave for clave in SERIES_CONFIG if clave in GRUPO_APARTE]
    revisada = hoy.isoformat()  # el día, sin la hora: revisar dos veces el mismo día no cuenta como un cambio
    if conservadas and not exitosas:  # nada de lo que cambió se pudo bajar: la fuente no quedó revisada
        revisada = anterior.get("actualizado", revisada)
    fecha_aparte = revisada
    if demasiadas_fallas(*conservadas_y_previas(aparte, fallidas)):
        print("Demasiadas series de comercio exterior fallaron: se conservan todas en su versión anterior.")
        exitosas = {clave: contenido for clave, contenido in exitosas.items() if clave not in GRUPO_APARTE}
        # Si no se actualizan, tampoco avanza su fecha (antes de tener fecha propia, era la general).
        fecha_aparte = anterior.get("comercio_exterior_actualizado", anterior.get("actualizado"))

    nuevas = [clave for clave, contenido in exitosas.items()
              if bronze.guardar_version(FUENTE, clave, contenido, "json", "git")]
    print(f"Bronze: {len(nuevas)} series con versión nueva" + (f" ({', '.join(nuevas[:15])}...)" if nuevas else ""))
    construir_silver(SERIES_CONFIG)
    silver.guardar_estado(FUENTE, {
        "actualizado": revisada,
        "comercio_exterior_actualizado": fecha_aparte,
        "fuente": _CONFIG["descripcion"],
        "bajadas": {**bajadas, **dict.fromkeys(exitosas, hoy.isoformat())},
    })
    print("Silver actualizado en data/silver/bcch/")
    return 0


if __name__ == "__main__":
    if "--solo-silver" in sys.argv[1:]:
        print(f"Silver: {construir_silver(SERIES_CONFIG)} series reescritas desde bronze")
        sys.exit(0)
    sys.exit(sync_data())
