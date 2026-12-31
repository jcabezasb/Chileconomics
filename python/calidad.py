"""Revisa la calidad de los datos después de cada sincronización y avisa lo que falta o se ve raro.

Usa el catálogo (data/silver/catalogo.json), los archivos de silver, el registro de revisiones del día
(data/revisiones/) y gold (public/data/gold/). Los umbrales están en config/calidad.yaml.

Revisa:
  - forma de gold: archivos o series que faltan, vacíos o con NaN.                         -> error
    (gold/modelos/ lo arma otro proceso y se revisa aparte, con --solo-modelos)
  - silver: fechas desordenadas o repetidas.                                                 -> error
  - silver: fechas futuras o meses, trimestres o años que faltan en medio de una serie.      -> alerta
  - indicadores que no se actualizaron porque falta una de sus series.                       -> alerta
  - frescura: series cuyo último dato es más antiguo de lo normal para su frecuencia.        -> alerta
  - recortes: datos que la fuente dejó de entregar hoy.                                      -> alerta
  - fuentes que no se pudieron consultar en días (python/revisar_fuentes.py).                -> alerta
  - revisiones masivas: la fuente cambió hoy gran parte de la historia de una serie.         -> revisar
  - saltos: un dato nuevo o revisado es muy anormal para la historia de su serie (saltos.py). -> revisar

Escribe public/data/gold/calidad.json (solo cambia si cambian los avisos, no cada día) y un resumen en
Markdown. Termina con error (código 1) solo si hay errores de forma en gold: así la sincronización no
publica datos rotos.

Uso: python python/calidad.py                       (muestra el resumen)
     python python/calidad.py --issue avisos.md     (además escribe el texto del issue de avisos, si hay)
En GitHub Actions el resumen se agrega a la página de la corrida (GITHUB_STEP_SUMMARY).
"""

import argparse
import json
import math
import os
import re
import sys
from datetime import date, timedelta
from fnmatch import fnmatch
from itertools import pairwise
from pathlib import Path

import revisar_fuentes
import saltos
from config import cargar
from lago import revisiones, rutas, silver
from lago.archivos import escribir_json, leer_json

NIVELES = ("error", "alerta", "revisar")
FECHA = re.compile(r"^\d{4}-\d{2}-\d{2}$")
# Lo que construir_gold.py siempre debe dejar en gold: {archivo: campos que no pueden venir vacíos}.
ARCHIVOS_GOLD = {
    "finanzas_publicas.json": ("tree", "series", "periods", "stats"), "ied_paises.json": ("years", "inward", "outward"),
    "proyecciones.json": ("ipom", "weo"), "pib_per_capita.json": ("nacional", "regiones"),
    "comercio_exterior.json": ("series", "tree"), "comercio_resumen.json": ("series", "tree"),
    "desigualdad.json": ("anios", "indicadores"), "semaforo.json": ("items",), "catalogo.json": ("series", "indicadores"),
    "fuentes.json": ("fuentes", "ultimo_dato"), "biblioteca.json": ("documentos",), "expedientes.json": ("indicadores",),
    "mundo/paises.json": ("paises",)}
PASO = re.compile(r"^(1d|\d+m)$")


def _aviso(nivel, tipo, detalle, clave=None, nombre=None, fecha=None):
    """fecha: a qué dato (o día) se refiere, si en la misma serie puede haber varios avisos del mismo tipo."""
    return {"nivel": nivel, "tipo": tipo, "clave": clave, "nombre": nombre, "fecha": fecha, "detalle": detalle}


def coincide(clave, patrones):
    return any(fnmatch(clave, patron) for patron in patrones or [])


# --- Forma de gold ---------------------------------------------------------------------------------

def _rechazar_nan(texto):
    raise ValueError(f"valor no permitido en JSON: {texto}")


def leer_json_estricto(ruta):
    """JSON de un archivo; error si trae NaN o Infinity (Python los acepta, los navegadores no)."""
    with open(ruta, encoding="utf-8") as archivo:
        return json.load(archivo, parse_constant=_rechazar_nan)


