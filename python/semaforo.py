"""Semáforo de la economía: reglas fijas que dicen si cada indicador está bien (verde), en observación
(amarillo) o mal (rojo). Lo arma construir_gold.py en public/data/gold/semaforo.json.

El color lo decide siempre esta regla, nunca la IA: así es predecible y se puede revisar. La IA solo
explica el porqué con el valor, la regla y el fundamento de cada criterio.

LOS UMBRALES SON UNA PROPUESTA y están en config/semaforo.yaml, para que un economista los ajuste sin
tocar el código (ahí se explica cada campo: indicador, resumen, verde, amarillo y fundamento).
"""

from calidad import maximo_dias
from config import cargar

_CONFIG = cargar("semaforo")
PROPUESTA = _CONFIG["nota"]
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


def _numero(x, unidad):
    return f"{x:g}".replace(".", ",") + unidad


def _rango_en_texto(rango, unidad):
    minimo, maximo = rango
    if minimo is None:
        return f"hasta {_numero(maximo, unidad)}"
    if maximo is None:
        return f"desde {_numero(minimo, unidad)}"
    return f"entre {_numero(minimo, unidad)} y {_numero(maximo, unidad)}"


def regla_en_texto(criterio, unidad):
    """'Verde entre 2% y 4%; amarillo entre 1% y 5%; rojo fuera de ese rango.'"""
    sufijo = "%" if unidad == "%" else " pp" if unidad == "puntos porcentuales" else f" {unidad}"
    return (f"Verde {_rango_en_texto(criterio['verde'], sufijo)}; amarillo {_rango_en_texto(criterio['amarillo'], sufijo)}; "
            "rojo fuera de esos rangos.")


def resumir(datos, resumen):
    """(valor, fecha) del resumen elegido, o (None, None) si no hay datos suficientes."""
    puntos = [p for p in datos or [] if isinstance(p.get("value"), (int, float))]
    if resumen == "ultimo" and puntos:
        return puntos[-1]["value"], puntos[-1]["date"]
    if resumen == "promedio_3" and len(puntos) >= 3:
        return sum(p["value"] for p in puntos[-3:]) / 3, puntos[-1]["date"]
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
        valor = sum(p["value"] for p in tramo) / ventana
        resultado.append({"fecha": fecha, "valor": round(valor, 2),
                          "color": color(valor, criterio["verde"], criterio["amarillo"])})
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
        "valor": None if valor is None else round(valor, 2),
        "unidad": unidad,
        "fecha": fecha,
        "frecuencia": frecuencia,
        "maximo_dias": plazo(frecuencia, criterio["indicador"]),
        "resumen": RESUMENES[criterio["resumen"]],
        "indicador": criterio["indicador"],
        "medida": indicador.get("nombre"),
        "ficha": criterio["ficha"],
        "regla": regla_en_texto(criterio, unidad),
        "umbrales": {"verde": list(criterio["verde"]), "amarillo": list(criterio["amarillo"])},
        "fundamento": criterio["fundamento"],
        "cambio": cambio(puntos, frecuencia) if al_dia else None,
        "historia": puntos,
    }


def construir(leer_indicador):
    """Semáforo completo. leer_indicador(id) devuelve el JSON del indicador de gold (o None).
    Cada entrada trae la fecha de su dato; no hay fecha de cálculo, así el archivo solo cambia si
    cambian los datos o los criterios."""
    return {"nota": PROPUESTA,
            "items": [evaluar(criterio, leer_indicador(criterio["indicador"])) for criterio in CRITERIOS]}
