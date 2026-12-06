"""Catálogo del lago: qué es cada serie de silver, en qué unidad viene y cómo se mide su variación.

Lo usan la IA (para encontrar la serie correcta y explicarla) y quien revise los datos. Escribe
data/silver/catalogo.json; construir_gold.py lo publica en public/data/gold/catalogo.json.

Las series nacionales del Banco Central y las de EE.UU. se describen una por una; las regionales, las
de IED regional, las de expectativas (EEE) y las partidas de la DIPRES, con plantillas.

tipo_variacion dice cómo se compara un dato con otro:
  - "porcentual": niveles e índices (el dólar subió 3%).
  - "diferencia": se resta. Para tasas y porcentajes (el desempleo subió 0,5 puntos, no "5%") y para
    saldos que pueden cambiar de signo (un balance fiscal que pasa de déficit a superávit no tiene
    variación porcentual).

desde/hasta son la primera y la última fecha con dato en silver; null en ambas significa que la serie
está configurada pero la fuente no entrega datos (por ejemplo, minería en regiones sin minería).

Uso: python python/catalogo.py
"""

import sys
from pathlib import Path

from bcch_shared import IED_REGION_GROUPS, PIB_ACTIVITIES, REGIONS, SERIES_CONFIG
from lago import rutas, silver
from lago.archivos import escribir_json

FRECUENCIAS = {"D", "M", "T", "A"}
TIPOS_VARIACION = {"porcentual", "diferencia"}
CAMPOS = ("clave", "fuente", "tipo", "nombre", "descripcion", "categoria", "unidad", "frecuencia",
          "tipo_variacion", "sinonimos", "region", "codigo_fuente", "archivo", "desde", "hasta")

BCCH = "Banco Central de Chile (Base de Datos Estadísticos)"
BCCH_INE = "Banco Central de Chile (Base de Datos Estadísticos), con datos del INE"

