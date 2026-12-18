"""Semáforo de la economía: reglas fijas que dicen si cada indicador está bien (verde), en observación
(amarillo) o mal (rojo). Lo arma construir_gold.py en public/data/gold/semaforo.json.

El color lo decide siempre esta regla, nunca la IA: así es predecible y se puede revisar. La IA solo
explica el porqué con el valor, la regla y el fundamento de cada criterio.

Los umbrales están en config/semaforo.yaml, para ajustarlos sin tocar el código (ahí se explica cada
campo: indicador, resumen, verde, amarillo y fundamento). El sitio muestra el rango de cada color con sus
números (rangos_en_texto).
"""

from decimal import ROUND_HALF_UP, Decimal

from calidad import maximo_dias
from config import cargar

_CONFIG = cargar("semaforo")
NOTA = _CONFIG["nota"]
CRITERIOS = _CONFIG["criterios"]
MESES_HISTORIA = _CONFIG["historia_meses"]

RESUMENES = {"ultimo": "último dato", "promedio_3": "promedio de los últimos 3 datos"}

# Días que puede tener el último dato antes de contarse como atrasado: los mismos plazos de los avisos de
# calidad (config/calidad.yaml), para que el sitio y los avisos digan lo mismo. Gold publica el plazo y
# el sitio lo compara con la fecha de hoy (como en Fuentes): así el aviso sigue siendo correcto aunque la
# sincronización deje de correr.
FRESCURA = cargar("calidad")["frescura"]


def _dentro(valor, rango):
    minimo, maximo = rango
    return (minimo is None or valor >= minimo) and (maximo is None or valor <= maximo)


def color(valor, verde, amarillo):
    """'verde', 'amarillo' o 'rojo' según los rangos (los extremos cuentan como dentro)."""
    if _dentro(valor, verde):
        return "verde"
    return "amarillo" if _dentro(valor, amarillo) else "rojo"


def _redondeos(valor, cuantos):
    """Las dos formas en que se puede redondear un número al mostrarlo: la de Python (round) y la de
    "mitad hacia arriba" que usa el navegador. 1,95 a un decimal puede quedar en 1,9 o en 2,0."""
    mitad_arriba = float(Decimal(repr(valor)).quantize(Decimal(1).scaleb(-cuantos), rounding=ROUND_HALF_UP))
    return {round(valor, cuantos), mitad_arriba}


def precision(valor, criterio):
    """(decimales, valor publicado): cuántos decimales hacen falta para mostrar el valor sin contradecir
    su color, y el valor que va a gold (con al menos 2 decimales). 4,03% es amarillo, pero con un decimal
    se vería "4,0%", que está en el rango verde. Se revisa el valor ya publicado, que es el que el sitio
    vuelve a redondear: 1,949 se publica 1,95, y "2,0%" sería verde. Casi siempre basta un decimal.
    Se prueba hasta con 9, los mismos del promedio (_promedio): un promedio de 1,999999667 necesita 7
    para no verse "2,000000" (verde). Si ni así alcanza, se publica el valor tal cual, sin redondear."""
    def color_de(x):
        return color(x, criterio["verde"], criterio["amarillo"])

    esperado = color_de(valor)
    for cuantos in range(1, 10):
        publicado = round(valor, max(2, cuantos))
        if color_de(publicado) == esperado and all(color_de(x) == esperado for x in _redondeos(publicado, cuantos)):
            return cuantos, publicado
    return 9, valor


def _promedio(valores):
    """Promedio sin el ruido de los decimales del computador: (-0,1 + 0,3 - 0,2) / 3 da -0,0000000000000000093
    y sería rojo bajo 0%; redondeado a 9 decimales es 0, como en la cuenta a mano."""
    return round(sum(valores) / len(valores), 9)


def _numero(x, unidad):
    # Un cambio en puntos porcentuales lleva signo, como en la tarjeta del sitio ("+1,5 pp").
    signo = "+" if unidad == " pp" and x > 0 else ""
    return signo + f"{x:g}".replace(".", ",") + unidad


def _tramo(minimo, maximo, unidad):
    """Texto de un tramo entre dos límites (None = sin límite por ese lado)."""
    if minimo is None:
        return f"menos de {_numero(maximo, unidad)}"
    if maximo is None:
        return f"más de {_numero(minimo, unidad)}"
    return f"entre {_numero(minimo, unidad)} y {_numero(maximo, unidad)}"


