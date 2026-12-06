"""Gold: arma desde silver todo lo que consumen el sitio, el semáforo y la IA, en public/data/gold/.

  bcch_series.json, finanzas_publicas.json, ied_paises.json, proyecciones.json, mercados_eeuu.json
      los datos de cada sección del sitio (mismo formato que antes del lago)
  indicadores/<id>.json
      indicadores calculados con los criterios del sitio (inflación, variaciones, per cápita, diferenciales
      de tasas); las fórmulas están en calculos.py
  finanzas_publicas.json trae además, por partida y período, el % del PIB y la variación real
  catalogo.json
      qué es cada serie (silver/catalogo.json) y cada indicador
  fuentes.json
      último día en que se revisó con éxito cada fuente (para saber si los datos están al día)
  semaforo.json
      verde, amarillo o rojo para inflación, actividad, desempleo, dólar y balance fiscal, con la regla y
      su fundamento (criterios en semaforo.py)

Si a una fuente le falta silver, su archivo de gold no se toca (queda el anterior).

Uso: npm run construir-gold
"""

import sys
from pathlib import Path

import catalogo
from calculos import (diferencia_12_meses, diferencia_por_fecha, estadisticas_fiscales, ipc_mensual,
                      per_capita_anual, periodos_fiscales, pib_trimestral_millones, porcentaje_del_pib_anual,
                      var_12_meses, var_por_rezago)
import import_dipres
import import_ied_paises
import import_proyecciones
import revisar_fuentes
import semaforo
from bcch_shared import REGIONS, SERIES_CONFIG
from lago import rutas, silver
from lago.archivos import escribir_json, leer_json


def _gold(nombre):
    return Path(rutas.GOLD) / nombre


# --- Indicadores -----------------------------------------------------------------------------------

