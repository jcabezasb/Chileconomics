"""Saltos: ¿el último dato de una serie es anormal comparado con la propia historia de la serie?

Cada serie se mide contra sí misma, no contra un límite común: un cambio de 3 puntos es enorme para el IPC
y normal para las exportaciones de cerezas. La pregunta es "¿cuántas veces más grande que lo habitual fue
este cambio?", medido en desviaciones estándar de los cambios de la serie.

Cómo se mide, paso a paso (los números están en config/calidad.yaml, sección saltos):

1. Qué cambio se mira, según el tipo de serie (elegir_metodo):
   - "log": series siempre positivas (índices, montos, precios): el cambio porcentual entre un dato y el
     anterior, en logaritmo (así subir 10% y bajar 10% pesan parecido).
     Si la serie tiene meses en cero o casi cero (la cereza fuera de temporada) se le suma un "piso" (5% de
     su nivel del último año) antes de calcular: si no, pasar de 0,01 a 0,24 sería un alza de 2.300%.
   - "dif": tasas (desempleo, tasas de interés, expectativas) y series que cambian de signo (balance fiscal,
     balanza comercial): la diferencia simple entre un dato y el anterior, en su propia unidad.
   - "escalonada": series que casi nunca se mueven y cuando lo hacen es de a saltos decididos por alguien
     (la TPM, la tasa de la Fed). Su desviación habitual es cero, así que cualquier decisión sería
     "infinitamente anormal": se revisan con el límite fijo en puntos de siempre.
2. Si la serie es estacional (mensual o trimestral, y el mes del año explica buena parte de sus cambios), se
   descuenta lo que suele cambiar en ese mes: la mediana del cambio del mismo mes en los últimos 5 años. Así
   la caída de cada enero en la construcción o el alza de cada diciembre en el comercio no avisan, pero un
   enero mucho peor que los enero de siempre sí.
3. Qué es "lo habitual": la mediana y la dispersión de esos cambios en la historia reciente (10 años en las
   mensuales y trimestrales, 1 año en las diarias, toda la historia en las anuales). La dispersión se mide
   con la mediana de las desviaciones absolutas (MAD), una desviación estándar "robusta": no se infla con
   unos pocos meses extremos como los de 2020, que de otro modo esconderían los saltos futuros. En las
   diarias se usa la desviación estándar común del último año, porque en los mercados la volatilidad va por
   rachas y lo anormal es respecto de la racha actual.
   En las series de temporada (estacionales y con piso, como la fruta) también se mide la dispersión de ese
   mismo mes en los años anteriores, y se usa la mayor de las dos: los meses sin exportaciones no varían nada y
   harían parecer anormal cualquier noviembre de cerezas.
4. El aviso salta cuando el cambio está a más de N desviaciones de lo habitual (5 en las mensuales,
   trimestrales y anuales; 6 en las diarias, que tienen colas más gordas).

Si la serie todavía tiene poca historia para medir su dispersión, se usa el límite fijo de siempre
(maximo_porcentual y maximo_puntos), igual que con las escalonadas.

docs/calidad-saltos.md (python/documentar_saltos.py) muestra el método de cada serie y los avisos que habría
dado desde 2016.
"""

import math

import numpy as np

ESCALA_MAD = 1.4826  # con datos normales, MAD x 1,4826 es la desviación estándar


def validos(puntos):
    return [p for p in puntos or [] if isinstance(p.get("value"), (int, float)) and not isinstance(p["value"], bool)
            and math.isfinite(p["value"])]


def _numero(valor, decimales=1):
    return f"{valor:+.{decimales}f}".replace(".", ",")


def _periodo(fecha, frecuencia):
    """Mes del año (mensuales) o trimestre (trimestrales): con qué se compara para descontar la estacionalidad."""
    return fecha[5:7] if frecuencia in ("M", "T") else None