def _sufijo(unidad):
    return "%" if unidad == "%" else " pp" if unidad == "puntos porcentuales" else f" {unidad}"


def rangos_en_texto(criterio, unidad):
    """El rango de cada color en palabras, con sus números: {"verde", "amarillo", "rojo"}. Por ejemplo,
    verde "entre 2% y 4%", amarillo "entre 1% y 2%, o entre 4% y 5%" y rojo "menos de 1%, o más de 5%".
    Un valor justo en un límite cuenta para el mejor de los dos colores (como en color())."""
    sufijo = _sufijo(unidad)
    v_min, v_max = criterio["verde"]
    a_min, a_max = criterio["amarillo"]
    if v_min is None:
        verde = f"{_numero(v_max, sufijo)} o menos"
    elif v_max is None:
        verde = f"{_numero(v_min, sufijo)} o más"
    else:
        verde = _tramo(v_min, v_max, sufijo)
    # Amarillo es su rango menos el verde: puede quedar un tramo bajo el verde, otro sobre él, o ambos.
    amarillo = []
    if v_min is not None and (a_min is None or a_min < v_min):
        amarillo.append(_tramo(a_min, v_min, sufijo))
    if v_max is not None and (a_max is None or a_max > v_max):
        amarillo.append(_tramo(v_max, a_max, sufijo))
    # Rojo es todo lo que queda fuera del amarillo.
    rojo = [_tramo(None, a_min, sufijo)] if a_min is not None else []
    if a_max is not None:
        rojo.append(_tramo(a_max, None, sufijo))
    return {"verde": verde, "amarillo": ", o ".join(amarillo), "rojo": ", o ".join(rojo)}


def regla_en_texto(criterio, unidad):
    """'Verde: entre 2% y 4%. Amarillo: entre 1% y 2%, o entre 4% y 5%. Rojo: menos de 1%, o más de 5%.'"""
    rangos = rangos_en_texto(criterio, unidad)
    return " ".join(f"{color.capitalize()}: {texto}." for color, texto in rangos.items())


def resumir(datos, resumen):
    """(valor, fecha) del resumen elegido, o (None, None) si no hay datos suficientes."""
    puntos = [p for p in datos or [] if isinstance(p.get("value"), (int, float))]
    if resumen == "ultimo" and puntos:
        return puntos[-1]["value"], puntos[-1]["date"]
    if resumen == "promedio_3" and len(puntos) >= 3:
        return _promedio([p["value"] for p in puntos[-3:]]), puntos[-1]["date"]
    return None, None


def plazo(frecuencia, clave):
    """Días que puede tener el último dato según calidad.yaml, o None si no hay plazo."""
    if not frecuencia:
        return None
    return maximo_dias({"clave": clave, "frecuencia": frecuencia}, FRESCURA)


def _mes(fecha):
    """'2026-10-15' -> número de mes (año * 12 + mes), para medir distancias en meses."""
    return int(fecha[:4]) * 12 + int(fecha[5:7]) - 1


def _por_mes(puntos):
    """Serie diaria -> último dato de cada mes, fechado el primer día del mes."""
    ultimos = {}
    for punto in puntos:
        ultimos[punto["date"][:7]] = punto["value"]
    return [{"date": f"{mes}-01", "value": valor} for mes, valor in ultimos.items()]


# Meses entre un período y el siguiente según la frecuencia (las diarias tienen historia mensual).
MESES_POR_PERIODO = {"A": 12, "T": 3}


def _seguidos(puntos, paso):
    """True si los puntos son períodos consecutivos, sin huecos entre ellos."""
    return all(_mes(b["date"]) - _mes(a["date"]) == paso for a, b in zip(puntos, puntos[1:], strict=False))


