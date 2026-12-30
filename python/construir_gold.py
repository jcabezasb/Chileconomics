"""Gold: arma desde silver todo lo que consumen el sitio, el semáforo y la IA, en public/data/gold/.

  series/<clave>.json
      cada serie completa, en formato compacto (lago/gold.py): las de las fuentes y los indicadores
      calculados con los criterios del sitio (inflación, variaciones, per cápita, diferenciales de tasas), que
      además traen su nombre, fórmula y unidad; las fórmulas están en calculos.py
  paquetes/<sección>.json
      las series que muestra cada sección del sitio, juntas en un archivo (config/paquetes.yaml)
  finanzas_publicas.json, ied_paises.json, proyecciones.json
      lo que no es una serie. finanzas_publicas.json trae además, por partida y período, el % del PIB y la variación real
  pib_per_capita.json
      PIB per cápita del último año móvil (4 trimestres), nacional y por región, con su variación real,
      el ranking de regiones y el promedio regional
  mundo/paises.json, mundo/<clave>.json
      indicadores del Banco Mundial para todos los países (valores por año y la posición de Chile en el
      ranking de cada año), desde silver banco_mundial/ (import_banco_mundial.py)
  catalogo.json
      qué es cada serie (silver/catalogo.json) y cada indicador, sin las series que gold todavía no publica

  comercio_exterior.json
      comercio exterior de bienes: cada serie mes a mes con su suma de 12 meses y sus variaciones, la
      balanza comercial, el árbol de cada grupo (de qué serie es parte cada una) y la participación de
      cada serie en la que la contiene
  comercio_resumen.json
      lo que la sección Comercio exterior muestra al abrirse: el último dato de cada serie, su peso en el total y
      la historia de los totales, la balanza y el cobre frente al resto

Las series de comercio exterior (bcch_shared.COMERCIO_EXTERIOR) quedan fuera de series/ y del catálogo de gold:
el sitio las lee de comercio_exterior.json.
  fuentes.json
      último día en que se revisó con éxito cada fuente y la fecha del último dato de cada serie
  desigualdad.json
      desigualdad del ingreso según la CASEN: Gini, índices 10/10, 20/20 y 10/40 y participación de cada
      decil por tipo de ingreso, y cuánto baja el Gini con los subsidios (silver de python/casen/indicadores.py)
  biblioteca.json
      documentos que explican el porqué de los datos (IPoM): enlace y resumen por tema con sus páginas, desde las
      fichas de biblioteca/ (biblioteca.py). Lo lee el chat
  expedientes.json
      por cada indicador que más se pregunta, los datos que explican su movimiento (config/expedientes.yaml) y un
      resumen de cada año (cierre, promedio, mínimo y máximo). Lo lee el chat, para responder sin ir a buscarlos de a uno
  semaforo.json
      verde, amarillo o rojo para inflación, actividad, desempleo, dólar y balance fiscal, con la regla y
      su fundamento (criterios en semaforo.py)

Si a una fuente le falta silver, su archivo de gold no se toca (queda el anterior).

Uso: npm run construir-gold
"""

import sys
from fnmatch import fnmatch
from pathlib import Path

import biblioteca
import catalogo
from calculos import (aportes_inflacion, diferencia_12_meses, diferencia_por_fecha, estadisticas_fiscales, gasto_de_gobierno,
                      ipc_mensual, per_capita_anual, periodos_fiscales, pib_trimestral_millones, porcentaje_de,
                      porcentaje_del_pib_anual, posicion_en_ranking, ranking_per_capita, reduccion_por_subsidios,
                      resumen_por_anio, suma_movil, suma_por_fecha, tasa_desocupacion, ultimo_per_capita_movil, validos,
                      var_12_meses, var_por_rezago)
import import_dipres
import import_ied_paises
import import_proyecciones
import revisar_fuentes
import semaforo
from bcch_shared import COMERCIO_EXTERIOR, REGION_IDS, REGION_NOMBRES, SERIES_CATALOGO
from config import cargar
from lago import gold, rutas, silver
from lago.archivos import escribir_json, leer_json
from lago.gold import CAMPOS, compactar, leer_serie, mensual, semanal, ultimos_anios


