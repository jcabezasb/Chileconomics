"""Publica el índice del lago de datos: lo que muestra la sección "Lago de datos" del sitio (/datos#lago).

Escribe dos archivos en public/data/gold/:

  lago.json
      el catálogo de tablas de las tres capas (bronze, silver y gold): qué es cada una, de qué fuente viene,
      en qué archivo está, cuánto pesa, qué período cubre y de qué otras tablas sale. También trae los temas que juntan
      tablas ("temas"), el nombre de cada familia de archivos en el mapa ("familias") y qué es cada columna
      ("columnas"), desde config/lago.yaml.
  lago_versiones.json
      los días en que cambió cada tabla. Las versiones pasadas no se copian: ya están en el historial de git.
      Para cada día se anota el último commit de main que tocó los datos ("dias": [[fecha, commit], ...]) y,
      para cada archivo, en cuáles de esos días cambió ("cambios": {archivo: [posición en dias, ...]}). Si una
      tabla se retiró y después volvió, "retiros" dice, en el mismo formato, qué días dejó de estar. Con eso el
      sitio pide a GitHub el archivo tal como estaba al terminar ese día. La sincronización guarda primero los
      datos en un commit y después el índice en otro, así que el día de hoy también lleva el suyo. Solo si se corre
      con datos que aún no están en un commit (en un PC) ese día va con commit null, y se lee main.
      Con los mismos datos el índice sale siempre igual: por eso se puede rehacer en cada corrida.
      Los Excel de bronze no van aquí: cada versión es un archivo propio con su fecha (lago.json, "copias").

Necesita el historial de git (en GitHub Actions, checkout con fetch-depth: 0 y filter: blob:none). Las fechas
son las del día en Chile, igual que en los Excel de bronze (su nombre) y en los registros de la sincronización.

Fuentes, textos y relaciones entre tablas: config/lago.yaml.

Uso: npm run lago:publicar   (historial de origin/main; la sincronización usa --rama HEAD)
"""

import argparse
import hashlib
import os
import re
import subprocess
import sys
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from openpyxl import load_workbook

import import_dipres
import revisar_fuentes
from bcch_shared import REGION_NOMBRES
from config import cargar
from construir_gold import definicion_paquetes
from lago import bronze, gold, rutas
from lago.archivos import escribir_json, leer_json

ZONA = "America/Santiago"  # cada versión es un día en Chile
CAPAS = ("bronze", "silver", "gold")
EXTENSIONES = {".json", ".csv", ".xml", ".xlsx"}
# Dónde está cada capa dentro del repositorio (así se piden a GitHub y así las nombra git).
CARPETAS = {"bronze": "data/bronze", "silver": "data/silver", "gold": "public/data/gold"}
# El propio índice no cuenta como un cambio de los datos.
SIN_INDICE = [f":(exclude){CARPETAS['gold']}/{nombre}" for nombre in ("lago.json", "lago_versiones.json")]


def _calza(ident, patron):
    """Un patrón con * como único comodín, igual que en el sitio (src/features/lago/lagoView.js)."""
    return re.fullmatch(".*".join(re.escape(parte) for parte in patron.split("*")), ident) is not None


def coincide(ident, patrones):
    """True si la tabla calza con algún patrón y con ninguno de los que empiezan con "!"."""
    patrones = patrones or []
    if any(p.startswith("!") and _calza(ident, p[1:]) for p in patrones):
        return False
    return any(_calza(ident, p) for p in patrones if not p.startswith("!"))


# --- Tablas de cada capa ----------------------------------------------------------------------------

def _carpeta(capa):
    return Path({"bronze": rutas.BRONZE, "silver": rutas.SILVER, "gold": rutas.GOLD}[capa])


def listar(capa, excluir=()):
    """[(id, ruta de la última versión, copias)] de una capa. El id es "<capa>/<carpeta>/<nombre>".

    copias es None, salvo en los recursos de bronze que guardan un archivo por versión (los Excel): ahí es
    la lista de sus archivos, del más antiguo al más nuevo, y todos son una sola tabla."""
    raiz = _carpeta(capa)
    tablas, recursos = [], set()
    for ruta in sorted(raiz.rglob("*")):
        if ruta.suffix not in EXTENSIONES or not ruta.is_file():
            continue
        relativa = ruta.relative_to(raiz)
        if capa == "bronze" and len(relativa.parts) == 3:  # <fuente>/<recurso>/<fecha>.xlsx
            fuente, recurso = relativa.parts[:2]
            if (fuente, recurso) in recursos:
                continue
            recursos.add((fuente, recurso))
            copias = bronze.versiones(fuente, recurso, ruta.suffix)
            tablas.append((f"bronze/{fuente}/{recurso}", copias[-1], copias))
        else:
            tablas.append((f"{capa}/{relativa.with_suffix('').as_posix()}", ruta, None))
    return [tabla for tabla in tablas if not coincide(tabla[0], excluir)]


