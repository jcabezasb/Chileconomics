"""Cálculos de la capa gold: funciones puras (reciben datos, devuelven datos, no leen archivos).

Son los criterios con que el sitio y el chatbot calculan variaciones, ratios y diferenciales, en un
solo lugar. Las series son listas [{"date": "YYYY-MM-DD", "value": número}] ordenadas por fecha.
Cada función tiene pruebas en python/tests/test_calculos.py.
"""

import math
from datetime import date, timedelta

import numpy as np

DECIMALES = 6


def validos(datos):
    """Puntos con valor numérico (se descartan los null)."""
    return [{"date": p["date"], "value": float(v)} for p in datos or []
            if type(v := p.get("value")) in (int, float) and math.isfinite(v)]  # type(), para dejar fuera a los bool


def _redondear(serie):
    return [{"date": p["date"], "value": round(p["value"], DECIMALES)} for p in serie]


# --- Variaciones -----------------------------------------------------------------------------------

def var_por_rezago(datos, meses):
    """Variación % respecto de `meses` meses atrás (12: un año, también en las trimestrales; 1: el mes anterior).

    Se busca la fecha, no la posición: si falta el dato de comparación, ese mes queda sin variación (con la posición, un
    mes faltante haría comparar con 13 meses atrás). Tampoco hay variación desde una base cero o negativa.
    """
    puntos = validos(datos)
    por_mes = {_numero_de_mes(p["date"]): p["value"] for p in puntos}
    out = []
    for p in puntos:
        anterior = por_mes.get(_numero_de_mes(p["date"]) - meses)
        if anterior is not None and anterior > 0:
            out.append({"date": p["date"], "value": (p["value"] - anterior) / anterior * 100})
    return _redondear(out)


def es_diaria(puntos):
    """Diaria si alguna de las primeras 24 fechas no cae el día 1 (las mensuales vienen con día 01)."""
    return any(not p["date"].endswith("-01") for p in puntos[:24])


def _un_anio_antes(fecha):
    """Misma fecha un año antes; el 29 de febrero pasa al 28."""
    d = date.fromisoformat(fecha)
    try:
        return d.replace(year=d.year - 1)
    except ValueError:
        return d.replace(year=d.year - 1, day=28)


def var_12_meses(datos):
    """Variación % en 12 meses según la fecha (no la posición).

    Mensual: contra el mismo mes del año anterior. Diaria: contra el mismo día del año anterior o, si
    ese día no hubo dato (fin de semana, feriado), el más cercano hasta 7 días antes. Desde una base cero o
    negativa no hay variación (el WTI cerró en −37 dólares el 20 de abril de 2020).
    """
    puntos = validos(datos)
    if not es_diaria(puntos):
        return var_por_rezago(puntos, 12)
    out = []
    por_dia = {p["date"]: p["value"] for p in puntos}
    for p in puntos:
        objetivo = _un_anio_antes(p["date"])
        anterior = next((por_dia[k] for k in ((objetivo - timedelta(days=atras)).isoformat() for atras in range(8))
                         if k in por_dia), None)
        if anterior is not None and anterior > 0:
            out.append({"date": p["date"], "value": (p["value"] - anterior) / anterior * 100})
    return _redondear(out)


def diferencia_12_meses(datos):
    """Cambio en 12 meses en puntos (valor − valor del mismo mes del año anterior). Para tasas como el
    desempleo, donde la variación porcentual confunde: de 8% a 9% es +1 punto, no +12,5%."""
    puntos = validos(datos)
    por_mes = {p["date"][:7]: p["value"] for p in puntos}
    out = []
    for p in puntos:
        anterior = por_mes.get(f"{int(p['date'][:4]) - 1}-{p['date'][5:7]}")
        if anterior is not None:
            out.append({"date": p["date"], "value": p["value"] - anterior})
    return _redondear(out)


def diferencia_por_fecha(a, b):
    """a − b en las fechas que tienen ambas series (por ejemplo, tasa de Chile menos la de EE.UU.)."""
    otra = {p["date"]: p["value"] for p in validos(b)}
    return _redondear([{"date": p["date"], "value": p["value"] - otra[p["date"]]}
                       for p in validos(a) if p["date"] in otra])


# --- Aportes a la inflación ------------------------------------------------------------------------