def _es_fecha(texto):
    """True si es una fecha AAAA-MM-DD que existe (2026-13-45 no)."""
    try:
        return bool(FECHA.match(texto) and date.fromisoformat(texto))
    except (TypeError, ValueError):
        return False


def _es_numero(valor):
    return type(valor) in (int, float) and math.isfinite(valor)


def problemas_de_compacta(serie):
    """Texto con el primer problema de una serie en formato compacto (lago/gold.py), o None si está bien."""
    serie = serie if isinstance(serie, dict) else {}
    valores = serie.get("valores")
    if not valores or not isinstance(valores, list):
        return "sin datos"
    if not _es_fecha(serie.get("desde")) or not PASO.match(str(serie.get("paso"))):
        return f"inicio o paso inválidos ({serie.get('desde')!r}, {serie.get('paso')!r})"
    malo = next((valor for valor in valores if valor is not None and not _es_numero(valor)), None)
    if malo is not None:
        return f"valor no numérico: {malo!r}"
    return "termina sin valor" if valores[-1] is None else None


def problemas_de_serie(puntos):
    """Texto con el primer problema de una serie [{date, value}] sin datos vacíos, o None si está bien."""
    if not isinstance(puntos, list):
        return "no es una lista de puntos"
    anterior = None
    for punto in puntos:
        fecha = punto.get("date") if isinstance(punto, dict) else None
        if not _es_fecha(fecha):
            return f"fecha inválida {fecha!r}"
        if anterior is not None and fecha <= anterior:
            return f"fechas desordenadas o repetidas ({anterior} y luego {fecha})"
        valor = punto.get("value")
        if valor is None:
            return f"dato vacío en {fecha}"
        if not _es_numero(valor):
            return f"valor no numérico en {fecha}: {valor!r}"
        anterior = fecha
    return None


# Gold que arma otro proceso (python/estimar_modelos.py, en su propio flujo): lo revisa revisar_modelos,
# así un modelo roto no frena la publicación de los datos.
MODELOS = "modelos/"


def _leer_gold(carpeta, incluir):
    """({nombre: contenido}, [errores]) de los JSON de gold cuyo nombre cumple incluir(nombre)."""
    errores, contenidos = [], {}
    for ruta in sorted(carpeta.rglob("*.json")):
        nombre = ruta.relative_to(carpeta).as_posix()
        if not incluir(nombre):
            continue
        try:
            contenidos[nombre] = leer_json_estricto(ruta)
        except ValueError as error:
            errores.append(_aviso("error", "gold_invalido", f"{nombre} no es un JSON válido: {error}", nombre))
    return contenidos, errores


def revisar_gold(carpeta=None):
    """Errores de forma en el gold de la sincronización (todo menos modelos/): [aviso]. Vacío si está bien."""
    carpeta = Path(carpeta or rutas.GOLD)
    contenidos, errores = _leer_gold(carpeta, lambda nombre: not nombre.startswith(MODELOS))
    for nombre in ARCHIVOS_GOLD:
        if nombre not in contenidos and not any(e["clave"] == nombre for e in errores):
            errores.append(_aviso("error", "gold_falta", f"falta {nombre}", nombre))
    for nombre, campos in ARCHIVOS_GOLD.items():
        vacios = [campo for campo in campos if nombre in contenidos and not (contenidos[nombre] or {}).get(campo)]
        if vacios:
            errores.append(_aviso("error", "gold_vacio", f"{nombre} no trae {', '.join(vacios)}", nombre))
    errores += _faltantes(contenidos)

    for nombre, contenido in contenidos.items():
        if nombre.startswith("series/"):
            series = {nombre: contenido}
        elif nombre.startswith("paquetes/"):
            series = {f"{nombre}, serie {clave}": serie for clave, serie in contenido.items()} or {nombre: None}
        else:
            continue
        for detalle, serie in series.items():
            problema = problemas_de_compacta(serie)
            if problema:
                errores.append(_aviso("error", "serie_invalida", f"{detalle}: {problema}", nombre))
    for indicador in (contenidos.get("catalogo.json") or {}).get("indicadores", []):
        if indicador.get("archivo") not in contenidos:
            errores.append(_aviso("error", "gold_falta", f"el catálogo menciona {indicador.get('archivo')}, que no "
                                  "existe", indicador.get("id")))
    return errores