# Series nacionales: clave -> (nombre, descripción, categoría, unidad, tipo_variacion, sinónimos, fuente).
NACIONALES = {
    "pib_total": ("PIB nominal", "Valor de todo lo que produce la economía chilena en un trimestre, a precios de ese momento (incluye el efecto de la inflación).",
                  "cuentas_nacionales", "miles de millones de pesos", "porcentual", ["producto interno bruto", "pib a precios corrientes", "tamaño de la economía"], BCCH),
    "pib_real": ("PIB real", "Lo que produce la economía chilena en un trimestre, descontando la inflación (volumen a precios encadenados, referencia 2018). Su variación es el crecimiento económico.",
                 "cuentas_nacionales", "miles de millones de pesos encadenados (referencia 2018)", "porcentual", ["producto interno bruto", "crecimiento", "actividad económica", "producción"], BCCH),
    "consumo_privado": ("Consumo privado", "Gasto de los hogares en bienes y servicios durante el trimestre, a precios corrientes.",
                        "cuentas_nacionales", "miles de millones de pesos", "porcentual", ["consumo de los hogares", "gasto de las familias"], BCCH),
    "gasto_gob_nominal": ("Gasto de gobierno", "Consumo del gobierno en bienes y servicios durante el trimestre (sueldos públicos, compras), a precios corrientes.",
                          "cuentas_nacionales", "miles de millones de pesos", "porcentual", ["consumo de gobierno", "gasto público"], BCCH),
    "inversion": ("Inversión (formación bruta de capital fijo)", "Gasto en máquinas, equipos, construcción y obras durante el trimestre, a precios corrientes.",
                  "cuentas_nacionales", "miles de millones de pesos", "porcentual", ["fbkf", "inversión fija", "formación de capital"], BCCH),
    "existencias": ("Variación de existencias", "Cambio en los inventarios de las empresas durante el trimestre (puede ser negativo), a precios corrientes.",
                    "cuentas_nacionales", "miles de millones de pesos", "diferencia", ["inventarios", "stocks"], BCCH),
    "exportaciones": ("Exportaciones", "Ventas de bienes y servicios chilenos al exterior durante el trimestre, a precios corrientes.",
                      "cuentas_nacionales", "miles de millones de pesos", "porcentual", ["ventas al exterior", "comercio exterior"], BCCH),
    "importaciones": ("Importaciones", "Compras de bienes y servicios al exterior durante el trimestre, a precios corrientes.",
                      "cuentas_nacionales", "miles de millones de pesos", "porcentual", ["compras al exterior", "comercio exterior"], BCCH),
    "ipc_general": ("IPC general", "Índice de precios al consumidor: mide el costo de una canasta de bienes y servicios que compran los hogares. Su variación en 12 meses es la inflación.",
                    "precios", "índice (base 2023 = 100)", "porcentual", ["inflación", "precios", "costo de la vida", "ipc"], BCCH_INE),
    "ipc_core": ("IPC subyacente (sin volátiles)", "IPC sin los productos de precios más volátiles (alimentos y energía): muestra la tendencia de fondo de los precios.",
                 "precios", "índice (base 2023 = 100)", "porcentual", ["inflación subyacente", "ipcsv", "inflación de fondo", "core"], BCCH_INE),
    "ipc_volatile": ("IPC volátil", "IPC de los productos de precios más volátiles: alimentos y energía.",
                     "precios", "índice (base 2023 = 100)", "porcentual", ["inflación volátil", "alimentos y energía"], BCCH_INE),
    "dolar": ("Dólar observado", "Cuántos pesos chilenos cuesta un dólar de EE.UU. (tipo de cambio oficial del Banco Central, diario).",
              "tipo_de_cambio", "pesos por dólar", "porcentual", ["tipo de cambio", "dólar", "usd", "divisa", "peso chileno"], BCCH),
    "tcr": ("Tipo de cambio real", "Índice que compara los precios de Chile con los de sus socios comerciales, en una misma moneda. Si sube, Chile se vuelve relativamente más barato para el mundo.",
            "tipo_de_cambio", "índice (1986 = 100)", "porcentual", ["tcr", "competitividad", "tipo de cambio real multilateral"], BCCH),
    "tcr_5": ("Tipo de cambio real TCR-5", "Tipo de cambio real calculado solo con cinco grandes economías: EE.UU., Japón, Reino Unido, Canadá y la zona euro.",
              "tipo_de_cambio", "índice (1986 = 100)", "porcentual", ["tcr-5", "tipo de cambio real"], BCCH),
    "tc_cny": ("Tipo de cambio yuan", "Cuántos pesos chilenos cuesta un yuan chino.",
               "tipo_de_cambio", "pesos por yuan", "porcentual", ["yuan", "renminbi", "china"], BCCH),
    "tc_eur": ("Tipo de cambio euro", "Cuántos pesos chilenos cuesta un euro.",
               "tipo_de_cambio", "pesos por euro", "porcentual", ["euro", "europa"], BCCH),
    "tc_ars": ("Tipo de cambio peso argentino", "Cuántos pesos chilenos cuesta un peso argentino.",
               "tipo_de_cambio", "pesos chilenos por peso argentino", "porcentual", ["peso argentino", "argentina"], BCCH),
    "tc_jpy": ("Tipo de cambio yen", "Cuántos pesos chilenos cuesta un yen japonés.",
               "tipo_de_cambio", "pesos por yen", "porcentual", ["yen", "japón"], BCCH),
    "cobre": ("Precio del cobre", "Precio internacional del cobre en la Bolsa de Metales de Londres. Es la principal exportación de Chile.",
              "materias_primas", "dólares por libra", "porcentual", ["cobre", "commodity", "materia prima", "bml"], BCCH),
    "petroleo_wti": ("Precio del petróleo WTI", "Precio internacional del barril de petróleo WTI. Afecta el precio de los combustibles en Chile.",
                     "materias_primas", "dólares por barril", "porcentual", ["petróleo", "crudo", "wti", "combustibles"], BCCH),
    "tpm": ("Tasa de política monetaria", "Tasa de interés que fija el Banco Central para controlar la inflación. Si sube, los créditos se encarecen y la economía se enfría.",
            "tasas_de_interes", "% anual", "diferencia", ["tpm", "tasa del banco central", "tasa de interés", "política monetaria"], BCCH),
    "bcp_2": ("Tasa bonos en pesos a 2 años (BCP)", "Rentabilidad anual de los bonos del Banco Central en pesos a 2 años, en el mercado secundario.",
              "tasas_de_interes", "% anual", "diferencia", ["bcp", "bonos en pesos", "tasa nominal"], BCCH),
    "bcp_5": ("Tasa bonos en pesos a 5 años (BCP)", "Rentabilidad anual de los bonos del Banco Central en pesos a 5 años, en el mercado secundario.",
              "tasas_de_interes", "% anual", "diferencia", ["bcp", "bonos en pesos", "tasa nominal"], BCCH),
    "bcp_10": ("Tasa bonos en pesos a 10 años (BCP)", "Rentabilidad anual de los bonos del Banco Central en pesos a 10 años, en el mercado secundario. Referencia de las tasas de largo plazo.",
               "tasas_de_interes", "% anual", "diferencia", ["bcp", "bonos en pesos", "tasa de largo plazo"], BCCH),
    "bcu_5": ("Tasa bonos en UF a 5 años (BCU)", "Rentabilidad anual sobre la inflación de los bonos en UF a 5 años, en el mercado secundario (tasa real).",
              "tasas_de_interes", "% anual sobre la UF", "diferencia", ["bcu", "btu", "bonos en uf", "tasa real"], BCCH),
    "bcu_10": ("Tasa bonos en UF a 10 años (BCU)", "Rentabilidad anual sobre la inflación de los bonos en UF a 10 años, en el mercado secundario (tasa real). Referencia de las tasas hipotecarias.",
               "tasas_de_interes", "% anual sobre la UF", "diferencia", ["bcu", "btu", "bonos en uf", "tasa real", "hipotecario"], BCCH),
    "desempleo": ("Tasa de desempleo", "Porcentaje de la fuerza de trabajo que busca empleo y no lo encuentra (trimestre móvil terminado en el mes).",
                  "mercado_laboral", "% de la fuerza de trabajo", "diferencia", ["desocupación", "cesantía", "paro", "empleo"], BCCH_INE),
    "imacec": ("IMACEC", "Indicador mensual de actividad económica: aproxima el PIB mes a mes. Su variación en 12 meses dice cuánto creció la economía.",
               "actividad", "índice (2018 = 100)", "porcentual", ["actividad económica", "crecimiento mensual", "pib mensual"], BCCH),
    "imacec_bienes": ("IMACEC producción de bienes", "Actividad mensual de los sectores que producen bienes (minería, industria y resto de bienes).",
                      "actividad", "índice (2018 = 100)", "porcentual", ["producción de bienes"], BCCH),
    "imacec_mineria": ("IMACEC minería", "Actividad mensual de la minería.",
                       "actividad", "índice (2018 = 100)", "porcentual", ["minería", "cobre"], BCCH),
    "imacec_industria": ("IMACEC industria", "Actividad mensual de la industria manufacturera.",
                         "actividad", "índice (2018 = 100)", "porcentual", ["industria", "manufactura"], BCCH),
    "imacec_resto_bienes": ("IMACEC resto de bienes", "Actividad mensual del resto de los sectores de bienes (agro, pesca, electricidad, gas, agua y construcción).",
                            "actividad", "índice (2018 = 100)", "porcentual", ["agricultura", "construcción", "electricidad"], BCCH),
    "imacec_comercio": ("IMACEC comercio", "Actividad mensual del comercio.",
                        "actividad", "índice (2018 = 100)", "porcentual", ["comercio", "ventas"], BCCH),
    "imacec_servicios": ("IMACEC servicios", "Actividad mensual de los servicios.",
                         "actividad", "índice (2018 = 100)", "porcentual", ["servicios"], BCCH),
    "imacec_no_minero": ("IMACEC no minero", "Actividad mensual de toda la economía excepto la minería.",
                         "actividad", "índice (2018 = 100)", "porcentual", ["actividad sin minería"], BCCH),
    "pob_total": ("Población total", "Personas que viven en Chile cada año, según el INE. Los años futuros son proyecciones.",
                  "poblacion", "personas", "porcentual", ["habitantes", "población"], BCCH_INE),
    "pob_mujeres": ("Población de mujeres", "Mujeres que viven en Chile cada año, según el INE. Los años futuros son proyecciones.",
                    "poblacion", "personas", "porcentual", ["habitantes", "mujeres"], BCCH_INE),
    "pob_hombres": ("Población de hombres", "Hombres que viven en Chile cada año, según el INE. Los años futuros son proyecciones.",
                    "poblacion", "personas", "porcentual", ["habitantes", "hombres"], BCCH_INE),
}