def archivo_en_repo(capa, ruta):
    """'data/silver/bcch/dolar.json': la ruta del archivo dentro del repositorio."""
    return f"{CARPETAS[capa]}/{Path(ruta).relative_to(_carpeta(capa)).as_posix()}"


def _sin_vacios(entrada):
    return {campo: valor for campo, valor in entrada.items() if valor not in (None, [], "")}


def _filas(contenido):
    """Filas de un archivo con forma de serie o de tabla; None si tiene otra forma."""
    if not isinstance(contenido, dict):
        return None
    filas = contenido.get("datos", contenido.get("registros"))
    return len(filas) if isinstance(filas, list) else None


def _anio_dipres(ruta):
    """Año del informe de la DIPRES (está en el título de la hoja Total), o None si no se puede leer."""
    libro = load_workbook(ruta, read_only=True, data_only=True)
    try:
        return import_dipres.read_sheet(libro, "Total")[0]
    except ValueError:
        return None
    finally:
        libro.close()


def _describir_bronze(ident, ruta, silver):
    """Nombre y descripción de un archivo de bronze: los de su serie de silver, si se llaman igual."""
    fuente, recurso = ident.split("/")[1:3]
    serie = silver.get(ident.replace("bronze/", "silver/", 1))
    if serie:
        return {campo: serie.get(campo) for campo in ("nombre", "descripcion", "unidad", "frecuencia", "codigo")}
    if fuente == "dipres":
        anio = _anio_dipres(ruta)
        return {"nombre": f"Informe de ejecución presupuestaria {anio or ''}".strip() + " (Excel)",
                "descripcion": "Excel completo que publica la DIPRES con los ingresos y gastos del Gobierno Central."}
    final = recurso.rsplit("_", 1)[-1]
    diaria = {"frecuencia": "D", "unidad": "%"}
    if recurso.startswith("tesoro_nominal"):
        return {"nombre": f"Bonos del Tesoro de EE.UU., {final}", **diaria,
                "descripcion": "Tasas de cada día del año, en todos los plazos (CSV del Tesoro de EE.UU.)."}
    if recurso.startswith("tesoro_real"):
        return {"nombre": f"Bonos del Tesoro indexados a la inflación (TIPS), {final}", **diaria,
                "descripcion": "Tasas reales de cada día del año, en todos los plazos (CSV del Tesoro de EE.UU.)."}
    if recurso.startswith("nyfed_effr"):
        return {"nombre": f"Tasa efectiva de fondos federales, {final}", **diaria,
                "descripcion": "Tasa de cada día del año y rango meta de la Fed (API de la Fed de Nueva York)."}
    if recurso.startswith("fred_"):
        de_silver = next((t for t in silver.values() if t.get("origen") == [ident]), {})
        return {"nombre": de_silver.get("nombre"), "descripcion": de_silver.get("descripcion"),
                "unidad": de_silver.get("unidad"), "frecuencia": "D", "codigo": final}
    if recurso.startswith("fmi_"):
        return {"nombre": f"World Economic Outlook, edición {recurso.removeprefix('fmi_WEO_')}",
                "descripcion": "Crecimiento del PIB de Chile, tal como lo entrega la API del FMI."}
    return {}


def _describir_serie_de_gold(clave, contenido, silver):
    """Una serie de gold: un indicador trae sus textos y sus series de origen; las demás son la misma de silver."""
    propia = _serie_de_silver(clave, silver) if "series_origen" not in contenido else None
    textos = silver.get(propia, contenido)
    datos = gold.expandir(contenido)
    return {**{c: textos.get(c) for c in ("nombre", "descripcion", "unidad", "frecuencia", "formula")},
            "filas": len(datos), "desde": datos[0]["date"] if datos else None,
            "hasta": datos[-1]["date"] if datos else None,
            "origen": [propia] if propia else [_serie_de_silver(una, silver) for una in contenido["series_origen"]]}


def _describir_paquete(nombre, bloques):
    """Un paquete de gold (config/paquetes.yaml). Los de región llevan el nombre de la región; el resto, en lago.yaml."""
    region = REGION_NOMBRES.get(nombre.removeprefix("region_"))
    textos = {"nombre": f"Series de la región: {region}",
              "descripcion": f"PIB, población y empleo de {region}, en un solo archivo: lo que lee la sección Regiones "
                             "al elegirla en el mapa."} if region else {}
    return {**textos, "origen": [f"gold/series/{patron}" for bloque in bloques for patron in bloque["series"]]}


