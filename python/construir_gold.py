"""Gold: arma desde silver todo lo que consumen el sitio, el semáforo y la IA, en public/data/gold/.

  bcch_series.json, finanzas_publicas.json, ied_paises.json, proyecciones.json, mercados_eeuu.json
      los datos de cada sección del sitio (mismo formato que antes del lago)
  indicadores/<id>.json
      indicadores calculados con los criterios del sitio (inflación, variaciones, per cápita)
  catalogo.json
      qué es cada serie (silver/catalogo.json) y cada indicador
  fuentes.json
      último día en que se revisó con éxito cada fuente (para saber si los datos están al día)

Si a una fuente le falta silver, su archivo de gold no se toca (queda el anterior).

Uso: npm run construir-gold
"""

import math
import sys
from pathlib import Path

import catalogo
import import_dipres
import import_ied_paises
import import_proyecciones
import revisar_fuentes
from bcch_shared import REGIONS, SERIES_CONFIG
from lago import rutas, silver
from lago.archivos import escribir_json

DECIMALES = 6


def _gold(nombre):
    return Path(rutas.GOLD) / nombre


# --- Cálculos (mismas fórmulas que src/shared/utils del sitio) -------------------------------------

def _validos(datos):
    """Puntos con valor numérico (como normalizeSeries del sitio)."""
    out = []
    for punto in datos or []:
        valor = punto.get("value")
        if isinstance(valor, (int, float)) and not isinstance(valor, bool) and math.isfinite(valor):
            out.append({"date": punto["date"], "value": float(valor)})
    return out


def var_por_rezago(datos, rezago):
    """Variación % respecto de `rezago` observaciones atrás (12 en mensuales = 12 meses; 4 en trimestrales).

    Igual que yoyByLag de src/shared/utils/series.js: se cuentan observaciones con dato, no fechas.
    """
    validos = _validos(datos)
    out = []
    for i in range(rezago, len(validos)):
        anterior = validos[i - rezago]["value"]
        if anterior:
            cambio = (validos[i]["value"] - anterior) / anterior * 100
            out.append({"date": validos[i]["date"], "value": round(cambio, DECIMALES)})
    return out


def per_capita_anual(pib_trimestral, poblacion):
    """PIB por habitante de cada año completo: suma de los 4 trimestres (miles de millones) × 10⁹ / población.

    Igual que buildAnnualPerCapita de src/shared/utils/perCapita.js. Resultado en pesos por habitante.
    """
    personas = {p["date"][:4]: p["value"] for p in _validos(poblacion) if p["value"] > 0}
    por_anio = {}
    for punto in _validos(pib_trimestral):
        anio = punto["date"][:4]
        suma, cuenta = por_anio.get(anio, (0.0, 0))
        por_anio[anio] = (suma + punto["value"], cuenta + 1)
    return [
        {"date": f"{anio}-01-01", "value": round(suma * 1e9 / personas[anio], DECIMALES)}
        for anio, (suma, cuenta) in sorted(por_anio.items())
        if cuenta == 4 and anio in personas
    ]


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
        ("pib_crecimiento", "Crecimiento del PIB",
         "Cuánto creció la economía respecto del mismo trimestre del año anterior.",
         "Variación % del PIB real respecto de 4 trimestres atrás", "%", "T", ["pib_real"],
         lambda s: var_por_rezago(s["pib_real"], 4)),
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
                     f"Variación % de {clave} respecto de 12 meses atrás", "%", "M", [clave],
                     lambda s, clave=clave: var_por_rezago(s[clave], 12)))
    for region in REGIONS:
        rid = region[0]
        nombre = catalogo.REGION_NOMBRES[rid]
        defs.append((f"pib_per_capita_{rid}", f"PIB per cápita, {nombre}",
                     f"Lo que produce la región de {nombre} por habitante en un año (precios encadenados, referencia 2018).",
                     "Suma de los 4 trimestres del PIB regional real × 10⁹ / población regional del año",
                     "pesos por habitante", "A", [f"pib_reg_{rid}", f"pob_reg_{rid}"],
                     lambda s, rid=rid: per_capita_anual(s[f"pib_reg_{rid}"], s[f"pob_reg_{rid}"])))
    return defs