CASEN = ("casen", "desigualdad.json")  # silver que escribe python/casen/indicadores.py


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
        *_aportes_inflacion(),
        ("desempleo_dif12m", "Desempleo: cambio en 12 meses",
         "Cuántos puntos subió o bajó la tasa de desempleo respecto del mismo mes del año anterior "
         "(así no se confunde con los cambios propios de cada época del año).",
         "Tasa de desempleo menos la del mismo mes del año anterior", "puntos porcentuales", "M", ["desempleo"],
         lambda s: diferencia_12_meses(s["desempleo"])),
        ("pib_crecimiento", "Crecimiento del PIB",
         "Cuánto creció la economía respecto del mismo trimestre del año anterior.",
         "Variación % del PIB real respecto de 4 trimestres atrás", "%", "T", ["pib_real"],
         lambda s: var_por_rezago(s["pib_real"], 12)),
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
    defs += _comercio_exterior()
    defs += _composicion_pib()
    defs += _empleo_regiones()
    for rid in REGION_IDS:
        nombre = REGION_NOMBRES[rid]
        defs.append((f"pib_reg_{rid}_var12m", f"Crecimiento del PIB regional, {nombre}",
                     f"Cuánto creció la economía de la región de {nombre} respecto del mismo trimestre del año anterior.",
                     f"Variación % de pib_reg_{rid} respecto del mismo trimestre del año anterior", "%", "T",
                     [f"pib_reg_{rid}"], lambda s, rid=rid: var_12_meses(s[f"pib_reg_{rid}"])))
        defs.append((f"pib_per_capita_{rid}", f"PIB per cápita, {nombre}",
                     f"Lo que produce la región de {nombre} por habitante en un año (precios encadenados, referencia 2018).",
                     "Suma de los 4 trimestres del PIB regional real × 10⁹ / población regional del año",
                     "pesos por habitante", "A", [f"pib_reg_{rid}", f"pob_reg_{rid}"],
                     lambda s, rid=rid: per_capita_anual(s[f"pib_reg_{rid}"], s[f"pob_reg_{rid}"])))
    return defs


# Partes del IPC: id del indicador -> (nombre, serie de origen).
PARTES_IPC = {
    "inflacion_aporte_alimentos": ("alimentos volátiles", "ipc_alimentos_volatiles"),
    "inflacion_aporte_energia": ("energía", "ipc_energia"),
    "inflacion_aporte_otros_volatiles": ("otros volátiles", "ipc_resto_volatiles"),
    "inflacion_aporte_bienes": ("bienes sin volátiles", "ipc_bienes"),
    "inflacion_aporte_servicios": ("servicios sin volátiles", "ipc_servicios"),
}


def _aportes_inflacion():
    """Cuántos puntos de la inflación anual aporta cada una de las cinco partes del IPC."""
    partes = [serie for _, serie in PARTES_IPC.values()]
    canastas = cargar("expedientes")["canastas_ipc"]
    return [(ident, f"Aporte a la inflación: {nombre}",
             f"Cuántos puntos de la inflación en 12 meses se deben a {nombre}. Los cinco aportes suman la inflación.",
             f"Suma de 12 meses de lo que {serie} movió el IPC (con su peso en la canasta vigente, despejado de los "
             "índices) / IPC de 12 meses atrás × 100", "puntos porcentuales", "M", ["ipc_general", *partes],
             lambda s, serie=serie: aportes_inflacion(s["ipc_general"], {p: s[p] for p in partes}, canastas)[serie])
            for ident, (nombre, serie) in PARTES_IPC.items()]


MILLONES_USD = "millones de dólares"


def _comercio_exterior():
    """Exportaciones e importaciones de bienes del año móvil, su variación y la balanza comercial (FOB con FOB)."""
    defs = []
    for clave, nombre in (("expo_total", "Exportaciones de bienes"), ("impo_total_fob", "Importaciones de bienes")):
        ident = "exportaciones_bienes" if clave.startswith("expo") else "importaciones_bienes"
        defs.append((f"{ident}_12m", f"{nombre}: últimos 12 meses",
                     f"{nombre} sumadas en los 12 meses terminados en cada mes, en dólares FOB.",
                     f"Suma de {clave} en los últimos 12 meses", MILLONES_USD, "M", [clave],
                     lambda s, clave=clave: suma_movil(s[clave])))
        defs.append((f"{ident}_var12m", f"{nombre}: variación en 12 meses",
                     f"Cuánto cambiaron las {nombre.lower()} del mes respecto del mismo mes del año anterior, en dólares.",
                     f"Variación % de {clave} respecto del mismo mes del año anterior", "%", "M", [clave],
                     lambda s, clave=clave: var_12_meses(s[clave])))
    defs.append(("balanza_comercial", "Balanza comercial de bienes",
                 "Exportaciones menos importaciones de bienes en el mes, ambas en dólares FOB. Si es positiva, Chile "
                 "vendió al exterior más de lo que compró.",
                 "expo_total − impo_total_fob, en los meses con ambos datos", MILLONES_USD, "M",
                 ["expo_total", "impo_total_fob"], lambda s: diferencia_por_fecha(s["expo_total"], s["impo_total_fob"])))
    defs.append(("balanza_comercial_12m", "Balanza comercial de bienes: últimos 12 meses",
                 "Exportaciones menos importaciones de bienes en los 12 meses terminados en cada mes, en dólares FOB.",
                 "Suma de los últimos 12 meses de expo_total − impo_total_fob", MILLONES_USD, "M",
                 ["expo_total", "impo_total_fob"],
                 lambda s: suma_movil(diferencia_por_fecha(s["expo_total"], s["impo_total_fob"]))))
    return defs


