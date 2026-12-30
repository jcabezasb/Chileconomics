"""Escribe docs/catalogo.md: el catálogo del lago en tablas legibles, para revisarlo sin leer código.

No se edita a mano: los textos se cambian en python/catalogo.py (series) y python/construir_gold.py
(indicadores) y después se corre este script. Una prueba avisa si el documento quedó desactualizado.

Las series regionales y de IED regional usan plantillas: se muestra la Región Metropolitana como
ejemplo (el texto es el mismo para las 16 regiones).

Uso: npm run catalogo:documento
"""

import sys
from pathlib import Path

import catalogo
import construir_gold
import semaforo
from bcch_shared import COMERCIO_EXTERIOR
from lago import rutas

DOCUMENTO = Path(rutas.RAIZ) / "docs" / "catalogo.md"
FRECUENCIAS = {"D": "diaria", "M": "mensual", "T": "trimestral", "A": "anual"}
CATEGORIAS = {
    "cuentas_nacionales": "Cuentas nacionales", "actividad": "Actividad (IMACEC)", "precios": "Precios",
    "mercado_laboral": "Mercado laboral", "tipo_de_cambio": "Tipo de cambio", "materias_primas": "Materias primas",
    "tasas_de_interes": "Tasas de interés", "poblacion": "Población", "expectativas": "Expectativas",
}

ENCABEZADO = """# Catálogo de datos

> Archivo generado por `npm run catalogo:documento` a partir de `config/series/*.yaml` (textos de cada
> serie), `config/semaforo.yaml` (umbrales) y `python/construir_gold.py` (indicadores). No se edita a
> mano: si un texto está mal, se corrige allá.

Qué es cada serie del lago de datos, en qué unidad viene y cómo se compara. Lo usan la sección de
datos, el chatbot (para encontrar la serie correcta y explicarla) y quien revise los datos.

**Cómo se compara (columna «Variación»):** *porcentual* para niveles e índices («el dólar subió 3%»);
*diferencia* para tasas, porcentajes y saldos que pueden cambiar de signo («el desempleo subió 0,5
puntos»).

## Para revisar (economista)

Las descripciones las redactó Claude y conviene que las valide un economista, sobre todo:

1. **Textos para el público.** ¿Se entienden sin formación en economía? ¿Falta contexto (por ejemplo,
   por qué importa el cobre o qué significa que suba el TCR)?
2. **Unidades.** Verificadas contra los datos: IPC base 2023 = 100, IMACEC 2018 = 100, TCR 1986 = 100,
   población en personas, fuerza de trabajo regional en miles. Las de cuentas nacionales vienen del
   Banco Central sin cambios.
3. **Sinónimos.** Son las palabras con que el chatbot encontrará cada serie: ¿faltan formas comunes de
   preguntar (por ejemplo, «la UF», «el dólar hoy»)?
4. **Indicadores calculados.** ¿Las fórmulas son las que usarías? (inflación por rezago de 12
   observaciones, crecimiento del PIB contra el mismo trimestre, PIB per cápita con la suma de 4
   trimestres).
5. **Semáforo.** Los umbrales (al final de este documento) ya están revisados; si cambian, se ajustan en
   `config/semaforo.yaml`.
6. **Series sin datos.** Algunas series están configuradas pero el Banco Central no publica datos
   (marcadas «sin datos» abajo): minería en regiones donde casi no hay.
"""


def _celda(texto):
    return str(texto if texto is not None else "").replace("|", "\\|").replace("\n", " ")


def _tabla(columnas, filas):
    lineas = ["| " + " | ".join(columnas) + " |", "|" + "---|" * len(columnas)]
    lineas += ["| " + " | ".join(_celda(c) for c in fila) + " |" for fila in filas]
    return "\n".join(lineas)


def _fila_serie(e):
    datos = "" if e["desde"] else " *(sin datos)*"
    return [f"`{e['clave']}`", e["nombre"] + datos, e["unidad"], FRECUENCIAS[e["frecuencia"]], e["tipo_variacion"],
            e["descripcion"], ", ".join(e["sinonimos"])]


COLUMNAS_SERIE = ["Clave", "Nombre", "Unidad", "Frecuencia", "Variación", "Descripción", "Sinónimos"]