def _serie_silver(clave):
    contenido = silver.leer("bcch", f"{clave}.json")
    return contenido["datos"] if contenido else None


def construir_indicadores():
    """Escribe indicadores/<id>.json y devuelve los metadatos de los que se pudieron calcular."""
    metadatos = []
    for ident, nombre, descripcion, formula, unidad, frecuencia, origen, calculo in _definiciones():
        series = {clave: _serie_silver(clave) for clave in origen}
        if any(datos is None for datos in series.values()):
            print(f"   {ident}: falta silver de {', '.join(k for k, v in series.items() if v is None)}")
            continue
        meta = {"id": ident, "nombre": nombre, "descripcion": descripcion, "formula": formula, "unidad": unidad,
                "frecuencia": frecuencia, "series_origen": origen, "archivo": f"indicadores/{ident}.json"}
        escribir_json(_gold(f"indicadores/{ident}.json"),
                      {k: v for k, v in meta.items() if k != "archivo"} | {"datos": calculo(series)})
        metadatos.append(meta)
    return metadatos


# --- Datos de cada sección del sitio ---------------------------------------------------------------

def gold_bcch():
    series = {}
    for clave in SERIES_CONFIG:
        datos = _serie_silver(clave)
        if datos is not None:
            series[clave] = {"data": datos}
    if not series:
        return None
    return {"last_update": silver.estado("bcch").get("actualizado"), "series": series}


def gold_mercados():
    estado = silver.estado("mercados_eeuu").get("fuentes", {})
    claves = sorted({clave for fuente in estado.values() for clave in fuente.get("series", [])})
    series = {}
    for clave in claves:
        contenido = silver.leer("mercados_eeuu", f"{clave}.json")
        if contenido:
            series[clave] = {"data": contenido["datos"]}
    return {"sources": estado, "series": series} if series else None


def gold_dipres():
    partidas = import_dipres.formato_sitio()
    return {"checked_at": silver.estado("dipres").get("checked_at"), **partidas} if partidas else None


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


def gold_fuentes():
    fechas = revisar_fuentes.fechas_revision()
    return {"maximo_dias_sin_revisar": revisar_fuentes.MAXIMO_DIAS,
            "fuentes": [{"fuente": fuente, "nombre": revisar_fuentes.NOMBRES[fuente], "revisada": fecha}
                        for fuente, fecha in fechas.items()]}


ARCHIVOS_SITIO = {
    "bcch_series.json": (gold_bcch, True),
    "mercados_eeuu.json": (gold_mercados, True),
    "finanzas_publicas.json": (gold_dipres, True),
    "ied_paises.json": (gold_ied, True),
    "proyecciones.json": (gold_proyecciones, False),
}


def construir_gold():
    for nombre, (armar, compacto) in ARCHIVOS_SITIO.items():
        datos = armar()
        if datos is None:
            print(f"{nombre}: sin silver, se conserva el archivo anterior")
            continue
        cambio = escribir_json(_gold(nombre), datos, compacto)
        print(f"{nombre}: {'actualizado' if cambio else 'sin cambios'}")
    indicadores = construir_indicadores()
    print(f"Indicadores: {len(indicadores)}")
    series = catalogo.escribir_catalogo()
    escribir_json(_gold("catalogo.json"), {"series": series, "indicadores": indicadores}, compacto=False)
    print(f"Catálogo: {len(series)} series y {len(indicadores)} indicadores")
    escribir_json(_gold("fuentes.json"), gold_fuentes(), compacto=False)
    return 0


if __name__ == "__main__":
    sys.exit(construir_gold())