# Componentes del PIB por el lado del gasto (nominales, miles de millones de pesos).
COMPONENTES_PIB = ["consumo_privado", "gasto_gob_nominal", "inversion", "existencias", "exportaciones", "importaciones"]
MILES_DE_MILLONES = "miles de millones de pesos"
# Series que pueden faltar sin impedir el cálculo: sin el gasto de gobierno oficial, se completa
# como residuo de la identidad del PIB (calculos.gasto_de_gobierno), como hacía antes el sitio.
OPCIONALES = {"gasto_gob_nominal"}


def _inversion_total(s):
    return suma_por_fecha(s["inversion"], s["existencias"])


def _gasto_gobierno(s):
    return gasto_de_gobierno(s["gasto_gob_nominal"], s["pib_total"], s["consumo_privado"], _inversion_total(s),
                             s["exportaciones"], s["importaciones"])


def _composicion_pib():
    """Inversión total, gasto de gobierno, peso de cada componente en el PIB y su variación en 12 meses."""
    origen = ["pib_total"] + COMPONENTES_PIB
    # Nombre, cálculo (None: la serie tal cual) y las series de silver que necesita cada nivel.
    niveles = {
        "pib_total": ("PIB nominal", None, ["pib_total"]),
        "consumo_privado": ("Consumo privado", None, ["consumo_privado"]),
        "inversion_total": ("Inversión total (formación bruta de capital fijo + variación de existencias)",
                            _inversion_total, ["inversion", "existencias"]),
        "gasto_gobierno": ("Gasto de gobierno", _gasto_gobierno, origen),
        "exportaciones": ("Exportaciones", None, ["exportaciones"]),
        "importaciones": ("Importaciones", None, ["importaciones"]),
    }
    defs = [
        ("inversion_total", niveles["inversion_total"][0],
         "Lo que se gasta en construcción, maquinaria y equipos, más el cambio en los inventarios de las empresas.",
         "inversion (FBKF) + existencias, en los trimestres con ambos datos", MILES_DE_MILLONES, "T",
         ["inversion", "existencias"], _inversion_total),
        ("gasto_gobierno", "Gasto de gobierno (composición del PIB)",
         "Consumo del gobierno. Es la serie oficial; si falta un trimestre, se completa con lo que queda del "
         "PIB después de restar los otros componentes.",
         "gasto_gob_nominal; si falta: pib_total − consumo_privado − inversión total − exportaciones + importaciones",
         MILES_DE_MILLONES, "T", origen, _gasto_gobierno),
    ]
    for clave, (nombre, calcular, necesita) in niveles.items():
        serie = calcular or (lambda s, clave=clave: s[clave])
        defs.append((f"{clave}_var12m", f"{nombre}: variación nominal en 12 meses",
                     f"Cuánto cambió ({nombre.lower()}) respecto del mismo trimestre del año anterior, en pesos "
                     "corrientes (incluye el alza de precios).",
                     f"Variación % de {clave} respecto del mismo trimestre del año anterior", "%", "T", necesita,
                     lambda s, serie=serie: var_12_meses(serie(s))))
        if clave != "pib_total":
            defs.append((f"peso_pib_{clave}", f"{nombre}: % del PIB",
                         f"Qué parte del PIB nominal del trimestre corresponde a {nombre.lower()}.",
                         f"{clave} / pib_total × 100, mismo trimestre", "%", "T",
                         sorted(set(necesita) | {"pib_total"}, key=origen.index),
                         lambda s, serie=serie: porcentaje_de(serie(s), s["pib_total"])))
    return defs