def construir_catalogo():
    """Lista de tablas de las tres capas, con sus textos, su fuente y las tablas de las que sale cada una."""
    config = cargar("lago")
    fuentes, textos = config["fuentes"], config["tablas"]
    series = {f"silver/{s['archivo'].removesuffix('.json')}": s
              for s in (leer_json(_carpeta("silver") / "catalogo.json") or {}).get("series", [])}
    encontradas = {capa: listar(capa, config["excluir"]) for capa in CAPAS}
    ids_bronze = {ident for ident, _, _ in encontradas["bronze"]}

    def entrada(capa, ident, ruta, **campos):
        return {"id": ident, "capa": capa, "archivo": archivo_en_repo(capa, ruta), "bytes": ruta.stat().st_size,
                **campos, **textos.get(ident, {})}

    tablas = {}
    for ident, ruta, _ in encontradas["silver"]:
        contenido, serie = leer_json(ruta), series.get(ident, {})
        propio = ident.replace("silver/", "bronze/", 1)
        origen = [propio] if propio in ids_bronze else next(
            (origenes for patron, origenes in config["origen_silver"].items() if _calza(ident, patron)), [])
        tablas[ident] = entrada("silver", ident, ruta, filas=_filas(contenido), origen=origen,
                                codigo=serie.get("codigo_fuente"),
                                **{c: serie.get(c) for c in ("nombre", "descripcion", "unidad", "frecuencia", "desde",
                                                            "hasta")})
    silver = dict(tablas)
    for ident, ruta, copias in encontradas["bronze"]:
        tablas[ident] = entrada("bronze", ident, ruta, **_describir_bronze(ident, ruta, silver))
        if copias:
            tablas[ident]["copias"] = [[copia.stem.partition("_")[0], archivo_en_repo("bronze", copia)]
                                       for copia in copias]
    paquetes = definicion_paquetes()
    for ident, ruta, _ in encontradas["gold"]:
        contenido = leer_json(ruta)
        contenido = contenido if isinstance(contenido, dict) else {}
        campos = {c: contenido.get(c) for c in ("nombre", "descripcion", "unidad", "frecuencia", "formula")}
        if ident.startswith("gold/series/"):
            campos = _describir_serie_de_gold(ruta.stem, contenido, silver)
        elif ident.startswith("gold/paquetes/"):
            campos = _describir_paquete(ruta.stem, paquetes.get(ruta.stem, []))
        elif ident.startswith("gold/mundo/"):
            origen = ident.replace("gold/mundo/", "silver/banco_mundial/", 1)
            campos["origen"] = [origen]
            campos["descripcion"] = silver.get(origen, {}).get("descripcion")
        tablas[ident] = entrada("gold", ident, ruta, **campos)

    for tabla in tablas.values():
        tabla.setdefault("nombre", None)
        tabla["nombre"] = tabla["nombre"] or tabla["id"].rsplit("/", 1)[-1]
        tabla["fuentes"] = _fuentes_de(tabla["id"], tablas, fuentes)
    orden = {capa: posicion for posicion, capa in enumerate(CAPAS)}
    return [_sin_vacios(t) for t in sorted(tablas.values(), key=lambda t: (orden[t["capa"]], t["id"]))]


def _serie_de_silver(clave, silver):
    """Id de la tabla de silver de una serie, por su clave ("dolar" -> "silver/bcch/dolar")."""
    for carpeta in ("bcch", "mercados_eeuu", "dipres"):
        if f"silver/{carpeta}/{clave}" in silver:
            return f"silver/{carpeta}/{clave}"
    raise ValueError(f"No hay tabla de silver para la serie {clave}")


def _fuentes_de(ident, tablas, fuentes):
    """Fuentes originales de una tabla: la propia (bronze y silver) o las de todas las tablas de que sale (gold)."""
    propias = [fuente for fuente, datos in fuentes.items() if coincide(ident, datos["tablas"])]
    if propias:
        return propias
    origen = tablas[ident].get("origen")
    if not origen:
        return []
    de_origen = {fuente for otra in tablas if otra != ident and coincide(otra, origen)
                 for fuente in _fuentes_de(otra, tablas, fuentes)}
    return [fuente for fuente in fuentes if fuente in de_origen]


# --- Versiones, desde el historial de git -------------------------------------------------------------

def _git(*argumentos):
    # core.quotepath=off: los nombres con tildes salen tal cual. TZ: el día de cada commit se cuenta en Chile.
    return subprocess.run(["git", "-c", "core.quotepath=off", *argumentos], cwd=rutas.RAIZ, check=True,
                          capture_output=True, text=True, encoding="utf-8", env={**os.environ, "TZ": ZONA}).stdout


