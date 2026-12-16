"""Piezas comunes a todos los modelos: la muestra que se estima, las fechas del pronóstico y su formato."""

MESES_POR_PERIODO = {"M": 1, "T": 3}
DECIMALES = 4


def redondear(x):
    return round(float(x), DECIMALES)


def fechas_siguientes(ultima, pasos, frecuencia):
    """Las `pasos` fechas que siguen a `ultima` ('YYYY-MM-01'), mensuales ("M") o trimestrales ("T")."""
    salto = MESES_POR_PERIODO[frecuencia]
    anio, mes = int(ultima[:4]), int(ultima[5:7])
    fechas = []
    for _ in range(pasos):
        indice = anio * 12 + (mes - 1) + salto
        anio, mes = indice // 12, indice % 12 + 1
        fechas.append(f"{anio}-{mes:02d}-01")
    return fechas


def muestra(datos, desde, frecuencia):
    """(fechas, valores) desde `desde`, sin los vacíos de las puntas. Un vacío o un período que falta en
    medio es un error: los modelos suponen que los datos son seguidos."""
    puntos = [p for p in datos if p["date"] >= desde]
    while puntos and puntos[0]["value"] is None:
        puntos.pop(0)
    while puntos and puntos[-1]["value"] is None:
        puntos.pop()
    for anterior, actual in zip(puntos, puntos[1:], strict=False):
        if actual["value"] is None:
            raise ValueError(f"dato vacío en {actual['date']}")
        esperada = fechas_siguientes(anterior["date"], 1, frecuencia)[0]
        if actual["date"] != esperada:
            raise ValueError(f"falta el dato de {esperada}")
    return [p["date"] for p in puntos], [float(p["value"]) for p in puntos]


def camino(fechas, media, intervalos):
    """Pronóstico en el formato de gold: [{date, horizonte, value, bandas: {"68": [bajo, alto], ...}}].
    intervalos: {nivel: [(bajo, alto) por horizonte]}."""
    return [{"date": fecha, "horizonte": h + 1, "value": redondear(media[h]),
             "bandas": {str(nivel): [redondear(limites[h][0]), redondear(limites[h][1])]
                        for nivel, limites in intervalos.items()}}
            for h, fecha in enumerate(fechas)]