def _empleo_regiones():
    """Empleo del país como suma de las 16 regiones (la sección Regiones usa estos totales)."""
    def total(prefijo):
        return lambda s: suma_por_fecha(*(s[f"{prefijo}_{rid}"] for rid in REGION_IDS))
    ftr = [f"labor_ftr_reg_{rid}" for rid in REGION_IDS]
    ocu = [f"labor_ocu_reg_{rid}" for rid in REGION_IDS]
    return [
        ("fuerza_de_trabajo_regiones", "Fuerza de trabajo, suma de las regiones",
         "Personas que trabajan o buscan trabajo en todo el país, sumando las 16 regiones (trimestre móvil).",
         "Suma de labor_ftr_reg de las 16 regiones, en los meses con dato en todas", "miles de personas", "M", ftr,
         total("labor_ftr_reg")),
        ("ocupados_regiones", "Ocupados, suma de las regiones",
         "Personas con empleo en todo el país, sumando las 16 regiones (trimestre móvil).",
         "Suma de labor_ocu_reg de las 16 regiones, en los meses con dato en todas", "miles de personas", "M", ocu,
         total("labor_ocu_reg")),
        ("desempleo_regiones", "Tasa de desempleo, suma de las regiones",
         "Porcentaje de la fuerza de trabajo del país que busca empleo y no lo encuentra, calculado con la suma "
         "de las 16 regiones (trimestre móvil).",
         "(1 − ocupados_regiones / fuerza_de_trabajo_regiones) × 100", "%", "M", ftr + ocu,
         lambda s: tasa_desocupacion(total("labor_ftr_reg")(s), total("labor_ocu_reg")(s))),
    ]


def _serie_silver(clave):
    """Datos de una serie de silver: Banco Central, mercados de EE.UU. o DIPRES (None si no está)."""
    for fuente in ("bcch", "mercados_eeuu", "dipres"):
        contenido = silver.leer(fuente, f"{clave}.json")
        if contenido:
            return contenido["datos"]
    return None


def falta_silver(*claves):
    """True (y lo dice) si falta alguna de estas series: el archivo que las usa no se rehace a medias, se conserva."""
    faltan = [clave for clave in claves if _serie_silver(clave) is None]
    if faltan:
        print(f"   falta silver de {', '.join(faltan)}")
    return bool(faltan)


def construir_indicadores():
    """Escribe series/<id>.json y devuelve los metadatos de los que se pudieron calcular."""
    metadatos = []
    for ident, nombre, descripcion, formula, unidad, frecuencia, origen, calculo in _definiciones():
        series = {clave: _serie_silver(clave) for clave in origen}
        # Una serie opcional que falta cuenta como vacía (el cálculo tiene cómo completarla).
        series |= {clave: [] for clave in OPCIONALES if clave in series and series[clave] is None}
        if any(datos is None for datos in series.values()):
            faltan = ", ".join(k for k, v in series.items() if v is None)
            # Sin todas sus series no se recalcula. Si ya existía, se mantienen juntos el archivo anterior
            # y su entrada en el catálogo (el sitio y el chat siguen viendo lo mismo); si no, no se publica.
            anterior = leer_json(gold.ruta(ident))
            if anterior:
                # "conservado" avisa en el catálogo que este indicador no se actualizó en esta corrida.
                metadatos.append({k: v for k, v in anterior.items() if k not in CAMPOS}
                                 | {"archivo": f"series/{ident}.json", "conservado": True,
                                    "faltan": faltan.split(", ")})
                print(f"   {ident}: falta silver de {faltan}; se mantiene la versión anterior")
            else:
                print(f"   {ident}: falta silver de {faltan}")
            continue
        variacion = "diferencia" if unidad in ("%", "puntos porcentuales") else "porcentual"
        meta = {"id": ident, "nombre": nombre, "descripcion": descripcion, "formula": formula, "unidad": unidad,
                "frecuencia": frecuencia, "tipo_variacion": variacion, "series_origen": origen,
                "archivo": f"series/{ident}.json"}
        escribir_json(gold.ruta(ident),
                      {k: v for k, v in meta.items() if k != "archivo"} | compactar(calculo(series)))
        metadatos.append(meta)
    return metadatos


# --- Series y paquetes -----------------------------------------------------------------------------