def ultimo_commit_por_dia(rama):
    """[(fecha, commit)]: el último commit de cada día que tocó los datos, del más antiguo al más nuevo."""
    if _git("rev-parse", "--is-shallow-repository").strip() == "true":
        raise RuntimeError("Falta el historial de git (git fetch --unshallow): sin él no se conocen las versiones.")
    salida = _git("log", "--first-parent", "--format=%cd %H", "--date=format-local:%Y-%m-%d", rama, "--",
                  *CARPETAS.values(), *SIN_INDICE)
    por_dia = {}
    for linea in salida.splitlines():  # del más nuevo al más antiguo: queda el primero de cada día
        fecha, commit = linea.split(" ")
        por_dia.setdefault(fecha, commit)
    return sorted(por_dia.items())


def archivos_en(commit):
    """{ruta: huella de git} de los datos en un commit."""
    salida = _git("ls-tree", "-r", commit, "--", *CARPETAS.values())
    archivos = {}
    for linea in salida.splitlines():
        datos, ruta = linea.split("\t", 1)
        archivos[ruta] = datos.split(" ")[2]
    return archivos


def huella_git(contenido: bytes):
    """La huella con que git identifica un archivo: si es la misma, el contenido no cambió."""
    return hashlib.sha1(b"blob %d\0" % len(contenido) + contenido, usedforsecurity=False).hexdigest()


def armar_versiones(estados, archivos):
    """{"dias", "cambios", "retiros"} desde [(fecha, commit, {ruta: huella})] ordenados por fecha.

    Un archivo cambió un día si al terminar ese día es distinto de como terminó el día anterior con datos. Se retiró
    si estaba el día anterior y ya no está: entre ese día y su siguiente cambio, la tabla no existía."""
    dias, cambios, retiros, anterior = [], {archivo: [] for archivo in archivos}, {}, {}
    for fecha, commit, estado in estados:
        cambiaron = [a for a in archivos if a in estado and estado[a] != anterior.get(a)]
        retirados = [a for a in archivos if a in anterior and a not in estado]
        for archivo in cambiaron:
            cambios[archivo].append(len(dias))
        for archivo in retirados:
            retiros.setdefault(archivo, []).append(len(dias))
        if cambiaron or retirados:
            dias.append([fecha, commit])
        anterior = estado
    return {"dias": dias, "cambios": cambios, "retiros": retiros}


def construir_versiones(archivos, rama, hoy):
    """Versiones de cada archivo: los días del historial de `rama`, más lo que haya en la carpeta sin commit."""
    estados = [(fecha, commit, archivos_en(commit)) for fecha, commit in ultimo_commit_por_dia(rama)]
    ahora = {archivo: huella_git((Path(rutas.RAIZ) / archivo).read_bytes()) for archivo in archivos}
    ultimo = estados[-1][2] if estados else {}
    if any(ultimo.get(archivo) != huella for archivo, huella in ahora.items()):
        estados = [estado for estado in estados if estado[0] != hoy] + [(hoy, None, ahora)]
    return armar_versiones(estados, archivos)


# --- Publicar -----------------------------------------------------------------------------------------

def main(argumentos=None):
    opciones = argparse.ArgumentParser(description="Publica el índice del lago de datos")
    opciones.add_argument("--rama", help="historial que se lee (por defecto, el de main en GitHub)")
    rama = opciones.parse_args(argumentos).rama
    config = cargar("lago")
    repositorio = config["repositorio"]
    tablas = construir_catalogo()
    revisadas = revisar_fuentes.fechas_revision()
    fuentes = [{"id": ident, "revisada": revisadas.get(f["revision"]),
                **{campo: f[campo] for campo in ("nombre", "detalle", "enlace")}}
               for ident, f in config["fuentes"].items()]
    temas = [{"id": ident, **tema} for ident, tema in config["temas"].items()]
    hoy = datetime.now(ZoneInfo(ZONA)).date().isoformat()
    versiones = construir_versiones([t["archivo"] for t in tablas if "copias" not in t],
                                    rama or f"origin/{repositorio['rama']}", hoy)
    destino = Path(rutas.GOLD)
    escribir_json(destino / "lago.json", {"repositorio": repositorio, "fuentes": fuentes, "temas": temas,
                                       "familias": config["familias"],
                                       "columnas": config["columnas"], "tablas": tablas})
    escribir_json(destino / "lago_versiones.json", versiones)
    cuenta = ", ".join(f"{sum(t['capa'] == capa for t in tablas)} {capa}" for capa in CAPAS)
    print(f"Lago: {len(tablas)} tablas ({cuenta}) y {len(versiones['dias'])} días con versiones")
    return 0


if __name__ == "__main__":
    sys.exit(main())