REGION_NOMBRES = {
    "XV": "Arica y Parinacota", "I": "Tarapacá", "II": "Antofagasta", "III": "Atacama", "IV": "Coquimbo",
    "V": "Valparaíso", "RM": "Metropolitana", "VI": "O'Higgins", "VII": "Maule", "XVI": "Ñuble",
    "VIII": "Biobío", "IX": "La Araucanía", "XIV": "Los Ríos", "X": "Los Lagos", "XI": "Aysén", "XII": "Magallanes",
}
ACTIVIDADES = {
    "bienes": "producción de bienes", "mineria": "minería", "industria": "industria manufacturera",
    "resto": "resto de bienes", "comercio": "comercio", "servicios": "servicios",
}
GRUPOS_IED = {
    "XV_I": "Arica y Parinacota y Tarapacá", "II": "Antofagasta", "III": "Atacama", "IV": "Coquimbo",
    "V": "Valparaíso", "RM": "Metropolitana", "VI": "O'Higgins", "VII": "Maule",
    "XVI_VIII_IX": "Ñuble, Biobío y La Araucanía", "X_XIV_XI_XII": "Los Lagos, Los Ríos, Aysén y Magallanes",
    "no_asignado": "sin región asignada",
}

PIB_REAL = "miles de millones de pesos encadenados (referencia 2018)"