def documento():
    entradas = catalogo.construir_catalogo()
    nacionales = [e for e in entradas if e["clave"] in catalogo.NACIONALES]
    partes = [ENCABEZADO]

    partes.append("## Series nacionales del Banco Central\n")
    for categoria, titulo in CATEGORIAS.items():
        filas = [_fila_serie(e) for e in nacionales if e["categoria"] == categoria]
        if filas:
            partes.append(f"### {titulo}\n\n{_tabla(COLUMNAS_SERIE, filas)}\n")

    # Solo los años con datos: los que se piden dependen de la fecha de hoy, y el documento no debe cambiar con el año.
    eee = [e for e in entradas if e["clave"].startswith("eee_pib_") and e["desde"]]
    partes.append("### Encuesta de Expectativas Económicas\n\nUna serie por año proyectado "
                  f"(`eee_pib_{eee[0]['clave'][-4:]}` a `eee_pib_{eee[-1]['clave'][-4:]}`). Ejemplo:\n\n"
                  + _tabla(COLUMNAS_SERIE, [_fila_serie(eee[-1])]) + "\n")

    ejemplo = [e for e in entradas if e["region"] == "RM" and not e["clave"].startswith("ied_")]
    partes.append("## Series regionales\n\nMismo texto para las 16 regiones (en la clave cambia `RM` por el "
                  "código de la región). Ejemplo, Región Metropolitana:\n\n"
                  + _tabla(COLUMNAS_SERIE, [_fila_serie(e) for e in ejemplo]) + "\n")
    ied = [e for e in entradas if e["clave"] == "ied_total" or e["clave"].startswith("ied_reg_")]
    partes.append("## Inversión extranjera directa por región\n\n"
                  + _tabla(COLUMNAS_SERIE, [_fila_serie(e) for e in ied]) + "\n")

    eeuu = [e for e in entradas if e["archivo"].startswith("mercados_eeuu/")]
    partes.append("## Mercados de EE.UU.\n\n" + _tabla(COLUMNAS_SERIE + ["Fuente"],
                                                       [_fila_serie(e) + [e["fuente"]] for e in eeuu]) + "\n")

    dipres = [e for e in entradas if e["clave"].startswith("dipres_")]
    if dipres:
        partes.append("## Finanzas públicas (DIPRES)\n\nUna serie mensual por partida, en "
                      f"{dipres[0]['unidad']}. La descripción indica a qué partida pertenece.\n\n"
                      + _tabla(["Clave", "Partida", "Variación", "Descripción"],
                               [[f"`{e['clave']}`", e["nombre"], e["tipo_variacion"], e["descripcion"]] for e in dipres])
                      + "\n")

    comercio = [e for e in entradas if e["clave"] in COMERCIO_EXTERIOR]
    partes.append("## Comercio exterior de bienes\n\nMensual, en millones de dólares, desde 2003. Llegan hasta silver; "
                  "el sitio todavía no las muestra. Exportaciones por sector y producto (`expo_`), importaciones por "
                  "tipo de bien (`impo_`) y exportaciones según la clasificación CUCI (`expo_cuci_`). La descripción "
                  "dice de qué serie es parte cada una.\n\n"
                  + _tabla(["Clave", "Nombre", "Unidad", "Descripción"],
                           [[f"`{e['clave']}`", e["nombre"] + ("" if e["desde"] else " *(sin datos)*"), e["unidad"],
                             e["descripcion"]] for e in comercio]) + "\n")

    tablas = [e for e in entradas if e["tipo"] == "tabla"]
    partes.append("## Tablas\n\nDatos con varias dimensiones (país, sector, edición), en formato largo: "
                  "una fila por dato.\n\n" + _tabla(["Clave", "Nombre", "Unidad", "Frecuencia", "Descripción"],
                                                    [[f"`{e['clave']}`", e["nombre"], e["unidad"],
                                                      FRECUENCIAS[e["frecuencia"]], e["descripcion"]] for e in tablas]) + "\n")

    filas = []
    for ident, nombre, descripcion, formula, unidad, frecuencia, _origen, _ in construir_gold._definiciones():
        regional = ident.startswith("pib_per_capita_") or (ident.startswith("pib_reg_") and ident.endswith("_var12m"))
        if regional and "_RM" not in ident:
            continue
        filas.append([f"`{ident}`", nombre, unidad, FRECUENCIAS[frecuencia], formula, descripcion])
    partes.append("## Indicadores calculados (gold)\n\nLos calcula `python/construir_gold.py` con las fórmulas de "
                  "`python/calculos.py`. Los indicadores regionales (crecimiento del PIB y PIB per cápita) se "
                  "muestran solo para la Región Metropolitana (igual para las 16). Además, `pib_per_capita.json` trae "
                  "el PIB per cápita del último año móvil (nacional y ranking de regiones).\n\n"
                  + _tabla(["Id", "Nombre", "Unidad", "Frecuencia", "Fórmula", "Descripción"], filas) + "\n")
    unidades = {d[0]: d[4] for d in construir_gold._definiciones()}
    filas = []
    for c in semaforo.CRITERIOS:
        rangos = semaforo.rangos_en_texto(c, unidades[c["indicador"]])
        filas.append([c["nombre"], f"`{c['indicador']}`", semaforo.RESUMENES[c["resumen"]],
                      rangos["verde"], rangos["amarillo"], rangos["rojo"], c["fundamento"]])
    partes.append("## Semáforo\n\nEl color lo decide una regla fija de `python/semaforo.py` con los umbrales de "
                  "`config/semaforo.yaml`. Un valor justo en un límite cuenta para el mejor de los dos colores.\n\n"
                  + _tabla(["Tema", "Indicador", "Se mira", "Verde", "Amarillo", "Rojo", "Fundamento"], filas) + "\n")
    return "\n".join(partes)


def main():
    texto = documento()
    cambio = not DOCUMENTO.exists() or DOCUMENTO.read_text(encoding="utf-8") != texto
    DOCUMENTO.write_text(texto, encoding="utf-8")
    print(f"{DOCUMENTO.relative_to(rutas.RAIZ)}: {'actualizado' if cambio else 'sin cambios'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