def pesos_canasta(general, partes, desde, hasta):
    """Peso de cada parte del IPC en una canasta (de `desde`, el mes base, a `hasta`; meses AAAA-MM).

    Mientras dura una canasta, el IPC es el promedio ponderado de sus partes, así que los pesos se despejan de los
    propios índices (mínimos cuadrados), sin escribirlos a mano. `general` y cada parte son {mes: índice}.
    """
    meses = [mes for mes in sorted(general) if desde <= mes <= hasta and all(mes in parte for parte in partes)]
    x = np.array([[parte[mes] / parte[meses[0]] for parte in partes] for mes in meses])
    y = np.array([general[mes] / general[meses[0]] for mes in meses])
    return [float(peso) for peso in np.linalg.lstsq(x, y, rcond=None)[0]]


def _numero_de_mes(mes):
    return int(mes[:4]) * 12 + int(mes[5:7])


def aportes_inflacion(general, partes, canastas):
    """Cuántos puntos de la inflación en 12 meses aporta cada parte del IPC: {clave: serie}.

    Cada mes, lo que sube una parte se pasa a puntos del IPC general con su peso en la canasta vigente. El aporte es
    la suma de esos puntos en 12 meses sobre el IPC de hace 12 meses: los aportes suman la inflación (salvo décimas
    de redondeo). `partes` es {clave: serie}; `canastas`, los meses base (AAAA-MM), del más antiguo al más nuevo.
    """
    total = {p["date"][:7]: p["value"] for p in validos(general)}
    indices = {clave: {p["date"][:7]: p["value"] for p in validos(serie)} for clave, serie in partes.items()}
    meses = [mes for mes in sorted(total) if all(mes in indice for indice in indices.values())]
    puntos = {clave: {} for clave in partes}
    for desde, hasta in zip(canastas, [*canastas[1:], "9999-12"], strict=True):
        tramo = [mes for mes in meses if desde <= mes <= hasta]
        # Con pocos meses la canasta nueva todavía no permite despejar los pesos: esos meses quedan sin aporte.
        if len(tramo) <= len(partes) + 1:
            continue
        pesos = pesos_canasta(total, list(indices.values()), desde, hasta)
        for (clave, indice), peso in zip(indices.items(), pesos, strict=True):
            escala = peso * total[tramo[0]] / indice[tramo[0]]
            for antes, mes in zip(tramo, tramo[1:], strict=False):
                puntos[clave][mes] = escala * (indice[mes] - indice[antes])
    # Doce meses de verdad, no doce observaciones: si a una parte le falta un mes, las ventanas que lo cruzan no se publican.
    ventanas = [(mes, meses[i - 12], meses[i - 11:i + 1]) for i, mes in enumerate(meses)
                if i >= 12 and _numero_de_mes(mes) - _numero_de_mes(meses[i - 12]) == 12]
    return {clave: _redondear([{"date": f"{mes}-01", "value": sum(por_mes[m] for m in ventana) / total[base] * 100}
                               for mes, base, ventana in ventanas if all(m in por_mes for m in ventana)])
            for clave, por_mes in puntos.items()}


# --- Resumen por año -------------------------------------------------------------------------------

def resumen_por_anio(datos):
    """{año: {cierre, promedio, minimo, maximo y sus fechas}}: lo que más se pregunta de cada año, ya calculado."""
    por_anio = {}
    for punto in validos(datos):
        por_anio.setdefault(punto["date"][:4], []).append(punto)
    out = {}
    for anio, puntos in por_anio.items():
        menor, mayor = min(puntos, key=lambda p: p["value"]), max(puntos, key=lambda p: p["value"])
        out[anio] = {
            "cierre": round(puntos[-1]["value"], 4), "fecha_cierre": puntos[-1]["date"],
            "promedio": round(sum(p["value"] for p in puntos) / len(puntos), 4),
            "minimo": round(menor["value"], 4), "fecha_minimo": menor["date"],
            "maximo": round(mayor["value"], 4), "fecha_maximo": mayor["date"],
        }
    return out


# --- Per cápita ------------------------------------------------------------------------------------

def per_capita_anual(pib_trimestral, poblacion):
    """PIB por habitante de cada año completo: suma de los 4 trimestres (miles de millones) × 10⁹ / población.

    Resultado en pesos por habitante. Un año sin sus 4 trimestres o sin población no se calcula.
    """
    personas = {p["date"][:4]: p["value"] for p in validos(poblacion) if p["value"] > 0}
    por_anio = {}
    for punto in validos(pib_trimestral):
        anio = punto["date"][:4]
        suma, cuenta = por_anio.get(anio, (0.0, 0))
        por_anio[anio] = (suma + punto["value"], cuenta + 1)
    return _redondear([
        {"date": f"{anio}-01-01", "value": suma * 1e9 / personas[anio]}
        for anio, (suma, cuenta) in sorted(por_anio.items())
        if cuenta == 4 and anio in personas
    ])