def _regionales():
    """Plantillas de las series regionales: clave -> metadatos."""
    out = {}
    for region in REGIONS:
        rid = region[0]
        nombre = REGION_NOMBRES[rid]
        base = {"region": rid, "fuente": BCCH}
        out[f"pib_reg_{rid}"] = {**base, "nombre": f"PIB regional, {nombre}",
                                 "descripcion": f"Lo que produce la región de {nombre} en un trimestre, descontando la inflación.",
                                 "categoria": "regional", "unidad": PIB_REAL, "tipo_variacion": "porcentual",
                                 "sinonimos": ["pib regional", nombre.lower()]}
        for sufijo, quien in (("", "Personas"), ("_m", "Mujeres"), ("_h", "Hombres")):
            out[f"pob_reg_{rid}{sufijo}"] = {**base, "fuente": BCCH_INE, "nombre": f"Población{' de ' + quien.lower() if sufijo else ''}, {nombre}",
                                             "descripcion": f"{quien} que viven en la región de {nombre} cada año, según el INE. Los años futuros son proyecciones.",
                                             "categoria": "regional", "unidad": "personas", "tipo_variacion": "porcentual",
                                             "sinonimos": ["habitantes", nombre.lower()]}
        out[f"labor_ftr_reg_{rid}"] = {**base, "fuente": BCCH_INE, "nombre": f"Fuerza de trabajo, {nombre}",
                                       "descripcion": f"Personas de la región de {nombre} que trabajan o buscan trabajo (trimestre móvil).",
                                       "categoria": "regional", "unidad": "miles de personas", "tipo_variacion": "porcentual",
                                       "sinonimos": ["fuerza laboral", "población activa", nombre.lower()]}
        out[f"labor_ocu_reg_{rid}"] = {**base, "fuente": BCCH_INE, "nombre": f"Ocupados, {nombre}",
                                       "descripcion": f"Personas con empleo en la región de {nombre} (trimestre móvil).",
                                       "categoria": "regional", "unidad": "miles de personas", "tipo_variacion": "porcentual",
                                       "sinonimos": ["empleo", "ocupación", nombre.lower()]}
        out[f"labor_des_reg_{rid}"] = {**base, "fuente": BCCH_INE, "nombre": f"Tasa de desempleo, {nombre}",
                                       "descripcion": f"Porcentaje de la fuerza de trabajo de la región de {nombre} que busca empleo y no lo encuentra (trimestre móvil).",
                                       "categoria": "regional", "unidad": "% de la fuerza de trabajo", "tipo_variacion": "diferencia",
                                       "sinonimos": ["desocupación", "cesantía", nombre.lower()]}
        for actividad in PIB_ACTIVITIES:
            out[f"pib_reg_{rid}_{actividad}"] = {**base, "nombre": f"PIB de {ACTIVIDADES[actividad]}, {nombre}",
                                                 "descripcion": f"Lo que produce el sector {ACTIVIDADES[actividad]} en la región de {nombre} en un trimestre, descontando la inflación.",
                                                 "categoria": "regional", "unidad": PIB_REAL, "tipo_variacion": "porcentual",
                                                 "sinonimos": [ACTIVIDADES[actividad], nombre.lower()]}
    out["ied_total"] = {"region": None, "fuente": BCCH, "nombre": "Stock de inversión extranjera directa en Chile",
                        "descripcion": "Total acumulado de inversión de empresas extranjeras en Chile al cierre de cada año.",
                        "categoria": "inversion_extranjera", "unidad": "millones de dólares", "tipo_variacion": "porcentual",
                        "sinonimos": ["ied", "inversión extranjera"]}
    for grupo in IED_REGION_GROUPS:
        out[f"ied_reg_{grupo}"] = {"region": grupo, "fuente": BCCH, "nombre": f"Stock de IED, {GRUPOS_IED[grupo]}",
                                   "descripcion": f"Inversión extranjera directa acumulada en {GRUPOS_IED[grupo]} al cierre de cada año (el Banco Central agrupa algunas regiones).",
                                   "categoria": "inversion_extranjera", "unidad": "millones de dólares", "tipo_variacion": "porcentual",
                                   "sinonimos": ["ied", "inversión extranjera", GRUPOS_IED[grupo].lower()]}
    return out


