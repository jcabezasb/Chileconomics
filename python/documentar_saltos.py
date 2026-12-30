"""Escribe docs/calidad-saltos.md: cómo se revisa cada serie en busca de datos anormales y qué avisos habría
dado desde 2016.

El método de cada serie lo elige python/saltos.py según sus datos (qué cambio se mide, si se descuenta la
estacionalidad) y los números están en config/calidad.yaml. Este documento los muestra serie por serie,
junto con una prueba hacia atrás: cada dato desde 2016 medido con la historia que había ese día, como si la
revisión hubiera corrido entonces. Sirve para calibrar los umbrales y para ver si los avisos tienen sentido.

No se edita a mano. Lo regenera la sincronización de datos (cambia cuando llegan datos nuevos).

Uso: npm run calidad:documento
"""

import sys
from collections import Counter, defaultdict
from pathlib import Path

import calidad
import saltos
from config import cargar
from lago import rutas
from lago.archivos import leer_json

DOCUMENTO = Path(rutas.RAIZ) / "docs" / "calidad-saltos.md"
DESDE = "2016-01-01"
FRECUENCIAS = {"D": "diaria", "M": "mensual", "T": "trimestral", "A": "anual"}
MEDIDAS = {"log": "% (log)", "dif": "diferencia", "escalonada": "escalonada (límite fijo)"}
MAXIMO_FECHAS = 8


def _metodo_corto(metodo):
    partes = [MEDIDAS[metodo["medida"]]]
    if metodo["piso"]:
        partes.append("con piso")
    if metodo["estacional"]:
        partes.append(f"estacional ({metodo['estacionalidad']:.0%})")
    return ", ".join(partes)


def _celda(texto):
    return str(texto).replace("|", "\\|").replace("\n", " ")


def _tabla(columnas, filas):
    lineas = ["| " + " | ".join(columnas) + " |", "|" + "---|" * len(columnas)]
    lineas += ["| " + " | ".join(_celda(c) for c in fila) + " |" for fila in filas]
    return "\n".join(lineas)


def revisar_serie(entrada, cfg):
    """{"metodo", "avisos": [(fecha, desviaciones)], "medible": bool} de una serie."""
    puntos = calidad._datos_de_silver(entrada["archivo"])
    frecuencia = entrada["frecuencia"]
    metodo = saltos.elegir_metodo(puntos, frecuencia, entrada.get("tipo_variacion"), cfg)
    if metodo["medida"] == "escalonada":
        return {"metodo": metodo, "avisos": [], "medible": False}
    medidos = saltos.historial(puntos, frecuencia, metodo, cfg, desde=DESDE)
    limite = cfg["desviaciones"][frecuencia]
    avisos = [(fecha, z) for fecha, _, z in medidos if abs(z) > limite]
    return {"metodo": metodo, "avisos": avisos, "medible": bool(medidos)}


def _fechas(avisos, frecuencia):
    corte = 10 if frecuencia == "D" else 7
    texto = ", ".join(f"{fecha[:corte]} ({z:+.1f})".replace(".", ",") for fecha, z in avisos[:MAXIMO_FECHAS])
    return texto + (f" y {len(avisos) - MAXIMO_FECHAS} más" if len(avisos) > MAXIMO_FECHAS else "")