def _faltantes(contenidos):
    """Series, indicadores del Banco Mundial y paquetes que deberían estar en gold y no están: [aviso]."""
    import construir_gold  # aquí y no arriba: construir_gold usa semaforo, que usa este archivo

    catalogo = (contenidos.get("catalogo.json") or {}).get("series") or []
    faltan = [f"series/{s['clave']}.json" for s in catalogo if s["tipo"] == "serie" and s.get("hasta")]
    faltan += [f"mundo/{s['clave']}.json" for s in catalogo
               if s.get("hasta") and s["archivo"].startswith(f"{construir_gold.BANCO_MUNDIAL}/")]
    avisos = [_aviso("error", "gold_falta", f"falta {nombre}", nombre) for nombre in faltan if nombre not in contenidos]

    claves = [nombre.removeprefix("series/").removesuffix(".json") for nombre in contenidos if nombre.startswith("series/")]
    for paquete, bloques in construir_gold.definicion_paquetes().items():
        nombre = f"paquetes/{paquete}.json"
        patrones = [patron for bloque in bloques for patron in bloque["series"]]
        ausentes = [c for c in claves if coincide(c, patrones) and c not in (contenidos.get(nombre) or {})]
        if nombre not in contenidos or ausentes:
            detalle = f"a {nombre} le falta {', '.join(ausentes[:5])}" if nombre in contenidos else f"falta {nombre}"
            avisos.append(_aviso("error", "gold_falta", detalle, nombre))
    return avisos


def revisar_modelos(carpeta=None):
    """Errores de forma en gold/modelos/ (JSON inválido o un pronóstico mal formado): [aviso]."""
    carpeta = Path(carpeta or rutas.GOLD)
    contenidos, errores = _leer_gold(carpeta, lambda nombre: nombre.startswith(MODELOS))
    for nombre, contenido in contenidos.items():
        contenido = contenido if isinstance(contenido, dict) else {}
        modelos = contenido.get("modelos")
        if nombre.startswith(f"{MODELOS}laboratorio/"):  # los candidatos que no convergieron no tienen pronóstico
            modelos = [{"id": c.get("orden"), **c} for c in contenido.get("candidatos") or [] if c.get("convergio")]
        series = ([(f"{nombre}, modelo {(m or {}).get('id')}", (m or {}).get("pronostico")) for m in modelos]
                  if isinstance(modelos, list) and modelos else [(nombre, None)])
        horizontes = contenido.get("horizontes")
        largo = (max(horizontes) if isinstance(horizontes, list) and horizontes
                 and all(isinstance(h, int) and not isinstance(h, bool) for h in horizontes) else None)
        for detalle, puntos in series:
            problema = problemas_de_serie(puntos)
            # Un pronóstico vacío o más corto que el horizonte mayor también es un error: si no, un archivo que
            # quedó así (con la huella al día) pasaría en verde.
            if not problema and isinstance(puntos, list) and not puntos:
                problema = "pronóstico vacío"
            if not problema and largo is not None and len(puntos) != largo:
                problema = f"el pronóstico tiene {len(puntos)} puntos y el horizonte mayor es {largo}"
            if problema:
                errores.append(_aviso("error", "serie_invalida", f"{detalle}: {problema}", nombre))
    return errores


# --- Fechas de silver ------------------------------------------------------------------------------

MESES_POR_DATO = {"M": 1, "T": 3, "A": 12}


def _numero_de_mes(fecha):
    return int(fecha[:4]) * 12 + int(fecha[5:7])