def escribir_series(catalogo_series):
    """Escribe series/<clave>.json con cada serie del catálogo que tenga datos en silver."""
    for entrada in catalogo_series:
        contenido = silver.leer(*entrada["archivo"].split("/", 1)) if entrada["tipo"] == "serie" else None
        if contenido and entrada["hasta"]:
            escribir_json(gold.ruta(entrada["clave"]), {"clave": entrada["clave"], **compactar(contenido["datos"])})


def definicion_paquetes():
    """{nombre: bloques} de config/paquetes.yaml, con las plantillas {region} ya repetidas por región."""
    paquetes = {}
    for nombre, bloques in cargar("paquetes").items():
        for region in REGION_IDS if "{region}" in nombre else [""]:
            paquetes[nombre.replace("{region}", region)] = [
                {**bloque, "series": [patron.replace("{region}", region) for patron in bloque["series"]]} for bloque in bloques]
    return paquetes


def escribir_paquetes():
    """Escribe paquetes/<nombre>.json: {clave: serie compacta} con lo que muestra cada sección del sitio."""
    claves = sorted(ruta.stem for ruta in _gold("series").glob("*.json"))
    paquetes = definicion_paquetes()
    for nombre, bloques in paquetes.items():
        paquete = {}
        for bloque in bloques:
            for clave in (c for c in claves if any(fnmatch(c, patron) for patron in bloque["series"])):
                datos = leer_serie(clave)["datos"]
                if "anios" in bloque:
                    datos = ultimos_anios(datos, bloque["anios"])
                if "dias_completos" in bloque:
                    datos = semanal(datos, bloque["dias_completos"])
                if bloque.get("mensual"):
                    datos = mensual(datos)
                paquete[clave] = compactar(datos)
        escribir_json(_gold(f"paquetes/{nombre}.json"), paquete)
    return len(paquetes)


def gold_expedientes():
    """Los expedientes del asistente (config/expedientes.yaml) con el resumen de cada año de su indicador."""
    config = cargar("expedientes")
    return {"otros_paises": config["otros_paises"], "indicadores": {
        clave: {**expediente, "anios": resumen_por_anio(leer_serie(clave)["datos"])}
        for clave, expediente in config["indicadores"].items() if gold.ruta(clave).exists()}}


def borrar_retiradas(vigentes):
    """Borra de series/ las que ya no están en la configuración (se renombraron o se sacaron)."""
    for ruta in _gold("series").glob("*.json"):
        if ruta.stem not in vigentes:
            ruta.unlink()
            print(f"series/{ruta.name}: borrada, ya no está en la configuración")


# --- Datos de cada sección del sitio ---------------------------------------------------------------

def gold_dipres():
    """Finanzas públicas: montos mensuales y, por partida y período, monto, % del PIB y variación real."""
    partidas = import_dipres.formato_sitio()
    if not partidas:
        return None
    if falta_silver("ipc_general", "pib_total"):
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


def gold_desigualdad():
    """Desigualdad del ingreso (CASEN): por tipo de ingreso, Gini e índices por año, participación de cada
    decil y cuánto baja el Gini con los subsidios. Lo calcula python/casen/indicadores.py (silver)."""
    tabla = silver.leer(*CASEN)
    if not tabla:
        return None
    anios = sorted({r["anio"] for r in tabla["registros"]})
    valores = {(r["indicador"], r["ingreso"], r["anio"], r["decil"]): r["valor"] for r in tabla["registros"]}
    ingresos = list(dict.fromkeys(r["ingreso"] for r in tabla["registros"]))
    indicadores = {}
    for indicador in ("gini", "indice_10_10", "indice_20_20", "indice_10_40"):
        indicadores[indicador] = {ingreso: [valores.get((indicador, ingreso, anio, None)) for anio in anios]
                                  for ingreso in ingresos if (indicador, ingreso, anios[0], None) in valores}
    participacion = {ingreso: {str(anio): [valores.get(("participacion", ingreso, anio, decil)) for decil in range(1, 11)]
                               for anio in anios} for ingreso in ingresos}
    return {
        "fuente": tabla.get("fuente"),
        "nota": tabla.get("nota"),
        "anios": anios,
        "ingresos": ingresos,
        "indicadores": indicadores,
        "participacion": participacion,
        "reduccion_gini_subsidios": [reduccion_por_subsidios(a, m) for a, m in
                                     zip(indicadores["gini"]["autonomo"], indicadores["gini"]["monetario"], strict=True)],
    }


