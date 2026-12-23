"""Catálogo del lago: qué es cada serie de silver, en qué unidad viene y cómo se mide su variación.

Lo usan la IA (para encontrar la serie correcta y explicarla) y quien revise los datos. Escribe
data/silver/catalogo.json; construir_gold.py lo publica en public/data/gold/catalogo.json.

Los textos de cada serie están en config/series/ (bcch.yaml, mercados_eeuu.yaml, banco_mundial.yaml y tablas.yaml): las
nacionales una por una; las regionales, las de IED regional y las de expectativas (EEE), con plantillas.
Las partidas de la DIPRES se describen desde su tabla de silver (dipres/partidas.json).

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

from bcch_shared import NATIONAL_SERIES, SERIES_CATALOGO, SERIES_CONFIG
from config import cargar
from lago import rutas, silver
from lago.archivos import escribir_json

FRECUENCIAS = {"D", "M", "T", "A"}
TIPOS_VARIACION = {"porcentual", "diferencia"}
CAMPOS = ("clave", "fuente", "tipo", "nombre", "descripcion", "categoria", "unidad", "frecuencia",
          "tipo_variacion", "sinonimos", "region", "codigo_fuente", "archivo", "desde", "hasta")

# Los textos de cada serie están en config/series/*.yaml (y config/dipres.yaml para las partidas).
NACIONALES = NATIONAL_SERIES
_EEUU = cargar("series/mercados_eeuu")
EEUU = _EEUU["series"]
TABLAS = cargar("series/tablas")["tablas"]
_BANCO_MUNDIAL = cargar("series/banco_mundial")
DIPRES_SALDOS = set(cargar("dipres")["saldos"])


def _entrada_bcch(clave, config):
    return {"clave": clave, "tipo": "serie", **SERIES_CATALOGO[clave], "frecuencia": config["frequency"],
            "codigo_fuente": config["id"], "archivo": f"bcch/{clave}.json"}


def _entradas_eeuu(claves):
    out = []
    for clave in claves:
        serie = EEUU[clave]
        out.append({"clave": clave, "tipo": "serie", "fuente": _EEUU["fuentes"][serie["fuente"]],
                    "nombre": serie["nombre"], "descripcion": serie["descripcion"], "categoria": serie["categoria"],
                    "unidad": serie["unidad"], "frecuencia": "D", "tipo_variacion": serie["tipo_variacion"],
                    "sinonimos": serie["sinonimos"], "region": None, "codigo_fuente": clave,
                    "archivo": f"mercados_eeuu/{clave}.json"})
    return out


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


def _entradas_banco_mundial():
    """Una tabla por indicador del Banco Mundial (país, año, valor), desde config/series/banco_mundial.yaml."""
    return [{"clave": clave, "tipo": "tabla", "fuente": _BANCO_MUNDIAL["fuente"], "nombre": datos["nombre"],
             "descripcion": datos["descripcion"], "categoria": datos["categoria"], "unidad": datos["unidad"],
             "frecuencia": "A", "tipo_variacion": datos["tipo_variacion"], "sinonimos": datos["sinonimos"],
             "region": None, "codigo_fuente": datos["codigo"], "archivo": f"banco_mundial/{clave}.json"}
            for clave, datos in _BANCO_MUNDIAL["indicadores"].items()]


def _entradas_tablas():
    return [{"clave": clave, "tipo": "tabla", **tabla, "region": None} for clave, tabla in TABLAS.items()]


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
    entradas = [_entrada_bcch(clave, config) for clave, config in SERIES_CONFIG.items()]
    entradas += _entradas_eeuu(EEUU)
    entradas += _entradas_dipres(silver.leer("dipres", "partidas.json"))
    entradas += _entradas_tablas()
    entradas += _entradas_banco_mundial()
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