def _entrada_bcch(clave, config, regionales):
    if clave in NACIONALES:
        nombre, descripcion, categoria, unidad, variacion, sinonimos, fuente = NACIONALES[clave]
        meta = {"nombre": nombre, "descripcion": descripcion, "categoria": categoria, "unidad": unidad,
                "tipo_variacion": variacion, "sinonimos": sinonimos, "region": None, "fuente": fuente}
    elif clave in regionales:
        meta = regionales[clave]
    elif clave.startswith("eee_pib_"):
        anio = clave.rsplit("_", 1)[1]
        meta = {"nombre": f"Expectativa de crecimiento del PIB {anio} (EEE)", "region": None, "fuente": BCCH,
                "descripcion": f"Cuánto esperan los economistas que crezca el PIB de Chile en {anio}: mediana de la Encuesta de Expectativas Económicas del Banco Central (una respuesta por encuesta mensual).",
                "categoria": "expectativas", "unidad": "% de crecimiento anual", "tipo_variacion": "diferencia",
                "sinonimos": ["expectativas", "proyección de crecimiento", "eee", "encuesta"]}
    else:
        raise KeyError(f"La serie {clave!r} no tiene descripción en el catálogo")
    return {"clave": clave, "tipo": "serie", **meta, "frecuencia": config["frequency"],
            "codigo_fuente": config["id"], "archivo": f"bcch/{clave}.json"}