def historia(criterio, indicador):
    """Color de cada período de los últimos MESES_HISTORIA meses, con la regla de hoy: lista de
    {"fecha", "valor", "color"}. Las series diarias se miran al último dato de cada mes; con
    "promedio_3", cada mes usa el promedio de ese mes y los dos anteriores (si falta uno de ellos, ese mes
    queda sin color: no se promedian meses separados por un hueco)."""
    indicador = indicador or {}
    puntos = [p for p in indicador.get("datos") or [] if isinstance(p.get("value"), (int, float))]
    if indicador.get("frecuencia") == "D":
        puntos = _por_mes(puntos)
    if not puntos:
        return []
    ventana = 3 if criterio["resumen"] == "promedio_3" else 1
    paso = MESES_POR_PERIODO.get(indicador.get("frecuencia"), 1)
    limite = _mes(puntos[-1]["date"]) - MESES_HISTORIA
    resultado = []
    for i in range(ventana - 1, len(puntos)):
        fecha = puntos[i]["date"]
        if _mes(fecha) <= limite:
            continue
        tramo = puntos[i - ventana + 1:i + 1]
        if not _seguidos(tramo, paso):
            continue
        valor = _promedio([p["value"] for p in tramo])
        cuantos, publicado = precision(valor, criterio)
        punto = {"fecha": fecha, "valor": publicado,
                 "color": color(valor, criterio["verde"], criterio["amarillo"])}
        if cuantos > 1:  # solo cuando hace falta, para no agrandar el archivo
            punto["decimales"] = cuantos
        resultado.append(punto)
    return resultado


def cambio(puntos, frecuencia="M"):
    """Desde cuándo el criterio tiene su color actual y qué color tenía antes. La racha se corta en un
    período sin dato (igual que la franja del sitio); si no hay un cambio observado antes, "anterior" es
    None y "desde" es solo un límite ("desde al menos")."""
    if not puntos:
        return None
    paso = MESES_POR_PERIODO.get(frecuencia, 1)
    actual = puntos[-1]["color"]
    inicio = len(puntos) - 1
    while inicio > 0:
        previo = puntos[inicio - 1]
        if _mes(puntos[inicio]["fecha"]) - _mes(previo["fecha"]) != paso:
            return {"desde": puntos[inicio]["fecha"], "anterior": None}
        if previo["color"] != actual:
            return {"desde": puntos[inicio]["fecha"], "anterior": previo["color"]}
        inicio -= 1
    return {"desde": puntos[0]["fecha"], "anterior": None}


def evaluar(criterio, indicador):
    """Un criterio contra su indicador de gold ({"nombre", "unidad", "frecuencia", "datos"} o None) ->
    entrada del semáforo."""
    indicador = indicador or {}
    unidad = indicador.get("unidad", "")
    frecuencia = indicador.get("frecuencia")
    valor, fecha = resumir(indicador.get("datos"), criterio["resumen"])
    puntos = historia(criterio, indicador)
    estado = "sin_datos" if valor is None else color(valor, criterio["verde"], criterio["amarillo"])
    # "Desde cuándo" solo vale si la historia termina en el mes del dato de hoy y con su mismo color: si el
    # último mes no tiene color (el promedio de 3 con un mes faltante) o se calcula distinto (una serie
    # diaria con promedio de 3), su racha no es la del color actual.
    al_dia = (bool(puntos) and fecha is not None and _mes(puntos[-1]["fecha"]) == _mes(fecha)
              and puntos[-1]["color"] == estado)
    return {
        "id": criterio["id"],
        "nombre": criterio["nombre"],
        "color": estado,
        "valor": None if valor is None else precision(valor, criterio)[1],
        "decimales": None if valor is None else precision(valor, criterio)[0],
        "unidad": unidad,
        "fecha": fecha,
        "frecuencia": frecuencia,
        "maximo_dias": plazo(frecuencia, criterio["indicador"]),
        "resumen": RESUMENES[criterio["resumen"]],
        "indicador": criterio["indicador"],
        "medida": indicador.get("nombre"),
        "ficha": criterio["ficha"],
        "regla": regla_en_texto(criterio, unidad),
        "rangos": rangos_en_texto(criterio, unidad),
        "umbrales": {"verde": list(criterio["verde"]), "amarillo": list(criterio["amarillo"])},
        "fundamento": criterio["fundamento"],
        "cambio": cambio(puntos, frecuencia) if al_dia else None,
        "historia": puntos,
    }


def construir(leer_indicador):
    """Semáforo completo. leer_indicador(id) devuelve el JSON del indicador de gold (o None).
    Cada entrada trae la fecha de su dato; no hay fecha de cálculo, así el archivo solo cambia si
    cambian los datos o los criterios."""
    return {"nota": NOTA,
            "items": [evaluar(criterio, leer_indicador(criterio["indicador"])) for criterio in CRITERIOS]}