BANCO_MUNDIAL = "banco_mundial"
PAIS_PROPIO = "CHL"


def gold_mundo():
    """{nombre de archivo en gold/mundo/: contenido} con los datos del Banco Mundial (silver de
    import_banco_mundial.py): paises.json y un archivo por indicador, con los valores de cada país por año y la
    posición de Chile en el ranking de cada año (entre los países, sin los agregados)."""
    paises = silver.leer(BANCO_MUNDIAL, "paises.json")
    if not paises:
        return {}
    estado = silver.estado(BANCO_MUNDIAL)
    agregados = {r["pais"] for r in paises["registros"] if r["agregado"]}
    salida = {"paises.json": {"fuente": estado.get("fuente"), "checked_at": estado.get("checked_at"),
                              "paises": paises["registros"]}}
    for clave, definicion in cargar("series/banco_mundial")["indicadores"].items():
        tabla = silver.leer(BANCO_MUNDIAL, f"{clave}.json")
        if not tabla or not tabla["registros"]:
            continue
        anios = list(range(min(r["anio"] for r in tabla["registros"]), max(r["anio"] for r in tabla["registros"]) + 1))
        por_pais = {}
        for r in tabla["registros"]:
            por_pais.setdefault(r["pais"], {})[r["anio"]] = r["valor"]
        ranking = []
        for anio in anios:
            posicion = posicion_en_ranking({p: v.get(anio) for p, v in por_pais.items() if p not in agregados},
                                           PAIS_PROPIO)
            if posicion:
                ranking.append({"anio": anio, "posicion": posicion[0], "de": posicion[1]})
        salida[f"{clave}.json"] = {
            "clave": clave, "nombre": definicion["nombre"], "unidad": definicion["unidad"],
            "codigo_fuente": definicion["codigo"], "fuente": estado.get("fuente"), "anios": anios,
            "valores": {pais: [valores.get(anio) for anio in anios] for pais, valores in sorted(por_pais.items())},
            "ranking_chile": ranking,
            "nota_ranking": "Posición de Chile entre los países con dato ese año, de mayor a menor valor (1 = el más "
                            "alto). No cuenta regiones ni grupos.",
        }
    return salida


DECIMALES_COMERCIO = 1  # millones de dólares y porcentajes: un decimal basta y achica el archivo


def _meses(desde, hasta):
    """['2003-01', '2003-02', ..., hasta] (meses como 'YYYY-MM')."""
    anio, mes = map(int, desde.split("-"))
    out = []
    while f"{anio}-{mes:02d}" <= hasta:
        out.append(f"{anio}-{mes:02d}")
        anio, mes = (anio + 1, 1) if mes == 12 else (anio, mes + 1)
    return out


def _en_meses(serie, meses):
    """Serie [{date, value}] como arreglo alineado con `meses` (null en los meses sin dato)."""
    por_mes = {p["date"][:7]: p["value"] for p in validos(serie)}
    return [round(por_mes[m], DECIMALES_COMERCIO) if m in por_mes else None for m in meses]


def _arbol_comercio(claves):
    """{grupo: [{id, label, children}]} con las series de cada grupo anidadas según su padre. Si falta un padre, va
    igual como nodo (sin datos en `series`), para que sus hijos no desaparezcan del árbol."""
    incluidas = set()
    for clave in claves:
        while clave is not None and clave not in incluidas:
            incluidas.add(clave)
            clave = COMERCIO_EXTERIOR[clave]["padre"]
    hijos = {}
    for clave in (c for c in COMERCIO_EXTERIOR if c in incluidas):  # en el orden de la configuración
        hijos.setdefault(COMERCIO_EXTERIOR[clave]["padre"], []).append(clave)

    def nodo(clave):
        out = {"id": clave, "label": COMERCIO_EXTERIOR[clave]["nombre"]}
        if hijos.get(clave):
            out["children"] = [nodo(hijo) for hijo in hijos[clave]]
        return out

    arboles = {}
    for clave in hijos.get(None, []):
        arboles.setdefault(COMERCIO_EXTERIOR[clave]["grupo"], []).append(nodo(clave))
    return arboles


