"""Cálculos de la capa gold: funciones puras (reciben datos, devuelven datos, no leen archivos).

Son los criterios con que el sitio y el chatbot calculan variaciones, ratios y diferenciales, en un
solo lugar. Las series son listas [{"date": "YYYY-MM-DD", "value": número}] ordenadas por fecha.
Cada función tiene pruebas en python/tests/test_calculos.py.
"""

import math
from datetime import date, timedelta

DECIMALES = 6


def validos(datos):
    """Puntos con valor numérico (se descartan los null)."""
    out = []
    for punto in datos or []:
        valor = punto.get("value")
        if isinstance(valor, (int, float)) and not isinstance(valor, bool) and math.isfinite(valor):
            out.append({"date": punto["date"], "value": float(valor)})
    return out


def _redondear(serie):
    return [{"date": p["date"], "value": round(p["value"], DECIMALES)} for p in serie]


# --- Variaciones -----------------------------------------------------------------------------------

def var_por_rezago(datos, rezago):
    """Variación % respecto de `rezago` observaciones atrás (12 en mensuales = 12 meses; 4 en trimestrales).

    Se cuentan observaciones con dato, no fechas. Se usa para la inflación y el crecimiento del PIB.
    """
    puntos = validos(datos)
    out = []
    for i in range(rezago, len(puntos)):
        anterior = puntos[i - rezago]["value"]
        if anterior:
            out.append({"date": puntos[i]["date"], "value": (puntos[i]["value"] - anterior) / anterior * 100})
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
    ese día no hubo dato (fin de semana, feriado), el más cercano hasta 7 días antes.
    """
    puntos = validos(datos)
    out = []
    if not es_diaria(puntos):
        por_mes = {p["date"][:7]: p["value"] for p in puntos}
        for p in puntos:
            anterior = por_mes.get(f"{int(p['date'][:4]) - 1}-{p['date'][5:7]}")
            if anterior:
                out.append({"date": p["date"], "value": (p["value"] - anterior) / anterior * 100})
        return _redondear(out)
    por_dia = {p["date"]: p["value"] for p in puntos}
    for p in puntos:
        objetivo = _un_anio_antes(p["date"])
        anterior = next((por_dia[k] for k in ((objetivo - timedelta(days=atras)).isoformat() for atras in range(8))
                         if k in por_dia), None)
        if anterior:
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