def revisar_fechas(catalogo, hoy, con_proyecciones, leer_datos=None):
    """Fechas de cada serie de silver. Se revisan ahí porque el formato compacto de gold ordena y junta las repetidas, y
    el error ya no se vería. con_proyecciones: series que sí llegan al futuro (la población)."""
    leer_datos = leer_datos or _datos_de_silver
    avisos = []
    for entrada in catalogo:
        if entrada.get("tipo") != "serie" or not entrada.get("archivo"):
            continue
        clave, nombre = entrada["clave"], entrada.get("nombre")
        puntos = leer_datos(entrada["archivo"])
        problema = problemas_de_serie(saltos.validos(puntos))
        if problema:
            avisos.append(_aviso("error", "serie_invalida", problema, clave, nombre))
            continue
        fechas = [p["date"] for p in saltos.validos(puntos)]
        if fechas and fechas[-1] > hoy.isoformat() and not coincide(clave, con_proyecciones):
            avisos.append(_aviso("alerta", "fecha_futura", f"trae un dato con fecha futura ({fechas[-1]})", clave, nombre))
        paso = MESES_POR_DATO.get(entrada.get("frecuencia"))
        huecos = [f"{antes} y {despues}" for antes, despues in pairwise(fechas)
                  if paso and _numero_de_mes(despues) - _numero_de_mes(antes) > paso]
        if huecos:
            avisos.append(_aviso("alerta", "hueco", f"no hay datos entre {huecos[-1]}: las variaciones que los necesitan "
                                 "quedan vacías", clave, nombre, huecos[-1][:10]))
    return avisos


def revisar_conservados(indicadores):
    """Indicadores de gold que quedaron con su versión anterior porque falta una de sus series en silver."""
    return [_aviso("alerta", "sin_actualizar", f"no se actualizó: falta {', '.join(i['faltan'])}", i["id"], i.get("nombre"))
            for i in indicadores if i.get("conservado")]


# --- Frescura, recortes, revisiones y saltos --------------------------------------------------------

def _anio_de_clave(clave):
    final = clave.rsplit("_", 1)[-1]
    return int(final) if final.isdigit() and len(final) == 4 else None


def maximo_dias(entrada, umbrales):
    """Días que puede tener el último dato de la serie, según su clave y frecuencia."""
    for patron, dias in (umbrales.get("excepciones") or {}).items():
        if fnmatch(entrada["clave"], patron):
            return dias
    return umbrales["maximo_dias"].get(entrada["frecuencia"])


def revisar_frescura(catalogo, hoy, umbrales):
    """(avisos de series atrasadas, claves configuradas que nunca han tenido datos)."""
    avisos, sin_datos = [], []
    for entrada in catalogo:
        clave = entrada["clave"]
        if entrada.get("tipo") != "serie":
            continue
        anio = _anio_de_clave(clave)
        if coincide(clave, umbrales.get("terminan_con_su_anio")) and anio is not None and anio < hoy.year:
            continue
        if not entrada.get("hasta"):
            sin_datos.append(clave)
            continue
        limite = maximo_dias(entrada, umbrales)
        dias = (hoy - date.fromisoformat(entrada["hasta"])).days
        if limite is not None and dias > limite:
            avisos.append(_aviso("alerta", "atrasada",
                                 f"último dato del {entrada['hasta']} ({dias} días; lo normal es hasta {limite})",
                                 clave, entrada.get("nombre")))
    return avisos, sin_datos


def fechas_recientes(archivo, hoy, dias, maxima_proporcion):
    """Fechas de los datos que llegaron o cambiaron en los últimos `dias` días. Si la fuente reescribió gran parte de la
    serie no se cuentan los revisados: hay un aviso propio, y saldría toda la historia (2020, por ejemplo)."""
    fuente, nombre = archivo.split("/", 1)
    desde = (hoy - timedelta(dias)).isoformat()
    por_tipo = {"nuevo": set(), "revision": set()}
    for cambio in revisiones.leer(fuente, nombre):
        if cambio["tipo"] in por_tipo and cambio["detectado"] > desde and "periodo" in cambio:
            por_tipo[cambio["tipo"]].add(cambio["periodo"])
    if len(por_tipo["revision"]) > maxima_proporcion * _cantidad_de_datos(archivo):
        return por_tipo["nuevo"]
    return por_tipo["nuevo"] | por_tipo["revision"]


