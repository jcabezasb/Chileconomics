"""Gold: series en formato compacto (la primera fecha, el paso y los valores).

    [{"date": "2026-01-01", "value": 3.5}, {"date": "2026-02-01", "value": 4}, ...]   (como en silver)
    {"desde": "2026-01-01", "paso": "1m", "valores": [3.5, 4, ...]}                    (como en gold)

Así no se repite la fecha en cada punto y los archivos pesan unas 4 veces menos. El paso es "1d" (diaria, con null en
fines de semana y feriados) o en meses: "1m", "3m", "12m". El navegador y el chat lo leen con src/shared/utils/compacto.js.
"""

import math
from datetime import date, timedelta
from pathlib import Path

from lago import rutas
from lago.archivos import leer_json

CAMPOS = ("desde", "paso", "valores")


def _mes(fecha):
    return int(fecha[:4]) * 12 + int(fecha[5:7]) - 1


def _numero(valor):
    return int(valor) if valor == int(valor) else valor  # 950.0 -> 950


def compactar(datos):
    """[{date, value}] ordenada por fecha -> formato compacto. Los puntos sin valor no se guardan."""
    puntos = {p["date"]: _numero(p["value"]) for p in datos if p["value"] is not None}
    if not puntos:
        return {"desde": None, "paso": "1d", "valores": []}
    fechas = list(puntos)
    if all(fecha.endswith("-01") for fecha in fechas):
        inicio, meses = _mes(fechas[0]), {_mes(f): v for f, v in puntos.items()}
        paso = math.gcd(*(mes - inicio for mes in meses)) or 1
        return {"desde": fechas[0], "paso": f"{paso}m", "valores": [meses.get(m) for m in range(inicio, max(meses) + 1, paso)]}
    inicio = date.fromisoformat(fechas[0])
    dias = (date.fromisoformat(fechas[-1]) - inicio).days
    return {"desde": fechas[0], "paso": "1d",
            "valores": [puntos.get((inicio + timedelta(i)).isoformat()) for i in range(dias + 1)]}


def expandir(serie):
    """Formato compacto -> [{date, value}], solo los puntos con valor."""
    if not serie["valores"]:
        return []
    inicio, paso = date.fromisoformat(serie["desde"]), int(serie["paso"][:-1])
    if serie["paso"].endswith("m"):
        fechas = (f"{m // 12}-{m % 12 + 1:02d}-01" for m in range(_mes(serie["desde"]), 10**6, paso))
    else:
        fechas = ((inicio + timedelta(i)).isoformat() for i in range(0, 10**6, paso))
    return [{"date": f, "value": float(v)} for f, v in zip(fechas, serie["valores"], strict=False) if v is not None]


def ruta(clave):
    return Path(rutas.GOLD) / "series" / f"{clave}.json"


def leer_serie(clave):
    """Serie o indicador de gold con sus datos como [{date, value}] en "datos", o None si no está."""
    contenido = leer_json(ruta(clave))
    if contenido is None:
        return None
    return {campo: valor for campo, valor in contenido.items() if campo not in CAMPOS} | {"datos": expandir(contenido)}


def ultimos_anios(puntos, anios):
    """Los últimos `anios` años, contados desde el último dato (0: solo el último dato)."""
    if not puntos:
        return []
    ultimo = puntos[-1]["date"]
    desde = f"{int(ultimo[:4]) - anios}{ultimo[4:]}"
    return [p for p in puntos if p["date"] >= desde]


def mensual(puntos):
    """El último dato de cada mes, con la fecha en el día 1 (así también se compactan las series diarias)."""
    return [{"date": f"{mes}-01", "value": valor} for mes, valor in {p["date"][:7]: p["value"] for p in puntos}.items()]


def semanal(puntos, dias_completos):
    """El último dato de cada semana (lunes a domingo) y, en los últimos `dias_completos` días, todos."""
    if not puntos:
        return []
    corte = (date.fromisoformat(puntos[-1]["date"]) - timedelta(dias_completos)).isoformat()
    por_semana = {}
    for punto in puntos:
        dia = date.fromisoformat(punto["date"])
        por_semana[punto["date"] if punto["date"] >= corte else dia - timedelta(dia.weekday())] = punto
    return list(por_semana.values())