def estacionalidad(fechas, cambios, frecuencia, anios=10):
    """Parte (0 a 1) de la varianza de los cambios que explica el mes (o trimestre) del año, en los últimos
    `anios` años. 0: el mes no importa; 1: todo el movimiento es el patrón de cada año."""
    if frecuencia not in ("M", "T") or not cambios:
        return 0.0
    por_anio = 12 if frecuencia == "M" else 4
    fechas, cambios = fechas[-anios * por_anio:], np.asarray(cambios[-anios * por_anio:], dtype=float)
    if len(cambios) < 3 * por_anio or np.var(cambios) == 0:
        return 0.0
    periodos = [_periodo(f, frecuencia) for f in fechas]
    medias = {p: cambios[[q == p for q in periodos]].mean() for p in set(periodos)}
    return float(np.var([medias[p] for p in periodos]) / np.var(cambios))


def _piso(valores, i, relativo):
    return relativo * float(np.mean(np.abs(valores[max(0, i - 12):i + 1])))


def elegir_metodo(puntos, frecuencia, tipo_variacion, cfg):
    """Cómo se mide el cambio de esta serie: {"medida", "piso", "estacional", "estacionalidad", "razon"}."""
    datos = validos(puntos)
    valores = np.array([p["value"] for p in datos], dtype=float)
    metodo = {"medida": "dif", "piso": False, "estacional": False, "estacionalidad": 0.0}
    if len(valores) < 3:
        return {**metodo, "razon": "muy pocos datos"}
    recientes = np.diff(valores[-(cfg["escalonada"]["ultimos"] + 1):])
    if np.mean(recientes == 0) >= cfg["escalonada"]["proporcion_sin_cambio"]:
        return {**metodo, "medida": "escalonada",
                "razon": f"{np.mean(recientes == 0):.0%} de los últimos cambios son cero: se mueve de a escalones"}
    if tipo_variacion == "diferencia":
        razon = "es una tasa o un saldo: se mide la diferencia en su unidad"
    elif (valores < 0).any():
        razon = "cambia de signo: se mide la diferencia en su unidad"
    else:
        metodo["medida"] = "log"
        promedio = float(np.mean(valores))
        casi_cero = (valores == 0).any() or (len(valores) > 24 and np.quantile(valores, 0.05) < 0.05 * promedio)
        metodo["piso"] = bool(casi_cero)
        razon = "siempre positiva: se mide el cambio porcentual" + (
            ", con piso porque tiene períodos en cero o casi cero" if casi_cero else "")
    fechas, cambios = _cambios_brutos(datos, metodo, cfg)
    metodo["estacionalidad"] = round(estacionalidad(fechas, cambios, frecuencia), 2)
    if metodo["estacionalidad"] >= cfg["estacionalidad_minima"]:
        metodo["estacional"] = True
        razon += f"; estacional (el mes del año explica el {metodo['estacionalidad']:.0%} de sus cambios)"
    return {**metodo, "razon": razon}


def _cambios_brutos(datos, metodo, cfg):
    valores = np.array([p["value"] for p in datos], dtype=float)
    fechas, cambios = [], []
    for i in range(1, len(valores)):
        antes, ahora = valores[i - 1], valores[i]
        if metodo["medida"] == "log":
            piso = _piso(valores, i, cfg["piso_relativo"]) if metodo["piso"] else 0.0
            if antes + piso <= 0 or ahora + piso <= 0:
                continue
            cambio = math.log((ahora + piso) / (antes + piso))
        else:
            cambio = ahora - antes
        fechas.append(datos[i]["date"])
        cambios.append(cambio)
    return fechas, cambios


def cambios(puntos, metodo, frecuencia, cfg):
    """[(fecha, cambio bruto, cambio ya sin la estacionalidad)] de la serie, en orden."""
    fechas, brutos = _cambios_brutos(validos(puntos), metodo, cfg)
    if not metodo["estacional"]:
        return list(zip(fechas, brutos, brutos, strict=True))
    salida, historia = [], {}
    for fecha, cambio in zip(fechas, brutos, strict=True):
        previos = historia.setdefault(_periodo(fecha, frecuencia), [])
        if len(previos) >= 3:  # con menos de 3 años del mismo mes no hay "lo habitual en ese mes"
            salida.append((fecha, cambio, cambio - float(np.median(previos[-cfg["anios_estacionales"]:]))))
        previos.append(cambio)
    return salida