def _definiciones():
    """[(id, nombre, descripción, fórmula, unidad, frecuencia, series de origen, cálculo)]."""
    defs = [
        ("inflacion", "Inflación anual (IPC)",
         "Cuánto subieron los precios respecto del mismo mes del año anterior.",
         "Variación % del IPC general respecto de 12 meses atrás", "%", "M", ["ipc_general"],
         lambda s: var_por_rezago(s["ipc_general"], 12)),
        ("inflacion_subyacente", "Inflación subyacente anual (IPC sin volátiles)",
         "Inflación sin alimentos ni energía: la tendencia de fondo de los precios.",
         "Variación % del IPC subyacente respecto de 12 meses atrás", "%", "M", ["ipc_core"],
         lambda s: var_por_rezago(s["ipc_core"], 12)),
        ("inflacion_volatil", "Inflación de volátiles anual",
         "Variación en 12 meses de los precios de alimentos y energía.",
         "Variación % del IPC volátil respecto de 12 meses atrás", "%", "M", ["ipc_volatile"],
         lambda s: var_por_rezago(s["ipc_volatile"], 12)),
        ("inflacion_mensual", "Inflación mensual (IPC)",
         "Cuánto subieron los precios respecto del mes anterior (el dato que publica el INE cada mes).",
         "Variación % del IPC general respecto del mes anterior", "%", "M", ["ipc_general"],
         lambda s: var_por_rezago(s["ipc_general"], 1)),
        ("desempleo_dif12m", "Desempleo: cambio en 12 meses",
         "Cuántos puntos subió o bajó la tasa de desempleo respecto del mismo mes del año anterior "
         "(así no se confunde con los cambios propios de cada época del año).",
         "Tasa de desempleo menos la del mismo mes del año anterior", "puntos porcentuales", "M", ["desempleo"],
         lambda s: diferencia_12_meses(s["desempleo"])),
        ("pib_crecimiento", "Crecimiento del PIB",
         "Cuánto creció la economía respecto del mismo trimestre del año anterior.",
         "Variación % del PIB real respecto de 4 trimestres atrás", "%", "T", ["pib_real"],
         lambda s: var_por_rezago(s["pib_real"], 4)),
        ("pib_per_capita", "PIB per cápita",
         "Lo que produce la economía por habitante en un año (precios encadenados, referencia 2018).",
         "Suma de los 4 trimestres del PIB real × 10⁹ / población del año", "pesos por habitante", "A",
         ["pib_real", "pob_total"], lambda s: per_capita_anual(s["pib_real"], s["pob_total"])),
    ]
    sectores = {
        "imacec": "IMACEC", "imacec_bienes": "IMACEC producción de bienes", "imacec_mineria": "IMACEC minería",
        "imacec_industria": "IMACEC industria", "imacec_resto_bienes": "IMACEC resto de bienes",
        "imacec_comercio": "IMACEC comercio", "imacec_servicios": "IMACEC servicios",
        "imacec_no_minero": "IMACEC no minero",
    }
    for clave, nombre in sectores.items():
        defs.append((f"{clave}_var12m", f"{nombre}: variación en 12 meses",
                     f"Cuánto creció la actividad ({nombre}) respecto del mismo mes del año anterior.",
                     f"Variación % de {clave} respecto del mismo mes del año anterior", "%", "M", [clave],
                     lambda s, clave=clave: var_12_meses(s[clave])))
    # Variación en 12 meses de precios y monedas (el selector "Var. 12m" del sitio y la sección Mercados).
    precios = {
        "dolar": ("Dólar observado", "D"), "cobre": ("Precio del cobre", "D"), "petroleo_wti": ("Petróleo WTI", "D"),
        "tc_cny": ("Yuan chino (pesos por yuan)", "D"), "tc_eur": ("Euro (pesos por euro)", "D"),
        "tc_ars": ("Peso argentino (pesos chilenos por peso argentino)", "D"),
        "tc_jpy": ("Yen japonés (pesos por yen)", "D"), "tcr": ("Tipo de cambio real", "M"),
        "tcr_5": ("Tipo de cambio real con los 5 principales socios (TCR-5)", "M"),
        "dolar_global": ("Dólar global (índice amplio de la Fed)", "D"), "vix": ("VIX, volatilidad del S&P 500", "D"),
    }
    for clave, (nombre, frecuencia) in precios.items():
        defs.append((f"{clave}_var12m", f"{nombre}: variación en 12 meses",
                     f"Cuánto cambió ({nombre.lower()}) respecto de un año antes.",
                     f"Variación % de {clave} respecto de la misma fecha del año anterior (en series diarias, el dato "
                     "más cercano hasta 7 días antes)", "%", frecuencia, [clave],
                     lambda s, clave=clave: var_12_meses(s[clave])))
    # Finanzas públicas como % del PIB, por año cerrado.
    fiscales = {"balance": ("balance_fiscal_pib", "Balance fiscal", "Ingresos menos gastos del Gobierno Central "
                                                                    "Total en el año: si es negativo, hubo déficit."),
                "ingresos": ("ingresos_fiscales_pib", "Ingresos fiscales",
                             "Todo lo que recaudó el Gobierno Central Total en el año."),
                "gastos": ("gasto_fiscal_pib", "Gasto fiscal", "Todo lo que gastó el Gobierno Central Total en el año.")}
    for partida, (ident, nombre, descripcion) in fiscales.items():
        defs.append((ident, f"{nombre} (% del PIB)", f"{descripcion} Como % del PIB nominal del año.",
                     f"Suma de los 12 meses de dipres_{partida} / PIB nominal del año (4 trimestres de pib_total) × 100",
                     "%", "A", [f"dipres_{partida}", "pib_total"],
                     lambda s, partida=partida: porcentaje_del_pib_anual(s[f"dipres_{partida}"], s["pib_total"])))
    # Tasas: Chile contra EE.UU. y compensación inflacionaria (nominal − real) en cada país.
    for plazo in ("2", "5", "10"):
        defs.append((f"diferencial_tasas_{plazo}", f"Diferencial de tasas Chile − EE.UU. a {plazo} años",
                     f"Cuánto más rinde un bono del Banco Central en pesos (BCP) que uno del Tesoro de EE.UU., a {plazo} años.",
                     f"bcp_{plazo} − ust_{plazo}, en los días con dato en ambos", "puntos porcentuales", "D",
                     [f"bcp_{plazo}", f"ust_{plazo}"],
                     lambda s, plazo=plazo: diferencia_por_fecha(s[f"bcp_{plazo}"], s[f"ust_{plazo}"])))
    for plazo in ("5", "10"):
        defs.append((f"compensacion_inflacion_chile_{plazo}", f"Compensación inflacionaria a {plazo} años, Chile",
                     f"Inflación promedio que descuenta el mercado para los próximos {plazo} años: tasa del bono en pesos "
                     "menos la del bono en UF.",
                     f"bcp_{plazo} − bcu_{plazo}, en los días con dato en ambos", "puntos porcentuales", "D",
                     [f"bcp_{plazo}", f"bcu_{plazo}"],
                     lambda s, plazo=plazo: diferencia_por_fecha(s[f"bcp_{plazo}"], s[f"bcu_{plazo}"])))
        defs.append((f"compensacion_inflacion_eeuu_{plazo}", f"Compensación inflacionaria a {plazo} años, EE.UU.",
                     f"Inflación promedio que descuenta el mercado en EE.UU. para los próximos {plazo} años: tasa del "
                     "bono del Tesoro menos la del TIPS (bono indexado a la inflación).",
                     f"ust_{plazo} − tips_{plazo}, en los días con dato en ambos", "puntos porcentuales", "D",
                     [f"ust_{plazo}", f"tips_{plazo}"],
                     lambda s, plazo=plazo: diferencia_por_fecha(s[f"ust_{plazo}"], s[f"tips_{plazo}"])))
    for region in REGIONS:
        rid = region[0]
        nombre = catalogo.REGION_NOMBRES[rid]
        defs.append((f"pib_per_capita_{rid}", f"PIB per cápita, {nombre}",
                     f"Lo que produce la región de {nombre} por habitante en un año (precios encadenados, referencia 2018).",
                     "Suma de los 4 trimestres del PIB regional real × 10⁹ / población regional del año",
                     "pesos por habitante", "A", [f"pib_reg_{rid}", f"pob_reg_{rid}"],
                     lambda s, rid=rid: per_capita_anual(s[f"pib_reg_{rid}"], s[f"pob_reg_{rid}"])))
    return defs