def cambios_del_dia(archivo, hoy):
    """{"nuevo": n, "revision": n, "eliminado": n} anotados hoy en el registro de revisiones de un archivo de
    silver ("bcch/dolar.json"). Un dato que conserva su fecha pero pierde el valor (de un número a null,
    por ejemplo cuando la fuente entrega "NaN") cuenta como eliminado: también es un dato perdido."""
    fuente, nombre = archivo.split("/", 1)
    cuenta = {"nuevo": 0, "revision": 0, "eliminado": 0}
    for cambio in revisiones.leer(fuente, nombre):
        tipo = cambio.get("tipo")
        if cambio.get("detectado") != hoy.isoformat() or tipo not in cuenta:
            continue
        if tipo == "revision" and cambio.get("antes") is not None and cambio.get("despues") is None:
            tipo = "eliminado"
        cuenta[tipo] += 1
    return cuenta


def revisar_cambios(catalogo, hoy, cfg_recortes, cfg_revisiones, contar=None):
    """Recortes (datos eliminados hoy) y revisiones masivas, desde el registro de revisiones."""
    contar = contar or cambios_del_dia
    avisos = []
    for entrada in catalogo:
        if entrada.get("tipo") != "serie" or not entrada.get("archivo"):
            continue
        cuenta = contar(entrada["archivo"], hoy)
        clave, nombre = entrada["clave"], entrada.get("nombre")
        if cuenta["eliminado"] > cfg_recortes["maximo_eliminados"]:
            avisos.append(_aviso("alerta", "recorte", f"la fuente dejó de entregar {cuenta['eliminado']} datos que "
                                 "ya existían", clave, nombre, hoy.isoformat()))
        total = _cantidad_de_datos(entrada["archivo"])
        if total >= cfg_revisiones["minimo_datos"] and cuenta["revision"] / total > cfg_revisiones["maxima_proporcion"]:
            avisos.append(_aviso("revisar", "revision_masiva", f"la fuente cambió {cuenta['revision']} de {total} "
                                 "datos ya publicados", clave, nombre, hoy.isoformat()))
    return avisos


def _cantidad_de_datos(archivo):
    fuente, nombre = archivo.split("/", 1)
    contenido = silver.leer(fuente, nombre) or {}
    return sum(1 for punto in contenido.get("datos", []) if punto.get("value") is not None)


def _numero(valor):
    return f"{valor:+.1f}".replace(".", ",")


def salto(puntos, tipo_variacion, frecuencia):
    """Cuánto cambió el último dato: (cambio, tabla de umbrales, texto, fecha), o None si no se puede medir.

    - Tasas (tipo_variacion "diferencia"): puntos entre los dos últimos datos.
    - Mensuales y trimestrales: cambio de la variación en 12 meses (si un IMACEC crecía 2% y ahora 40%, el
      cambio es 38 puntos). Así no avisan los vaivenes propios de cada época del año.
    - El resto (diarias, anuales): % entre los dos últimos datos.
    """
    validos = [p for p in puntos or [] if isinstance(p.get("value"), (int, float)) and not isinstance(p["value"], bool)]
    if len(validos) < 2:
        return None
    previo, ultimo = validos[-2], validos[-1]
    if tipo_variacion == "diferencia":
        cambio = ultimo["value"] - previo["value"]
        return cambio, "maximo_puntos", f"cambió {_numero(cambio)} puntos respecto del anterior", ultimo["date"]
    if frecuencia in ("M", "T"):
        por_mes = {p["date"][:7]: p["value"] for p in validos}

        def anual(punto):
            base = por_mes.get(f"{int(punto['date'][:4]) - 1}{punto['date'][4:7]}")
            return (punto["value"] / base - 1) * 100 if base else None
        actual, antes = anual(ultimo), anual(previo)
        if actual is None or antes is None:
            return None
        return (actual - antes, "maximo_porcentual",
                f"su variación en 12 meses pasó de {_numero(antes)}% a {_numero(actual)}%", ultimo["date"])
    if not previo["value"]:
        return None
    cambio = (ultimo["value"] / previo["value"] - 1) * 100
    return cambio, "maximo_porcentual", f"cambió {_numero(cambio)}% respecto del anterior", ultimo["date"]