# --- Finanzas públicas -----------------------------------------------------------------------------
# Montos mensuales de la DIPRES en millones de pesos, como {'YYYY-MM': valor}. Se suman por período
# (un año cerrado, o el año en curso acumulado hasta el último mes publicado).

def periodos_fiscales(primer_anio, ultimo_anio, ultimo_mes):
    """Períodos a informar: el año en curso acumulado (si no está completo) y los años cerrados, del
    más nuevo al más antiguo. [{"id", "year", "months", "partial"}]."""
    periodos = []
    if ultimo_mes < 12:
        periodos.append({"id": f"{ultimo_anio}-ytd", "year": ultimo_anio, "months": ultimo_mes, "partial": True})
    desde = ultimo_anio - 1 if ultimo_mes < 12 else ultimo_anio
    periodos += [{"id": str(anio), "year": anio, "months": 12, "partial": False}
                 for anio in range(desde, primer_anio - 1, -1)]
    return periodos


def suma_periodo(por_mes, anio, meses, transformar=None):
    """Suma de los meses 1..meses del año. None si falta algún mes."""
    total = 0
    for mes in range(1, meses + 1):
        clave = f"{anio}-{mes:02d}"
        valor = por_mes.get(clave)
        if valor is None:
            return None
        valor = transformar(valor, clave) if transformar else valor
        if valor is None:
            return None
        total += valor
    return total