def gold_comercio_exterior():
    """Comercio exterior de bienes (sección Comercio exterior): series mensuales alineadas desde el primer mes con
    dato, su suma de 12 meses y variaciones en 12 meses, la balanza comercial y la participación de cada serie en
    la que la contiene en los últimos 12 meses."""
    datos = {clave: _serie_silver(clave) for clave in COMERCIO_EXTERIOR}
    datos = {clave: serie for clave, serie in datos.items() if validos(serie)}
    if not datos:
        return None
    fechas = sorted(p["date"][:7] for serie in datos.values() for p in validos(serie))
    meses = _meses(fechas[0], fechas[-1])
    sumas = {clave: suma_movil(serie) for clave, serie in datos.items()}
    series, participacion = {}, {}
    for clave, serie in datos.items():
        series[clave] = {"values": _en_meses(serie, meses), "sum_12m": _en_meses(sumas[clave], meses),
                         "var_12m": _en_meses(var_12_meses(serie), meses),
                         "var_12m_sum": _en_meses(var_12_meses(sumas[clave]), meses)}
        # Participación en el último mes del archivo; sin dato de la serie o de su padre ese mes, no se publica.
        padre = COMERCIO_EXTERIOR[clave]["padre"]
        ultimo = [p for p in sumas[clave] if p["date"][:7] == meses[-1]]
        if padre in sumas and ultimo:
            share = porcentaje_de(ultimo, sumas[padre])
            if share:
                participacion[clave] = round(share[0]["value"], DECIMALES_COMERCIO)
    # Fecha propia: la sincronización puede conservar este grupo mientras actualiza las demás series.
    estado = silver.estado("bcch")
    payload = {"last_update": estado.get("comercio_exterior_actualizado", estado.get("actualizado")),
               "start": meses[0], "last_period": meses[-1],
               "units": {clave: SERIES_CATALOGO[clave]["unidad"] for clave in datos},
               "tree": _arbol_comercio(datos), "series": series, "share_12m": participacion}
    if "expo_total" in datos and "impo_total_fob" in datos:
        balanza = diferencia_por_fecha(datos["expo_total"], datos["impo_total_fob"])
        payload["trade_balance"] = {"values": _en_meses(balanza, meses), "sum_12m": _en_meses(suma_movil(balanza), meses)}
    return payload


# Series que el resumen trae enteras, porque la sección las dibuja al abrirse. Las demás se piden al elegirlas.
COMERCIO_EN_RESUMEN = ("expo_total", "impo_total_fob", "expo_cobre")


def gold_comercio_resumen():
    """Lo que la sección Comercio exterior muestra al abrirse, sin bajar las 166 series: el último dato de cada una, su
    peso en el total de su grupo, y la historia de los totales, de la balanza y del cobre frente al resto."""
    completo = gold_comercio_exterior()
    if completo is None:
        return None
    series, mes = completo["series"], completo["last_period"]
    meses = _meses(completo["start"], mes)

    def puntos(valores):
        return [{"date": f"{m}-01", "value": v} for m, v in zip(meses, valores, strict=True)]

    def ultimos(nodo, total):
        campos = {campo: valores[-1] for campo, valores in series.get(nodo["id"], {}).items()}
        suma = [{"date": mes, "value": campos.get("sum_12m")}]
        total = total or suma  # la raíz es el total: pesa 100 %
        peso = porcentaje_de(suma, total)
        salida = {nodo["id"]: {**campos, "share_total": round(peso[0]["value"], DECIMALES_COMERCIO) if peso else None}}
        for hijo in nodo.get("children", []):
            salida.update(ultimos(hijo, total))
        return salida

    arbol = {grupo: completo["tree"].get(grupo, []) for grupo in ("exportaciones", "importaciones")}
    resumen = {"last_update": completo["last_update"], "start": completo["start"], "last_period": mes, "tree": arbol,
               "stats": {k: v for raices in arbol.values() for raiz in raices for k, v in ultimos(raiz, None).items()},
               "series": {clave: series[clave] for clave in COMERCIO_EN_RESUMEN if clave in series}}
    if "trade_balance" in completo:
        resumen["series"]["balanza"] = completo["trade_balance"]
    if "expo_total" in series and "expo_cobre" in series:
        total, cobre = (puntos(series[clave]["sum_12m"]) for clave in ("expo_total", "expo_cobre"))
        resumen["series"]["expo_sin_cobre"] = {"sum_12m": _en_meses(diferencia_por_fecha(total, cobre), meses)}
        resumen["series"]["peso_cobre"] = {"sum_12m": _en_meses(porcentaje_de(cobre, total), meses)}
    return resumen