def salto_ignorado(clave, umbrales):
    """Series que no se revisan (config saltos.ignorar), salvo las que se revisan igual (saltos.revisar_igual)."""
    return coincide(clave, umbrales.get("ignorar")) and not coincide(clave, umbrales.get("revisar_igual"))


def revisar_saltos(catalogo, umbrales, leer_datos=None, recientes=None):
    """Datos muy anormales para su serie (python/saltos.py): se miran el último y los de recientes(archivo), que son los
    que acaban de llegar (la DIPRES entrega tres meses juntos; el WTI, una semana)."""
    leer_datos = leer_datos or _datos_de_silver
    avisos = []
    for entrada in catalogo:
        clave, frecuencia = entrada["clave"], entrada.get("frecuencia")
        if entrada.get("tipo") != "serie" or salto_ignorado(clave, umbrales):
            continue
        puntos = saltos.validos(leer_datos(entrada["archivo"]))
        metodo = saltos.elegir_metodo(puntos, frecuencia, entrada.get("tipo_variacion"), umbrales)
        nuevas = recientes(entrada["archivo"]) if recientes else set()
        for i, punto in enumerate(puntos, start=1):
            if i == len(puntos) or punto["date"] in nuevas:
                # Cada uno se mide como cuando era el último, solo con la historia anterior a él.
                detalle = _salto_del_ultimo(puntos[:i], frecuencia, entrada.get("tipo_variacion"), metodo, umbrales)
                if detalle:
                    avisos.append(_aviso("revisar", "salto", detalle, clave, entrada.get("nombre"), punto["date"]))
    return avisos


def _salto_del_ultimo(puntos, frecuencia, tipo_variacion, metodo, umbrales):
    """Texto del aviso si el último dato es muy anormal, o None. Si la serie se mueve de a escalones o todavía tiene
    poca historia para saber qué es lo habitual, se usa el límite fijo por frecuencia (salto())."""
    medido = saltos.evaluar(puntos, frecuencia, metodo, umbrales)
    if medido is not None:
        fecha, desviaciones, texto = medido
        limite = umbrales["desviaciones"][frecuencia]
        return f"el dato del {fecha} es muy anormal: {texto} (límite {limite})" if abs(desviaciones) > limite else None
    resultado = salto(puntos, tipo_variacion, frecuencia)
    if resultado is None:
        return None
    cambio, tabla, texto, fecha = resultado
    limite = umbrales[tabla].get(frecuencia)
    if limite is None or abs(cambio) <= limite:
        return None
    unidad = "puntos" if tabla == "maximo_puntos" or frecuencia in ("M", "T") else "%"
    return f"el dato del {fecha} {texto} (límite {limite} {unidad})"


def _datos_de_silver(archivo):
    fuente, nombre = archivo.split("/", 1)
    return (silver.leer(fuente, nombre) or {}).get("datos", [])


def revisar_fuentes_atrasadas(hoy):
    return [_aviso("alerta", "fuente_atrasada",
                   "nunca se ha revisado con éxito" if fecha is None else
                   f"última revisión exitosa el {fecha} (hace {dias} días)", fuente, revisar_fuentes.NOMBRES.get(fuente))
            for fuente, fecha, dias in revisar_fuentes.atrasadas(revisar_fuentes.fechas_revision(), hoy)]


# --- Informe ---------------------------------------------------------------------------------------

def revisar(hoy=None):
    """{"avisos": [...], "sin_datos": [...]} con todas las revisiones."""
    hoy = hoy or date.today()
    umbrales = cargar("calidad")
    catalogo = (leer_json(Path(rutas.SILVER) / "catalogo.json") or {}).get("series", [])
    avisos = revisar_gold() + revisar_fechas(catalogo, hoy, umbrales["frescura"]["con_proyecciones"])
    avisos += revisar_conservados((leer_json(Path(rutas.GOLD) / "catalogo.json") or {}).get("indicadores", []))
    frescura, sin_datos = revisar_frescura(catalogo, hoy, umbrales["frescura"])
    avisos += revisar_fuentes_atrasadas(hoy) + frescura
    avisos += revisar_cambios(catalogo, hoy, umbrales["recortes"], umbrales["revisiones"])
    avisos += revisar_saltos(catalogo, umbrales["saltos"], recientes=lambda archivo: fechas_recientes(
        archivo, hoy, umbrales["saltos"]["dias_recientes"], umbrales["revisiones"]["maxima_proporcion"]))
    avisos.sort(key=lambda aviso: NIVELES.index(aviso["nivel"]))
    return {"avisos": avisos, "sin_datos": sorted(sin_datos)}