def pib_periodo(pib_trimestral, anio, meses):
    """PIB nominal (millones de pesos) de los mismos trimestres del período. pib_trimestral:
    {'YYYY-T1': valor en millones}. None si el período no son trimestres completos o falta uno."""
    if meses % 3:
        return None
    valores = [pib_trimestral.get(f"{anio}-T{t}") for t in range(1, meses // 3 + 1)]
    return None if any(v is None for v in valores) else sum(valores)


def variacion_real(por_mes, ipc, anio, meses):
    """Variación real contra los mismos meses del año anterior: cada mes se divide por su IPC (pesos
    constantes). Solo si ambos montos tienen el mismo signo (un balance que pasa de déficit a superávit
    no tiene variación %)."""
    def real(a):
        return suma_periodo(por_mes, a, meses, lambda valor, clave: valor / ipc[clave] if ipc.get(clave) else None)
    actual, anterior = real(anio), real(anio - 1)
    if actual is None or anterior is None or anterior == 0:
        return None
    if (actual > 0) != (anterior > 0) or actual == 0:
        return None
    return (actual / anterior - 1) * 100


def estadisticas_fiscales(por_mes, ipc, pib_trimestral, periodo):
    """Monto del período, % del PIB y variación real de una partida."""
    valor = suma_periodo(por_mes, periodo["year"], periodo["months"])
    pib = pib_periodo(pib_trimestral, periodo["year"], periodo["months"])
    cambio = variacion_real(por_mes, ipc, periodo["year"], periodo["months"])
    return {
        "value": valor,
        "pct_pib": round(valor / pib * 100, DECIMALES) if valor is not None and pib else None,
        "real_change": None if cambio is None else round(cambio, DECIMALES),
    }


def ipc_mensual(ipc):
    """Serie del IPC -> {'YYYY-MM': índice}."""
    return {p["date"][:7]: p["value"] for p in validos(ipc)}


def pib_trimestral_millones(pib_nominal):
    """PIB nominal trimestral (miles de millones, fecha del primer mes) -> {'YYYY-T1': millones}."""
    return {f"{p['date'][:4]}-T{(int(p['date'][5:7]) - 1) // 3 + 1}": p["value"] * 1000 for p in validos(pib_nominal)}


def porcentaje_del_pib_anual(serie_mensual, pib_nominal):
    """Monto anual como % del PIB nominal del mismo año, solo para años con los 12 meses y los 4 trimestres.

    serie_mensual: montos mensuales en millones de pesos (DIPRES); pib_nominal: trimestral en miles de
    millones (Banco Central). Resultado: [{"date": "YYYY-01-01", "value": %}].
    """
    por_mes = {p["date"][:7]: p["value"] for p in validos(serie_mensual)}
    pib = pib_trimestral_millones(pib_nominal)
    out = []
    for anio in sorted({int(clave[:4]) for clave in por_mes}):
        total = suma_periodo(por_mes, anio, 12)
        pib_anio = pib_periodo(pib, anio, 12)
        if total is not None and pib_anio:
            out.append({"date": f"{anio}-01-01", "value": total / pib_anio * 100})
    return _redondear(out)


# --- PIB per cápita en 12 meses móviles (sección Regiones) -----------------------------------------

def _meses_entre(desde, hasta):
    return (int(hasta[:4]) - int(desde[:4])) * 12 + int(hasta[5:7]) - int(desde[5:7])


def per_capita_movil(pib_trimestral, poblacion):
    """PIB por habitante del año móvil terminado en cada trimestre.

    Suma de los últimos 4 trimestres (tienen que ser consecutivos) × 10⁹ / población del año del último
    trimestre. [{"date", "value", "pib_12m", "poblacion"}]; pib_12m en miles de millones de pesos.
    """
    personas = {p["date"][:4]: p["value"] for p in validos(poblacion) if p["value"] > 0}
    puntos = validos(pib_trimestral)
    out = []
    for i in range(3, len(puntos)):
        ventana = puntos[i - 3:i + 1]
        poblacion_anio = personas.get(ventana[-1]["date"][:4])
        if not poblacion_anio or _meses_entre(ventana[0]["date"], ventana[-1]["date"]) != 9:
            continue
        suma = sum(p["value"] for p in ventana)
        out.append({"date": ventana[-1]["date"], "value": suma * 1e9 / poblacion_anio, "pib_12m": suma,
                    "poblacion": poblacion_anio})
    return out


def ultimo_per_capita_movil(pib_trimestral, poblacion):
    """Último año móvil y su variación real contra el año móvil terminado un año antes (None si no hay)."""
    serie = per_capita_movil(pib_trimestral, poblacion)
    if not serie:
        return None
    ultimo = serie[-1]
    un_anio_antes = f"{int(ultimo['date'][:4]) - 1}{ultimo['date'][4:]}"
    anterior = next((p for p in serie if p["date"] == un_anio_antes), None)
    crecimiento = (ultimo["value"] / anterior["value"] - 1) * 100 if anterior else None
    return {"fecha": ultimo["date"], "valor": round(ultimo["value"], DECIMALES),
            "crecimiento": None if crecimiento is None else round(crecimiento, DECIMALES),
            "pib_12m": round(ultimo["pib_12m"], DECIMALES), "poblacion": ultimo["poblacion"]}


def ranking_per_capita(por_region):
    """Ordena las regiones de mayor a menor PIB per cápita.

    por_region: {id: resultado de ultimo_per_capita_movil (o None)}. El promedio regional es el PIB
    sumado de las regiones / la población sumada (no es igual al nacional: el PIB regionalizado no
    incluye partidas que no se asignan a una región). Devuelve (filas con "region", "puesto" y
    "veces_promedio", promedio).
    """
    filas = sorted(({"region": rid, **dato} for rid, dato in por_region.items() if dato),
                   key=lambda fila: fila["valor"], reverse=True)
    poblacion = sum(fila["poblacion"] for fila in filas)
    promedio = sum(fila["pib_12m"] for fila in filas) * 1e9 / poblacion if poblacion else None
    for puesto, fila in enumerate(filas, start=1):
        fila["puesto"] = puesto
        fila["veces_promedio"] = round(fila["valor"] / promedio, DECIMALES) if promedio else None
    return filas, None if promedio is None else round(promedio, DECIMALES)


# --- Sumas en el tiempo (comercio exterior) ---------------------------------------------------------

def suma_movil(datos, meses=12):
    """Suma de los últimos `meses` meses, en cada mes que tiene esa ventana completa y seguida (por ejemplo,
    las exportaciones de los últimos 12 meses). Un mes sin dato deja sin suma a las ventanas que lo incluyen."""
    puntos = validos(datos)
    out = []
    for i in range(meses - 1, len(puntos)):
        ventana = puntos[i - meses + 1:i + 1]
        if _meses_entre(ventana[0]["date"], ventana[-1]["date"]) == meses - 1:
            out.append({"date": puntos[i]["date"], "value": sum(p["value"] for p in ventana)})
    return _redondear(out)


# --- Sumas entre series ----------------------------------------------------------------------------

def suma_por_fecha(*series):
    """Suma de varias series en las fechas que tienen todas (por ejemplo, el empleo de las 16 regiones)."""
    mapas = [{p["date"]: p["value"] for p in validos(s)} for s in series]
    if not mapas:
        return []
    fechas = sorted(set.intersection(*(set(m) for m in mapas)))
    return _redondear([{"date": f, "value": sum(m[f] for m in mapas)} for f in fechas])


def tasa_desocupacion(fuerza_de_trabajo, ocupados):
    """Desocupados / fuerza de trabajo × 100 = (1 − ocupados / fuerza de trabajo) × 100, por fecha."""
    ocupados_por_fecha = {p["date"]: p["value"] for p in validos(ocupados)}
    return _redondear([{"date": p["date"], "value": (1 - ocupados_por_fecha[p["date"]] / p["value"]) * 100}
                       for p in validos(fuerza_de_trabajo) if p["value"] and p["date"] in ocupados_por_fecha])


# --- Composición del PIB por el lado del gasto -----------------------------------------------------
# PIB = consumo privado + gasto de gobierno + inversión + exportaciones − importaciones (nominales,
# miles de millones de pesos).

def gasto_de_gobierno(oficial, pib, consumo, inversion, exportaciones, importaciones):
    """Gasto de gobierno oficial; en los trimestres en que falta, se completa como residuo de la
    identidad del PIB (PIB − consumo − inversión − exportaciones + importaciones)."""
    oficial_por_fecha = {p["date"]: p["value"] for p in validos(oficial)}
    otros = [{p["date"]: p["value"] for p in validos(s)} for s in (consumo, inversion, exportaciones, importaciones)]
    out = []
    for p in validos(pib):
        fecha = p["date"]
        if fecha in oficial_por_fecha:
            out.append({"date": fecha, "value": oficial_por_fecha[fecha]})
        elif all(fecha in m for m in otros):
            c, i, x, m = (mapa[fecha] for mapa in otros)
            out.append({"date": fecha, "value": p["value"] - c - i - x + m})
    return _redondear(out)


def porcentaje_de(serie, total):
    """serie / total × 100 en las fechas con ambos datos (por ejemplo, el peso del consumo en el PIB)."""
    totales = {p["date"]: p["value"] for p in validos(total)}
    return _redondear([{"date": p["date"], "value": p["value"] / totales[p["date"]] * 100}
                       for p in validos(serie) if totales.get(p["date"])])


# --- Desigualdad (CASEN) ----------------------------------------------------------------------------

def gini_ponderado(valores, pesos):
    """Coeficiente de Gini de `valores` con factores de expansión `pesos` (0 = todos iguales, 1 = todo en
    uno). Es 1 menos dos veces el área bajo la curva de Lorenz: se ordenan los hogares de menor a mayor
    ingreso y se acumulan población e ingreso. Solo cuentan los valores mayores que cero (como el Ministerio
    de Desarrollo Social en la CASEN)."""
    pares = sorted((v, w) for v, w in zip(valores, pesos, strict=True)
                   if v is not None and w and not math.isnan(v) and v > 0)
    poblacion = sum(w for _, w in pares)
    ingreso = sum(v * w for v, w in pares)
    if not pares or ingreso <= 0:
        return None
    area, acumulado = 0.0, 0.0
    for valor, peso in pares:
        antes = acumulado
        acumulado += valor * peso
        area += (peso / poblacion) * (antes + acumulado) / (2 * ingreso)  # trapecio de la curva de Lorenz
    return round(1 - 2 * area, DECIMALES)


def indices_por_decil(ingreso_por_decil):
    """Participación (%) de cada decil y los índices 10/10, 20/20 y 10/40, desde el ingreso total de cada
    decil {1: monto, ..., 10: monto}. 10/10: decil X / decil I; 20/20: IX y X / I y II; 10/40: X / I a IV.
    Un índice queda en None si su denominador es cero (por ejemplo, decil I sin ingreso del trabajo)."""
    d = {decil: ingreso_por_decil.get(decil, 0.0) for decil in range(1, 11)}
    total = sum(d.values())

    def razon(arriba, abajo):
        return round(arriba / abajo, DECIMALES) if abajo > 0 else None

    return {
        "participacion": {decil: round(monto / total * 100, DECIMALES) if total else None for decil, monto in d.items()},
        "indice_10_10": razon(d[10], d[1]),
        "indice_20_20": razon(d[9] + d[10], d[1] + d[2]),
        "indice_10_40": razon(d[10], d[1] + d[2] + d[3] + d[4]),
    }


def reduccion_por_subsidios(gini_autonomo, gini_monetario):
    """Cuánto baja el Gini con los subsidios del Estado: Gini del ingreso autónomo menos el del monetario
    (autónomo + subsidios), en puntos del coeficiente. None si falta alguno."""
    if gini_autonomo is None or gini_monetario is None:
        return None
    return round(gini_autonomo - gini_monetario, DECIMALES)


def posicion_en_ranking(valores, pais):
    """(posición, total) de `pais` entre los países con dato, de mayor a menor valor (1 = el valor más alto),
    o None si `pais` no tiene dato. Los empates comparten la mejor posición. `valores`: {país: valor}."""
    con_dato = {p: v for p, v in valores.items() if v is not None}
    if pais not in con_dato:
        return None
    return 1 + sum(1 for v in con_dato.values() if v > con_dato[pais]), len(con_dato)