TESORO = "Departamento del Tesoro de EE.UU."
EEUU = {
    "ust_1": ("Bono del Tesoro de EE.UU. a 1 año", "Rentabilidad anual de los bonos del gobierno de EE.UU. a 1 año.", "% anual", ["treasury", "bonos de eeuu", "tasa de eeuu"], TESORO),
    "ust_2": ("Bono del Tesoro de EE.UU. a 2 años", "Rentabilidad anual de los bonos del gobierno de EE.UU. a 2 años.", "% anual", ["treasury", "bonos de eeuu"], TESORO),
    "ust_3": ("Bono del Tesoro de EE.UU. a 3 años", "Rentabilidad anual de los bonos del gobierno de EE.UU. a 3 años.", "% anual", ["treasury", "bonos de eeuu"], TESORO),
    "ust_5": ("Bono del Tesoro de EE.UU. a 5 años", "Rentabilidad anual de los bonos del gobierno de EE.UU. a 5 años.", "% anual", ["treasury", "bonos de eeuu"], TESORO),
    "ust_10": ("Bono del Tesoro de EE.UU. a 10 años", "Rentabilidad anual de los bonos del gobierno de EE.UU. a 10 años: la tasa de referencia del mundo.", "% anual", ["treasury", "bono a 10 años", "tasa larga de eeuu"], TESORO),
    "tips_5": ("Bono indexado (TIPS) a 5 años", "Rentabilidad anual sobre la inflación de los bonos de EE.UU. a 5 años protegidos contra la inflación (tasa real).", "% anual sobre la inflación", ["tips", "tasa real de eeuu"], TESORO),
    "tips_10": ("Bono indexado (TIPS) a 10 años", "Rentabilidad anual sobre la inflación de los bonos de EE.UU. a 10 años protegidos contra la inflación (tasa real).", "% anual sobre la inflación", ["tips", "tasa real de eeuu"], TESORO),
    "effr": ("Tasa efectiva de fondos federales", "Tasa a la que se prestan los bancos de EE.UU. de un día para otro; la Fed la mantiene dentro de su rango meta.", "% anual", ["fed", "tasa de la fed", "fed funds", "effr"], "Fed de Nueva York"),
    "fed_low": ("Rango meta de la Fed (piso)", "Límite inferior del rango que fija la Reserva Federal para su tasa de política.", "% anual", ["fed", "tasa de la fed", "rango meta"], "Fed de Nueva York"),
    "fed_high": ("Rango meta de la Fed (techo)", "Límite superior del rango que fija la Reserva Federal para su tasa de política.", "% anual", ["fed", "tasa de la fed", "rango meta"], "Fed de Nueva York"),
    "dolar_global": ("Índice amplio del dólar", "Valor del dólar frente a una canasta amplia de monedas de los socios comerciales de EE.UU. (Reserva Federal). Si sube, el dólar se fortalece en el mundo. Parecido al DXY, que usa solo seis monedas.", "índice (enero 2006 = 100)", ["dxy", "dólar global", "fortaleza del dólar"], "FRED, Fed de St. Louis"),
    "vix": ("VIX", "Índice de volatilidad esperada de la bolsa de EE.UU.: mide el nerviosismo de los mercados.", "índice", ["volatilidad", "miedo", "riesgo"], "FRED, Fed de St. Louis (Cboe)"),
}


def _entradas_eeuu(claves):
    out = []
    for clave in claves:
        nombre, descripcion, unidad, sinonimos, fuente = EEUU[clave]
        es_tasa = unidad.startswith("%")
        out.append({"clave": clave, "tipo": "serie", "fuente": fuente, "nombre": nombre, "descripcion": descripcion,
                    "categoria": "mercados_eeuu", "unidad": unidad, "frecuencia": "D",
                    "tipo_variacion": "diferencia" if es_tasa else "porcentual", "sinonimos": sinonimos, "region": None,
                    "codigo_fuente": clave, "archivo": f"mercados_eeuu/{clave}.json"})
    return out


# Partidas de la DIPRES que son saldos (ingresos − gastos) y pueden cambiar de signo.
DIPRES_SALDOS = {"balance", "resultado_operativo"}


def _entradas_dipres(partidas):
    """Una serie por partida, desde la tabla de partidas de silver (dipres/partidas.json)."""
    if not partidas:
        return []
    nombres = {p["id"]: p["nombre"] for p in partidas["registros"]}
    out = []
    for partida in partidas["registros"]:
        dentro = f", parte de «{nombres[partida['padre']]}»" if partida["padre"] else ""
        out.append({"clave": f"dipres_{partida['id']}", "tipo": "serie", "fuente": partidas.get("fuente"),
                    "nombre": partida["nombre"],
                    "descripcion": f"{partida['nombre']}{dentro}: monto mensual del Gobierno Central Total.",
                    "categoria": "finanzas_publicas", "unidad": partidas.get("unidad", "millones de pesos"),
                    "frecuencia": "M",
                    "tipo_variacion": "diferencia" if partida["id"] in DIPRES_SALDOS else "porcentual",
                    "sinonimos": ["finanzas públicas", "presupuesto", "fisco"], "region": None,
                    "codigo_fuente": partida["id"], "archivo": f"dipres/dipres_{partida['id']}.json"})
    return out