def _serie_silver(clave):
    """Datos de una serie de silver: Banco Central, mercados de EE.UU. o DIPRES (None si no está)."""
    for fuente in ("bcch", "mercados_eeuu", "dipres"):
        contenido = silver.leer(fuente, f"{clave}.json")
        if contenido:
            return contenido["datos"]
    return None


def construir_indicadores():
    """Escribe indicadores/<id>.json y devuelve los metadatos de los que se pudieron calcular."""
    metadatos = []
    for ident, nombre, descripcion, formula, unidad, frecuencia, origen, calculo in _definiciones():
        series = {clave: _serie_silver(clave) for clave in origen}
        if any(datos is None for datos in series.values()):
            print(f"   {ident}: falta silver de {', '.join(k for k, v in series.items() if v is None)}")
            continue
        variacion = "diferencia" if unidad in ("%", "puntos porcentuales") else "porcentual"
        meta = {"id": ident, "nombre": nombre, "descripcion": descripcion, "formula": formula, "unidad": unidad,
                "frecuencia": frecuencia, "tipo_variacion": variacion, "series_origen": origen,
                "archivo": f"indicadores/{ident}.json"}
        escribir_json(_gold(f"indicadores/{ident}.json"),
                      {k: v for k, v in meta.items() if k != "archivo"} | {"datos": calculo(series)})
        metadatos.append(meta)
    return metadatos


# --- Datos de cada sección del sitio ---------------------------------------------------------------

def gold_bcch():
    series = {}
    for clave in SERIES_CONFIG:
        datos = _serie_silver(clave)
        if datos is not None:
            series[clave] = {"data": datos}
    if not series:
        return None
    return {"last_update": silver.estado("bcch").get("actualizado"), "series": series}


