"""Revisa la calidad de los datos después de cada sincronización y avisa lo que falta o se ve raro.

Usa el catálogo (data/silver/catalogo.json), los archivos de silver, el registro de revisiones del día
(data/revisiones/) y gold (public/data/gold/). Los umbrales están en config/calidad.yaml.

Revisa:
  - forma de gold: archivos que faltan, JSON con NaN, fechas desordenadas o repetidas.     -> error
    (gold/modelos/ lo arma otro proceso y se revisa aparte, con --solo-modelos)
  - frescura: series cuyo último dato es más antiguo de lo normal para su frecuencia.        -> alerta
  - recortes: datos que la fuente dejó de entregar hoy.                                      -> alerta
  - fuentes que no se pudieron consultar en días (python/revisar_fuentes.py).                -> alerta
  - revisiones masivas: la fuente cambió hoy gran parte de la historia de una serie.         -> revisar
  - saltos: el último dato es muy anormal comparado con la historia de su serie (saltos.py).  -> revisar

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
from datetime import date
from fnmatch import fnmatch
from pathlib import Path

import revisar_fuentes
import saltos
from config import cargar
from lago import revisiones, rutas, silver
from lago.archivos import escribir_json, leer_json

NIVELES = ("error", "alerta", "revisar")
FECHA = re.compile(r"^\d{4}-\d{2}-\d{2}$")
# Lo que construir_gold.py siempre debe dejar en gold.
ARCHIVOS_GOLD = ("finanzas_publicas.json", "ied_paises.json", "proyecciones.json", "pib_per_capita.json",
                 "semaforo.json", "catalogo.json", "fuentes.json", "biblioteca.json",
                 "expedientes.json")
PASO = re.compile(r"^(1d|\d+m)$")


def _aviso(nivel, tipo, detalle, clave=None, nombre=None):
    return {"nivel": nivel, "tipo": tipo, "clave": clave, "nombre": nombre, "detalle": detalle}


def coincide(clave, patrones):
    return any(fnmatch(clave, patron) for patron in patrones or [])


# --- Forma de gold ---------------------------------------------------------------------------------

def _rechazar_nan(texto):
    raise ValueError(f"valor no permitido en JSON: {texto}")


def leer_json_estricto(ruta):
    """JSON de un archivo; error si trae NaN o Infinity (Python los acepta, los navegadores no)."""
    with open(ruta, encoding="utf-8") as archivo:
        return json.load(archivo, parse_constant=_rechazar_nan)


def _es_numero(valor):
    return type(valor) in (int, float) and math.isfinite(valor)


def problemas_de_compacta(serie):
    """Texto con el primer problema de una serie en formato compacto (lago/gold.py), o None si está bien."""
    serie = serie if isinstance(serie, dict) else {}
    valores = serie.get("valores")
    if not valores or not isinstance(valores, list):
        return "sin datos"
    if not FECHA.match(str(serie.get("desde"))) or not PASO.match(str(serie.get("paso"))):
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
        if not isinstance(fecha, str) or not FECHA.match(fecha):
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


def revisar_modelos(carpeta=None):
    """Errores de forma en gold/modelos/ (JSON inválido o un pronóstico mal formado): [aviso]."""
    carpeta = Path(carpeta or rutas.GOLD)
    contenidos, errores = _leer_gold(carpeta, lambda nombre: nombre.startswith(MODELOS))
    for nombre, contenido in contenidos.items():
        contenido = contenido if isinstance(contenido, dict) else {}
        modelos = contenido.get("modelos")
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
                                 "ya existían", clave, nombre))
        total = _cantidad_de_datos(entrada["archivo"])
        if total >= cfg_revisiones["minimo_datos"] and cuenta["revision"] / total > cfg_revisiones["maxima_proporcion"]:
            avisos.append(_aviso("revisar", "revision_masiva", f"la fuente cambió {cuenta['revision']} de {total} "
                                 "datos ya publicados", clave, nombre))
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


def revisar_saltos(catalogo, umbrales, leer_datos=None):
    """Datos muy anormales para su serie (python/saltos.py). Si la serie se mueve de a escalones o todavía
    tiene poca historia para saber qué es lo habitual, se usa el límite fijo por frecuencia (salto())."""
    leer_datos = leer_datos or _datos_de_silver
    avisos = []
    for entrada in catalogo:
        clave, frecuencia = entrada["clave"], entrada.get("frecuencia")
        if entrada.get("tipo") != "serie" or salto_ignorado(clave, umbrales):
            continue
        puntos = leer_datos(entrada["archivo"])
        metodo = saltos.elegir_metodo(puntos, frecuencia, entrada.get("tipo_variacion"), umbrales)
        medido = saltos.evaluar(puntos, frecuencia, metodo, umbrales)
        if medido is not None:
            fecha, desviaciones, texto = medido
            limite = umbrales["desviaciones"][frecuencia]
            if abs(desviaciones) > limite:
                avisos.append(_aviso("revisar", "salto", f"el dato del {fecha} es muy anormal: {texto} (límite "
                                     f"{limite})", clave, entrada.get("nombre")))
            continue
        resultado = salto(puntos, entrada.get("tipo_variacion"), frecuencia)
        if resultado is None:
            continue
        cambio, tabla, texto, fecha = resultado
        limite = umbrales[tabla].get(frecuencia)
        if limite is not None and abs(cambio) > limite:
            unidad = "puntos" if tabla == "maximo_puntos" or frecuencia in ("M", "T") else "%"
            avisos.append(_aviso("revisar", "salto", f"el dato del {fecha} {texto} (límite {limite} {unidad})",
                                 clave, entrada.get("nombre")))
    return avisos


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
    avisos = revisar_gold()
    frescura, sin_datos = revisar_frescura(catalogo, hoy, umbrales["frescura"])
    avisos += revisar_fuentes_atrasadas(hoy) + frescura
    avisos += revisar_cambios(catalogo, hoy, umbrales["recortes"], umbrales["revisiones"])
    avisos += revisar_saltos(catalogo, umbrales["saltos"])
    avisos.sort(key=lambda aviso: NIVELES.index(aviso["nivel"]))
    return {"avisos": avisos, "sin_datos": sorted(sin_datos)}


TITULOS = {"error": "Errores (no se publicó)", "alerta": "Alertas", "revisar": "Para revisar"}


def markdown(informe, con_sin_datos=True):
    """Resumen legible del informe (para la página de la corrida y el issue de avisos)."""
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
            lineas.append(f"- {quien}: {aviso['detalle']}")
        lineas.append("")
    if con_sin_datos and informe["sin_datos"]:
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
            ruta.write_text(markdown(informe, con_sin_datos=False) + "\n_Este issue lo actualiza solo la "
                            "sincronización de datos (python/calidad.py) y se cierra cuando no quedan avisos._\n",
                            encoding="utf-8")
        elif ruta.exists():
            ruta.unlink()
    return 1 if errores else 0


if __name__ == "__main__":
    sys.exit(main())
