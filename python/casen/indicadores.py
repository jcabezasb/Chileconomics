"""Indicadores oficiales de desigualdad desde los microdatos de la CASEN (etapa 3 del issue #79).

Lee los parquet recortados (release casen-data, que baja el flujo casen.yml o `gh release download
casen-data -D data/casen`) y calcula, para cada edición y tipo de ingreso (del trabajo, autónomo y
monetario), el coeficiente de Gini, los índices 10/10, 20/20 y 10/40 y la participación de cada decil
en el ingreso; para los subsidios del Estado, solo su reparto por decil. La metodología (la del Ministerio
de Desarrollo Social) está explicada en config/casen.yaml, sección indicadores; las fórmulas, en
python/calculos.py (gini_ponderado e indices_por_decil).

Antes de escribir, compara cada cifra con las oficiales del informe "Resultados ingresos Casen 2024"
(config/casen.yaml, cifras_oficiales): redondeada a los decimales del informe tiene que ser igual. Si una
no calza, no escribe nada y termina con error.

Escribe silver: data/silver/casen/desigualdad.json, una tabla larga (anio, ingreso, indicador, decil,
valor). construir_gold.py la pasa a public/data/gold/desigualdad.json.

    python python/casen/indicadores.py                     # calcula, valida y escribe silver
    python python/casen/indicadores.py --solo-validar      # calcula y valida, sin escribir
    python python/casen/indicadores.py --parquet /otra/carpeta

Necesita pandas y pyarrow (requirements-casen.txt).
"""

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from calculos import gini_ponderado, indices_por_decil  # noqa: E402
from config import cargar  # noqa: E402
from lago import silver  # noqa: E402

RAIZ = Path(__file__).resolve().parents[2]
FUENTE = "casen"
ARCHIVO = "desigualdad.json"
COLUMNAS = ["anio", "ingreso", "indicador", "decil", "valor"]


def hogares(personas, cfg):
    """Una fila por hogar (la del jefe de hogar), sin servicio doméstico puertas adentro."""
    jefe, domestico = cfg["jefe_de_hogar"], cfg["servicio_domestico"]
    return personas[(personas[jefe["columna"]] == jefe["valor"])
                    & (personas[domestico["columna"]] != domestico["valor"])]


def calcular_edicion(personas, anio, cfg):
    """Registros [{anio, ingreso, indicador, decil, valor}] de una edición."""
    tabla = hogares(personas, cfg)
    factor, decil = tabla[cfg["factor"]], tabla[cfg["decil"]]
    registros = []
    for ingreso, columna in cfg["ingresos"].items():
        valores = tabla[columna]
        con_decil = valores.notna() & decil.notna()
        por_decil = (valores[con_decil] * factor[con_decil]).groupby(decil[con_decil].astype(int)).sum()
        resultado = indices_por_decil({int(d): float(monto) for d, monto in por_decil.items()})
        registros += [{"anio": anio, "ingreso": ingreso, "indicador": "participacion", "decil": d, "valor": v}
                      for d, v in resultado["participacion"].items()]
        if ingreso not in cfg["con_gini_e_indices"]:
            continue
        registros.append({"anio": anio, "ingreso": ingreso, "indicador": "gini", "decil": None,
                          "valor": gini_ponderado(valores.tolist(), factor.tolist())})
        registros += [{"anio": anio, "ingreso": ingreso, "indicador": nombre, "decil": None, "valor": resultado[nombre]}
                      for nombre in ("indice_10_10", "indice_20_20", "indice_10_40")]
    return registros


def calcular(carpeta, cfg, leer=None):
    """Registros de todas las ediciones de cfg["ediciones"], leyendo <carpeta>/casen_<año>.parquet."""
    if leer is None:
        import pandas as pd
        leer = pd.read_parquet
    registros = []
    for anio in cfg["ediciones"]:
        ruta = Path(carpeta) / f"casen_{anio}.parquet"
        if not ruta.exists():
            raise FileNotFoundError(f"falta {ruta}: bájalo con  gh release download casen-data -D {carpeta}")
        registros += calcular_edicion(leer(ruta), anio, cfg)
    return registros


def diferencias_con_oficiales(registros, oficiales):
    """[(indicador, ingreso, año, decil, calculado, oficial)] de las cifras que, redondeadas a los decimales
    del informe, no son iguales a la oficial. Lista vacía: todo calza."""
    calculados = {(r["indicador"], r["ingreso"], r["anio"], r["decil"]): r["valor"] for r in registros}
    esperadas = []
    for indicador in ("gini", "indice_10_10", "indice_20_20", "indice_10_40"):
        for ingreso, valores in oficiales[indicador].items():
            esperadas += [(indicador, ingreso, anio, None, valor) for anio, valor in zip(oficiales["anios"], valores,
                                                                                         strict=True)]
    for ingreso, por_anio in oficiales["participacion"].items():
        for anio, valores in por_anio.items():
            esperadas += [("participacion", ingreso, int(anio), d, v) for d, v in enumerate(valores, start=1)]
    distintas = []
    for indicador, ingreso, anio, decil, oficial in esperadas:
        calculado = calculados.get((indicador, ingreso, anio, decil))
        decimales = oficiales["decimales"][indicador]
        if calculado is None or abs(round(calculado, decimales) - oficial) > 10 ** -(decimales + 3):
            distintas.append((indicador, ingreso, anio, decil, calculado, oficial))
    return distintas, len(esperadas)


def main(argumentos=None):
    parser = argparse.ArgumentParser(description="Indicadores de desigualdad de la CASEN a silver.")
    parser.add_argument("--parquet", default=str(RAIZ / "data" / "casen"), help="carpeta con casen_<año>.parquet")
    parser.add_argument("--solo-validar", action="store_true", help="calcula y valida, sin escribir silver")
    args = parser.parse_args(argumentos)

    cfg = cargar("casen")
    registros = calcular(args.parquet, cfg["indicadores"])
    distintas, total = diferencias_con_oficiales(registros, cfg["cifras_oficiales"])
    for indicador, ingreso, anio, decil, calculado, oficial in distintas:
        donde = f"{indicador} {ingreso} {anio}" + (f" decil {decil}" if decil else "")
        print(f"NO CALZA {donde}: calculado {calculado}, oficial {oficial}")
    if distintas:
        print(f"{len(distintas)} de {total} cifras oficiales no calzan: no se escribe nada.")
        return 1
    print(f"Las {total} cifras oficiales calzan.")
    if args.solo_validar:
        return 0
    cambio = silver.escribir(FUENTE, ARCHIVO, {
        "clave": "casen_desigualdad",
        "fuente": "Encuesta CASEN, Ministerio de Desarrollo Social y Familia (microdatos, release casen-data)",
        "nota": "Hogares sin servicio doméstico puertas adentro, con factor expr. Deciles de ingreso autónomo per "
                "cápita del hogar (dau). Gini entre hogares con ingreso mayor que cero. Metodología y cifras "
                "oficiales de validación en config/casen.yaml.",
        "unidad": "Gini (0 a 1); índices: veces; participación: % del ingreso total",
        "columnas": COLUMNAS,
        "registros": registros,
    }, compacto=False)
    print(f"data/silver/{FUENTE}/{ARCHIVO}: {'actualizado' if cambio else 'sin cambios'} ({len(registros)} registros)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