def gold_mercados():
    estado = silver.estado("mercados_eeuu").get("fuentes", {})
    claves = sorted({clave for fuente in estado.values() for clave in fuente.get("series", [])})
    series = {}
    for clave in claves:
        contenido = silver.leer("mercados_eeuu", f"{clave}.json")
        if contenido:
            series[clave] = {"data": contenido["datos"]}
    return {"sources": estado, "series": series} if series else None


def gold_dipres():
    """Finanzas públicas: montos mensuales y, por partida y período, monto, % del PIB y variación real."""
    partidas = import_dipres.formato_sitio()
    if not partidas:
        return None
    _, por_mes = import_dipres.leer_silver()
    ipc = ipc_mensual(_serie_silver("ipc_general"))
    pib = pib_trimestral_millones(_serie_silver("pib_total"))
    ultimo_anio, ultimo_mes = map(int, partidas["last_period"].split("-"))
    periodos = periodos_fiscales(int(partidas["start"][:4]), ultimo_anio, ultimo_mes)
    stats = {ident: {p["id"]: estadisticas_fiscales(por_mes.get(ident, {}), ipc, pib, p) for p in periodos}
             for ident in partidas["series"]}
    return {"checked_at": silver.estado("dipres").get("checked_at"), **partidas, "periods": periodos, "stats": stats}


def gold_ied():
    tabla = silver.leer("ied_paises", "ied.json")
    if not tabla:
        return None
    years, data = import_ied_paises.formato_sitio(tabla["registros"])
    estado = silver.estado("ied_paises")
    return {"checked_at": estado.get("checked_at"), "source": estado.get("source"), "unit": tabla.get("unidad"),
            "note": tabla.get("nota"), "years": years, **data}


def gold_proyecciones():
    estado = silver.estado("proyecciones")
    payload = {"note": estado.get("nota")}
    for clave, archivo in (("ipom", "ipom.json"), ("weo", "fmi.json")):
        registros = silver.leer_registros("proyecciones", archivo)
        if registros:
            info = estado.get(clave, {})
            payload[clave] = {"source": info.get("source"), "vintages": import_proyecciones.a_vintages(registros),
                              "checked_at": info.get("checked_at")}
    return payload if len(payload) > 1 else None


def gold_fuentes():
    fechas = revisar_fuentes.fechas_revision()
    return {"maximo_dias_sin_revisar": revisar_fuentes.MAXIMO_DIAS,
            "fuentes": [{"fuente": fuente, "nombre": revisar_fuentes.NOMBRES[fuente], "revisada": fecha}
                        for fuente, fecha in fechas.items()]}


ARCHIVOS_SITIO = {
    "bcch_series.json": (gold_bcch, True),
    "mercados_eeuu.json": (gold_mercados, True),
    "finanzas_publicas.json": (gold_dipres, True),
    "ied_paises.json": (gold_ied, True),
    "proyecciones.json": (gold_proyecciones, False),
}


def construir_gold():
    for nombre, (armar, compacto) in ARCHIVOS_SITIO.items():
        datos = armar()
        if datos is None:
            print(f"{nombre}: sin silver, se conserva el archivo anterior")
            continue
        cambio = escribir_json(_gold(nombre), datos, compacto)
        print(f"{nombre}: {'actualizado' if cambio else 'sin cambios'}")
    indicadores = construir_indicadores()
    print(f"Indicadores: {len(indicadores)}")
    luces = semaforo.construir(lambda ident: leer_json(_gold(f"indicadores/{ident}.json")))
    escribir_json(_gold("semaforo.json"), luces, compacto=False)
    print("Semáforo: " + ", ".join(f"{item['nombre']} {item['color']}" for item in luces["items"]))
    series = catalogo.escribir_catalogo()
    escribir_json(_gold("catalogo.json"), {"series": series, "indicadores": indicadores}, compacto=False)
    print(f"Catálogo: {len(series)} series y {len(indicadores)} indicadores")
    escribir_json(_gold("fuentes.json"), gold_fuentes(), compacto=False)
    return 0


if __name__ == "__main__":
    sys.exit(construir_gold())