def _mad(valores):
    return ESCALA_MAD * float(np.median(np.abs(valores - np.median(valores))))


def _del_mismo_mes(serie, fecha, metodo, frecuencia, cfg):
    """Series de temporada (estacionales y con piso): los cambios ajustados de ese mismo mes en los años
    anteriores que entran en la ventana. None en las demás series o si hay muy pocos años."""
    if not (metodo["piso"] and metodo["estacional"]):
        return None
    ventana = cfg["ventana"].get(frecuencia) or len(serie)
    mes = _periodo(fecha, frecuencia)
    mismos = [ajustado for f, _, ajustado in serie[-ventana:] if _periodo(f, frecuencia) == mes]
    return np.array(mismos, dtype=float) if len(mismos) >= cfg["anios_estacionales"] else None


def _desviaciones(historia, valor, frecuencia, cfg, mismo_mes=None):
    """Cuántas desviaciones de lo habitual está `valor`, o None si la historia no alcanza. Con `mismo_mes`
    (series de temporada), la dispersión es al menos la de ese mes en otros años."""
    ventana = cfg["ventana"].get(frecuencia)
    if ventana:
        historia = historia[-ventana:]
    if len(historia) < cfg["minimo_datos"][frecuencia]:
        return None
    centro = float(np.median(historia))
    if cfg["escala"].get(frecuencia) == "desviacion_estandar":
        escala = float(np.std(historia))
    else:
        escala = _mad(historia)
        if escala == 0:
            escala = float(np.std(historia))
    if mismo_mes is not None:
        escala = max(escala, _mad(mismo_mes))
    return (valor - centro) / escala if escala > 0 else None


def historial(puntos, frecuencia, metodo, cfg, desde=None):
    """[(fecha, cambio bruto, desviaciones)] de cada dato desde `desde`, cada uno medido con la historia que
    había hasta el dato anterior (como si la revisión hubiera corrido ese día)."""
    serie = cambios(puntos, metodo, frecuencia, cfg)
    ajustados = np.array([ajustado for _, _, ajustado in serie], dtype=float)
    salida = []
    for i, (fecha, bruto, ajustado) in enumerate(serie):
        if desde and fecha < desde:
            continue
        z = _desviaciones(ajustados[:i], ajustado, frecuencia, cfg, _del_mismo_mes(serie[:i], fecha, metodo, frecuencia, cfg))
        if z is not None:
            salida.append((fecha, bruto, z))
    return salida


def _valor(valor):
    return f"{valor:,.2f}".replace(",", "_").replace(".", ",").replace("_", ".")


def describir_cambio(bruto, metodo, antes, ahora):
    if metodo["medida"] == "log" and not metodo["piso"]:
        return f"cambió {_numero((math.exp(bruto) - 1) * 100)}% respecto del dato anterior"
    if metodo["medida"] == "log":
        return f"pasó de {_valor(antes)} a {_valor(ahora)}"
    return f"cambió {_numero(bruto, 2)} respecto del dato anterior"


def evaluar(puntos, frecuencia, metodo, cfg):
    """Desviaciones del último dato: (fecha, z, texto), o None si la historia no alcanza para medirlas."""
    if metodo["medida"] == "escalonada":
        return None
    serie = cambios(puntos, metodo, frecuencia, cfg)
    if not serie or serie[-1][0] != validos(puntos)[-1]["date"]:
        return None
    fecha, bruto, ajustado = serie[-1]
    z = _desviaciones(np.array([a for _, _, a in serie[:-1]], dtype=float), ajustado, frecuencia, cfg,
                      _del_mismo_mes(serie[:-1], fecha, metodo, frecuencia, cfg))
    if z is None:
        return None
    anterior, ultimo = validos(puntos)[-2:]
    texto = describir_cambio(bruto, metodo, anterior["value"], ultimo["value"])
    if metodo["estacional"]:
        texto += " (descontado lo habitual en esa época del año)"
    return fecha, z, f"{texto}: {abs(z):.1f} veces su variación habitual".replace(".", ",")