TITULOS = {"error": "Errores (no se publicó)", "alerta": "Alertas", "revisar": "Para revisar"}


def _marca(aviso):
    """Comentario invisible que identifica un aviso en el issue. Con él, el job "avisos" de data-sync.yml sabe cuáles no
    estaban antes; el texto no sirve, porque cambia solo ("8 días" y mañana "9 días")."""
    return f"<!-- aviso {aviso['tipo']} {aviso['clave']} {aviso['fecha'] or ''} -->"


def markdown(informe, para_issue=False):
    """Resumen legible del informe: para la página de la corrida o, con la marca de cada aviso, para el issue."""
    lineas = ["## Calidad de los datos", ""]
    if not informe["avisos"]:
        lineas.append("Sin avisos: todas las series están al día y gold está bien formado.")
    for nivel in NIVELES:
        del_nivel = [a for a in informe["avisos"] if a["nivel"] == nivel]
        if not del_nivel:
            continue
        lineas += [f"### {TITULOS[nivel]} ({len(del_nivel)})", ""]
        for aviso in del_nivel:
            quien = f"**{aviso['nombre']}** (`{aviso['clave']}`)" if aviso["nombre"] else f"`{aviso['clave']}`"
            lineas.append(f"- {quien}: {aviso['detalle']}" + (f" {_marca(aviso)}" if para_issue else ""))
        lineas.append("")
    if not para_issue and informe["sin_datos"]:
        lineas += ["", f"Series configuradas que la fuente no publica ({len(informe['sin_datos'])}): "
                   + ", ".join(f"`{clave}`" for clave in informe["sin_datos"])]
    return "\n".join(lineas).rstrip() + "\n"


def main(argumentos=None, hoy=None):
    parser = argparse.ArgumentParser(description="Revisa la calidad de los datos del lago.")
    parser.add_argument("--issue", help="archivo donde escribir el texto del issue de avisos (se borra si no hay)")
    parser.add_argument("--solo-gold", action="store_true",
                        help="solo revisa que gold esté bien formado, sin escribir nada (antes del push)")
    parser.add_argument("--solo-modelos", action="store_true",
                        help="solo revisa que gold/modelos/ esté bien formado (flujo de los modelos, antes del push)")
    args = parser.parse_args(argumentos)

    if args.solo_gold or args.solo_modelos:
        errores = revisar_modelos() if args.solo_modelos else revisar_gold()
        for error in errores:
            print(f"Error en gold: {error['detalle']}")
        return 1 if errores else 0

    informe = revisar(hoy)
    errores = [a for a in informe["avisos"] if a["nivel"] == "error"]
    if not errores:  # con gold roto no se escribe nada en gold
        escribir_json(Path(rutas.GOLD) / "calidad.json", {
            "nota": "Avisos de la última revisión de calidad (python/calidad.py, umbrales en config/calidad.yaml).",
            **informe,
        }, compacto=False)
    texto = markdown(informe)
    print(texto)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as resumen:
            resumen.write(texto)
    if args.issue:
        ruta = Path(args.issue)
        if informe["avisos"]:
            ruta.write_text(markdown(informe, para_issue=True) + "\n_Este issue lo actualiza solo la "
                            "sincronización de datos (python/calidad.py) y se cierra cuando no quedan avisos._\n",
                            encoding="utf-8")
        elif ruta.exists():
            ruta.unlink()
    return 1 if errores else 0


if __name__ == "__main__":
    sys.exit(main())