def gold_fuentes(catalogo_series):
    fechas = revisar_fuentes.fechas_revision()
    return {"maximo_dias_sin_revisar": revisar_fuentes.MAXIMO_DIAS,
            "fuentes": [{"fuente": fuente, "nombre": revisar_fuentes.NOMBRES[fuente], "revisada": fecha}
                        for fuente, fecha in fechas.items()],
            "ultimo_dato": {entrada["clave"]: entrada["hasta"] for entrada in catalogo_series if entrada["hasta"]}}


def gold_per_capita():
    """PIB per cápita del último año móvil: nacional y ranking de regiones."""
    # Sin una región, el ranking y el promedio serían otros.
    if falta_silver("pib_real", "pob_total", *(f"{serie}_{rid}" for rid in REGION_IDS for serie in ("pib_reg", "pob_reg"))):
        return None
    nacional = _serie_silver("pib_real"), _serie_silver("pob_total")
    regiones = {rid: (_serie_silver(f"pib_reg_{rid}"), _serie_silver(f"pob_reg_{rid}")) for rid in REGION_IDS}
    filas, promedio = ranking_per_capita({rid: ultimo_per_capita_movil(*datos) for rid, datos in regiones.items()})
    for fila in filas:
        fila["nombre"] = REGION_NOMBRES[fila["region"]]
    return {
        "nota": "Año móvil: suma de los últimos 4 trimestres del PIB real (miles de millones de pesos encadenados, "
                "referencia 2018) × 10⁹ / población del año del último trimestre. Crecimiento: variación real contra "
                "el año móvil terminado un año antes. Promedio regional: PIB sumado de las regiones / población "
                "sumada.",
        "unidad": "pesos por habitante",
        "nacional": ultimo_per_capita_movil(*nacional),
        "regiones": {"promedio": promedio, "filas": filas},
    }


def gold_biblioteca():
    """Una ficha con errores la rechaza el CI; aquí solo se avisa, para no detener los datos del sitio."""
    try:
        return biblioteca.formato_sitio()
    except biblioteca.FichaInvalida as error:
        print(f"Biblioteca: {error}")
        return None


ARCHIVOS_SITIO = {
    "finanzas_publicas.json": (gold_dipres, True),
    "ied_paises.json": (gold_ied, True),
    "proyecciones.json": (gold_proyecciones, False),
    "pib_per_capita.json": (gold_per_capita, False),
    "desigualdad.json": (gold_desigualdad, False),
    "comercio_exterior.json": (gold_comercio_exterior, True),
    "comercio_resumen.json": (gold_comercio_resumen, True),
    "biblioteca.json": (gold_biblioteca, False),
}


def construir_gold():
    todas = catalogo.escribir_catalogo()
    series = [serie for serie in todas if serie["clave"] not in COMERCIO_EXTERIOR]
    escribir_series(series)
    for nombre, (armar, compacto) in ARCHIVOS_SITIO.items():
        datos = armar()
        if datos is None:
            print(f"{nombre}: sin datos para armarlo, se conserva el archivo anterior")
            continue
        cambio = escribir_json(_gold(nombre), datos, compacto)
        print(f"{nombre}: {'actualizado' if cambio else 'sin cambios'}")
    mundo = gold_mundo()
    for nombre, datos in mundo.items():
        escribir_json(_gold(f"mundo/{nombre}"), datos, compacto=nombre != "paises.json")
    print(f"Mundo (Banco Mundial): {len(mundo)} archivos" if mundo else "Mundo: sin silver, se conserva lo anterior")
    indicadores = construir_indicadores()
    print(f"Indicadores: {len(indicadores)}")
    borrar_retiradas({serie["clave"] for serie in series} | {definicion[0] for definicion in _definiciones()})
    print(f"Paquetes: {escribir_paquetes()}")
    escribir_json(_gold("expedientes.json"), gold_expedientes())
    luces = semaforo.construir(leer_serie)
    escribir_json(_gold("semaforo.json"), luces, compacto=False)
    print("Semáforo: " + ", ".join(f"{item['nombre']} {item['color']}" for item in luces["items"]))
    escribir_json(_gold("catalogo.json"), {"series": series, "indicadores": indicadores}, compacto=False)
    print(f"Catálogo: {len(series)} series y {len(indicadores)} indicadores")
    escribir_json(_gold("fuentes.json"), gold_fuentes(
        [*series, *(serie for serie in todas if serie["clave"] == "expo_total")]), compacto=False)  # la fecha que ve Fuentes
    return 0


if __name__ == "__main__":
    sys.exit(construir_gold())
