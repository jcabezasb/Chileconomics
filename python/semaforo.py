"""Semáforo de la economía: reglas fijas que dicen si cada indicador está bien (verde), en observación
(amarillo) o mal (rojo). Lo arma construir_gold.py en public/data/gold/semaforo.json.

El color lo decide siempre esta regla, nunca la IA: así es predecible y se puede revisar. La IA solo
explica el porqué con el valor, la regla y el fundamento de cada criterio.

LOS UMBRALES SON UNA PROPUESTA y están en config/semaforo.yaml, para que un economista los ajuste sin
tocar el código (ahí se explica cada campo: indicador, resumen, verde, amarillo y fundamento).
"""

from datetime import date

from calidad import maximo_dias
from config import cargar

_CONFIG = cargar("semaforo")
PROPUESTA = _CONFIG["nota"]
CRITERIOS = _CONFIG["criterios"]

RESUMENES = {"ultimo": "último dato", "promedio_3": "promedio de los últimos 3 datos"}

# Días que puede tener el último dato antes de contarse como atrasado: los mismos plazos de los avisos de
# calidad (config/calidad.yaml), para que el sitio y los avisos digan lo mismo.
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


def atrasado(fecha, frecuencia, clave, hoy):
    """True si el último dato tiene más días de los que acepta calidad.yaml para su frecuencia."""
    if not fecha:
        return False
    limite = maximo_dias({"clave": clave, "frecuencia": frecuencia}, FRESCURA)
    return limite is not None and (hoy - date.fromisoformat(fecha)).days > limite


def evaluar(criterio, indicador, hoy=None):
    """Un criterio contra su indicador de gold ({"nombre", "unidad", "frecuencia", "datos"} o None) ->
    entrada del semáforo. hoy (por defecto, la fecha de hoy) decide si el dato está atrasado."""
    indicador = indicador or {}
    unidad = indicador.get("unidad", "")
    frecuencia = indicador.get("frecuencia")
    valor, fecha = resumir(indicador.get("datos"), criterio["resumen"])
    return {
        "id": criterio["id"],
        "nombre": criterio["nombre"],
        "color": "sin_datos" if valor is None else color(valor, criterio["verde"], criterio["amarillo"]),
        "valor": None if valor is None else round(valor, 2),
        "unidad": unidad,
        "fecha": fecha,
        "frecuencia": frecuencia,
        "atrasado": atrasado(fecha, frecuencia, criterio["indicador"], hoy or date.today()),
        "resumen": RESUMENES[criterio["resumen"]],
        "indicador": criterio["indicador"],
        "medida": indicador.get("nombre"),
        "ficha": criterio["ficha"],
        "regla": regla_en_texto(criterio, unidad),
        "umbrales": {"verde": list(criterio["verde"]), "amarillo": list(criterio["amarillo"])},
        "fundamento": criterio["fundamento"],
    }


def construir(leer_indicador, hoy=None):
    """Semáforo completo. leer_indicador(id) devuelve el JSON del indicador de gold (o None).
    Cada entrada trae la fecha de su dato; no hay fecha de cálculo, así el archivo solo cambia si
    cambian los datos, los criterios o si un dato pasa a estar atrasado."""
    return {"nota": PROPUESTA,
            "items": [evaluar(criterio, leer_indicador(criterio["indicador"]), hoy) for criterio in CRITERIOS]}