def documento(catalogo=None, cfg=None):
    cfg = cfg or cargar("calidad")["saltos"]
    catalogo = catalogo if catalogo is not None else (
        leer_json(Path(rutas.SILVER) / "catalogo.json") or {}).get("series", [])
    series = [e for e in catalogo if e.get("tipo") == "serie" and e.get("desde")]
    ignoradas = [e for e in series if calidad.salto_ignorado(e["clave"], cfg)]
    revisadas = [(e, revisar_serie(e, cfg)) for e in series if not calidad.salto_ignorado(e["clave"], cfg)]

    por_anio, por_frecuencia = Counter(), Counter()
    for entrada, r in revisadas:
        for fecha, _ in r["avisos"]:
            por_anio[fecha[:4]] += 1
            por_frecuencia[entrada["frecuencia"]] += 1
    anios = sorted(por_anio)
    metodos = Counter(_metodo_corto(r["metodo"]).split(", estacional")[0]
                      + (", estacional" if r["metodo"]["estacional"] else "") for _, r in revisadas)

    partes = [f"""# Revisión de saltos: cómo se revisa cada serie

> Archivo generado por `npm run calidad:documento` (`python/documentar_saltos.py`) con los datos de silver.
> El método está en `python/saltos.py` y los números en `config/calidad.yaml` (sección `saltos`). No se edita
> a mano.

Después de cada sincronización, `python/calidad.py` mira el último dato de cada serie y los que llegaron o
cambiaron en los últimos {cfg['dias_recientes']} días, y avisa (en el issue "Avisos de datos") si alguno es **muy anormal comparado con la historia de esa misma serie**: si su cambio respecto
del dato anterior está a más de N desviaciones de lo habitual. Un cambio de 3 puntos es enorme para el IPC y
normal para las exportaciones de cerezas; por eso cada serie se mide contra sí misma.

## Cómo se mide

1. **Qué cambio se mira** (columna «Método»):
   - **% (log)**: series siempre positivas (índices, montos, precios). Cambio porcentual respecto del dato
     anterior, en logaritmo.
   - **con piso**: series positivas con períodos en cero o casi cero (fruta fuera de temporada). Se les suma
     un piso ({cfg['piso_relativo']:.0%} de su nivel del último año) para que pasar de 0,01 a 0,24 no sea un
     alza de 2.300%.
   - **diferencia**: tasas y series que cambian de signo. Diferencia simple, en su unidad.
   - **escalonada**: se mueven de a escalones decididos por alguien (TPM, tasa de la Fed). Su variación
     habitual es cero, así que se revisan con un límite fijo en puntos.
2. **estacional (x%)**: si el mes (o trimestre) del año explica al menos el
   {cfg['estacionalidad_minima']:.0%} de los cambios de una serie, se le descuenta lo que suele cambiar ese mes
   (mediana de los últimos {cfg['anios_estacionales']} años). El porcentaje es esa parte explicada.
3. **Lo habitual**: mediana y dispersión de los cambios en la historia reciente (diarias: {cfg['ventana']['D']}
   datos; mensuales: {cfg['ventana']['M']}; trimestrales: {cfg['ventana']['T']}; anuales: toda la historia).
   La dispersión es la mediana de las desviaciones absolutas (MAD × 1,4826, una desviación estándar que no se
   infla con unos pocos datos extremos); en las diarias, la desviación estándar común del último año.
   En las series de temporada (con piso y estacionales, como la fruta) se usa la dispersión de ese mismo mes en
   otros años si es mayor: los meses sin exportaciones no varían y harían parecer anormal cualquier noviembre.
4. **Cuándo avisa**: a más de {cfg['desviaciones']['M']} desviaciones en mensuales, trimestrales y anuales, y
   de {cfg['desviaciones']['D']} en las diarias. Las series con poca historia usan el límite fijo de antes.

## Prueba hacia atrás (desde 2016)

Cada dato desde 2016 medido con la historia que había hasta el dato anterior, como si la revisión hubiera
corrido ese día. Los avisos de una serie aparecen en su fila, con las desviaciones entre paréntesis (signo:
subió o bajó).

**Avisos por año:** {", ".join(f"{a}: {por_anio[a]}" for a in anios) or "ninguno"}.

**Por frecuencia:** {", ".join(f"{FRECUENCIAS[f]} {n}" for f, n in sorted(por_frecuencia.items()))}.

**Métodos:** {"; ".join(f"{m}: {n}" for m, n in metodos.most_common())}.
"""]

    grupos = defaultdict(list)
    for entrada, r in revisadas:
        grupos[entrada.get("categoria") or "otras"].append((entrada, r))
    for categoria in sorted(grupos):
        filas = []
        for entrada, r in sorted(grupos[categoria], key=lambda x: (-len(x[1]["avisos"]), x[0]["clave"])):
            m = r["metodo"]
            avisos = (_fechas(r["avisos"], entrada["frecuencia"]) if r["avisos"]
                      else "—" if r["medible"] or m["medida"] == "escalonada" else "poca historia: límite fijo")
            filas.append([f"`{entrada['clave']}`", entrada.get("nombre", ""), FRECUENCIAS[entrada["frecuencia"]],
                          _metodo_corto(m), m["razon"], len(r["avisos"]), avisos])
        total = sum(len(r["avisos"]) for _, r in grupos[categoria])
        partes.append(f"## {categoria.replace('_', ' ').capitalize()} ({len(filas)} series, {total} avisos)\n\n"
                      + _tabla(["Clave", "Serie", "Frecuencia", "Método", "Por qué", "Avisos", "Cuándo"], filas)
                      + "\n")

    partes.append("## Series que no se revisan\n\nPor qué, en `config/calidad.yaml` (`saltos.ignorar`): "
                  + ", ".join(f"`{e['clave']}`" for e in sorted(ignoradas, key=lambda e: e["clave"])) + ".\n")
    return "\n".join(partes)


def main():
    texto = documento()
    cambio = not DOCUMENTO.exists() or DOCUMENTO.read_text(encoding="utf-8") != texto
    DOCUMENTO.write_text(texto, encoding="utf-8")
    print(f"{DOCUMENTO.relative_to(rutas.RAIZ)}: {'actualizado' if cambio else 'sin cambios'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
