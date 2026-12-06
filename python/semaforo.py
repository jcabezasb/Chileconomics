"""Semáforo de la economía: reglas fijas que dicen si cada indicador está bien (verde), en observación
(amarillo) o mal (rojo). Lo arma construir_gold.py en public/data/gold/semaforo.json.

El color lo decide siempre esta regla, nunca la IA: así es predecible y se puede revisar. La IA (más
adelante) solo explica el porqué con el valor, la regla y el fundamento de cada criterio.

LOS UMBRALES SON UNA PROPUESTA y están pensados para que un economista los ajuste aquí mismo. Cada
criterio tiene:
  indicador   id del indicador de gold que se evalúa (public/data/gold/indicadores/<id>.json)
  resumen     "ultimo" (último dato) o "promedio_3" (promedio de los últimos 3 datos, para no
              reaccionar a un solo mes ruidoso)
  verde       (mínimo, máximo): rango en que el indicador está bien
  amarillo    (mínimo, máximo): rango "en observación" (contiene al verde); fuera de él, rojo.
              None en un extremo = sin límite por ese lado.
  fundamento  de dónde sale el criterio, en palabras simples
"""

PROPUESTA = ("Criterios propuestos, pendientes de revisión por el equipo de Chileconomics. El color sale de "
             "reglas fijas (no de una IA).")

CRITERIOS = [
    {
        "id": "inflacion",
        "nombre": "Inflación",
        "indicador": "inflacion",
        "resumen": "ultimo",
        "verde": (2, 4),
        "amarillo": (1, 5),
        "fundamento": "El Banco Central tiene como meta una inflación de 3% anual, con un rango de tolerancia "
                      "de 2% a 4%. Fuera de ese rango, los precios suben demasiado rápido (o demasiado lento).",
    },
    {
        "id": "inflacion_subyacente",
        "nombre": "Inflación subyacente",
        "indicador": "inflacion_subyacente",
        "resumen": "ultimo",
        "verde": (2, 4),
        "amarillo": (1, 5),
        "fundamento": "Misma meta de 3% (rango de 2% a 4%), aplicada a la inflación sin alimentos ni energía: "
                      "muestra si el alza de precios es persistente y no solo un golpe pasajero.",
    },
    {
        "id": "actividad",
        "nombre": "Crecimiento de la actividad",
        "indicador": "imacec_var12m",
        "resumen": "promedio_3",
        "verde": (2, None),
        "amarillo": (0, None),
        "fundamento": "Crecer alrededor de 2% al año es lo que la economía chilena puede sostener según las "
                      "estimaciones del Banco Central (su crecimiento de tendencia). Bajo 0%, la economía se "
                      "achica. Se usa el promedio de 3 meses del IMACEC para no reaccionar a un mes aislado.",
    },
    {
        "id": "desempleo",
        "nombre": "Desempleo",
        "indicador": "desempleo_dif12m",
        "resumen": "ultimo",
        "verde": (None, 0.3),
        "amarillo": (None, 1.0),
        "fundamento": "Se mira cuánto cambió la tasa de desempleo en un año (contra el mismo mes, para no "
                      "confundirse con la época del año). Un alza de más de 1 punto en 12 meses suele "
                      "aparecer cuando la economía entra en recesión.",
    },
    {
        "id": "dolar",
        "nombre": "Dólar",
        "indicador": "dolar_var12m",
        "resumen": "ultimo",
        "verde": (-10, 10),
        "amarillo": (-20, 20),
        "fundamento": "Lo que preocupa es un movimiento brusco en cualquier dirección: un dólar mucho más caro "
                      "encarece lo importado y empuja la inflación; uno mucho más barato reduce los ingresos "
                      "de los exportadores. Se mira la variación en 12 meses.",
    },
    {
        "id": "balance_fiscal",
        "nombre": "Balance fiscal",
        "indicador": "balance_fiscal_pib",
        "resumen": "ultimo",
        "verde": (-1, None),
        "amarillo": (-3, None),
        "fundamento": "Un déficit (gastar más de lo que se recauda) se paga con deuda. Déficits sobre 3% del "
                      "PIB hacen crecer la deuda pública rápido; bajo 1%, son fáciles de sostener. Se mira el "
                      "último año completo.",
    },
]

RESUMENES = {"ultimo": "último dato", "promedio_3": "promedio de los últimos 3 datos"}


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


def evaluar(criterio, indicador):
    """Un criterio contra su indicador de gold ({"unidad", "datos"} o None) -> entrada del semáforo."""
    unidad = (indicador or {}).get("unidad", "")
    valor, fecha = resumir((indicador or {}).get("datos"), criterio["resumen"])
    return {
        "id": criterio["id"],
        "nombre": criterio["nombre"],
        "color": "sin_datos" if valor is None else color(valor, criterio["verde"], criterio["amarillo"]),
        "valor": None if valor is None else round(valor, 2),
        "unidad": unidad,
        "fecha": fecha,
        "resumen": RESUMENES[criterio["resumen"]],
        "indicador": criterio["indicador"],
        "regla": regla_en_texto(criterio, unidad),
        "umbrales": {"verde": list(criterio["verde"]), "amarillo": list(criterio["amarillo"])},
        "fundamento": criterio["fundamento"],
    }


def construir(leer_indicador):
    """Semáforo completo. leer_indicador(id) devuelve el JSON del indicador de gold (o None).
    Cada entrada trae la fecha de su dato; no hay fecha de cálculo, así el archivo solo cambia si
    cambian los datos o los criterios."""
    return {"nota": PROPUESTA,
            "items": [evaluar(criterio, leer_indicador(criterio["indicador"])) for criterio in CRITERIOS]}