TABLAS = [
    {"clave": "ied_paises", "tipo": "tabla", "fuente": BCCH, "nombre": "Inversión extranjera directa por país y sector",
     "descripcion": "Flujos y stock anual de inversión directa hacia Chile y desde Chile, por continente, país y sector económico.",
     "categoria": "inversion_extranjera", "unidad": "millones de dólares", "frecuencia": "A", "tipo_variacion": "porcentual",
     "sinonimos": ["ied", "inversión extranjera", "países inversionistas"], "region": None,
     "codigo_fuente": "IED_pais_sector_region.xlsx", "archivo": "ied_paises/ied.json"},
    {"clave": "proyecciones_ipom", "tipo": "tabla", "fuente": "Banco Central de Chile (Informe de Política Monetaria)",
     "nombre": "Proyecciones de crecimiento del PIB del Banco Central (IPoM)",
     "descripcion": "Rango de crecimiento del PIB que proyecta el Banco Central para cada año, en cada Informe de Política Monetaria.",
     "categoria": "expectativas", "unidad": "% de crecimiento anual [mínimo, máximo]", "frecuencia": "T", "tipo_variacion": "diferencia",
     "sinonimos": ["ipom", "proyección", "crecimiento esperado"], "region": None,
     "codigo_fuente": "Proyecciones IPoM (Excel)", "archivo": "proyecciones/ipom.json"},
    {"clave": "proyecciones_fmi", "tipo": "tabla", "fuente": "FMI (World Economic Outlook)",
     "nombre": "Proyecciones de crecimiento del PIB de Chile del FMI",
     "descripcion": "Crecimiento del PIB de Chile que proyecta el FMI para cada año, en cada edición del World Economic Outlook.",
     "categoria": "expectativas", "unidad": "% de crecimiento anual", "frecuencia": "T", "tipo_variacion": "diferencia",
     "sinonimos": ["fmi", "weo", "proyección", "crecimiento esperado"], "region": None,
     "codigo_fuente": "IMF.RES WEO CHL.NGDP_RPCH.A", "archivo": "proyecciones/fmi.json"},
]


def _rango(datos):
    fechas = [punto["date"] for punto in datos or [] if punto.get("value") is not None]
    return (fechas[0], fechas[-1]) if fechas else (None, None)


def _rango_de_archivo(archivo):
    """(desde, hasta) del archivo de silver: fechas con dato de una serie, o años/ediciones de una tabla."""
    fuente, nombre = archivo.split("/", 1)
    contenido = silver.leer(fuente, nombre)
    if contenido is None:
        return None, None
    if "registros" in contenido:
        fechas = sorted(r["fecha_edicion"] if "fecha_edicion" in r else f"{r['anio']}-01-01"
                        for r in contenido["registros"])
        return (fechas[0], fechas[-1]) if fechas else (None, None)
    return _rango(contenido.get("datos"))


def construir_catalogo():
    """Catálogo completo (lista de entradas con CAMPOS) a partir del registro de series y de silver."""
    regionales = _regionales()
    entradas = [_entrada_bcch(clave, config, regionales) for clave, config in SERIES_CONFIG.items()]
    entradas += _entradas_eeuu(EEUU)
    entradas += _entradas_dipres(silver.leer("dipres", "partidas.json"))
    entradas += [dict(tabla) for tabla in TABLAS]
    for entrada in entradas:
        entrada["desde"], entrada["hasta"] = _rango_de_archivo(entrada["archivo"])
    return [{campo: entrada.get(campo) for campo in CAMPOS} for entrada in entradas]


def escribir_catalogo():
    catalogo = construir_catalogo()
    escribir_json(Path(rutas.SILVER) / "catalogo.json", {"series": catalogo}, compacto=False)
    return catalogo


def main():
    print(f"Catálogo: {len(escribir_catalogo())} entradas en data/silver/catalogo.json")
    return 0


if __name__ == "__main__":
    sys.exit(main())
