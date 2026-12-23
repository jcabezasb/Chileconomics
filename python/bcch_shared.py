"""Registro de series del Banco Central de Chile (BDE) que usa el sitio.

Las series se describen en config/series/bcch.yaml (código, frecuencia y textos del catálogo, en un solo
lugar). Este módulo lee ese archivo y arma:

  SERIES_CONFIG     {clave: {"id": código BDE, "name": nombre, "frequency": D|M|T|A}}: lo que se descarga
  SERIES_CATALOGO   {clave: metadatos del catálogo (nombre, descripción, unidad, ...)}
  REGIONS           regiones con sus códigos; REGION_IDS y REGION_NOMBRES para recorrerlas
  COMERCIO_EXTERIOR {clave: {"grupo", "padre", "nombre"}} de las series de comercio exterior (padre: clave de
                    la serie que la contiene, o None; nombre: el corto, "Cobre"); construir_gold.py las deja
                    fuera de bcch_series.json y arma con ellas comercio_exterior.json

Cada clave queda en el lago de datos (data/bronze/bcch/, data/silver/bcch/ y
public/data/gold/bcch_series.json); el frontend las referencia por esa clave (src/data/bcch/seriesKeys.js).
Para agregar una serie, ver las instrucciones al comienzo de config/series/bcch.yaml.
"""

from datetime import date

from config import ErrorDeConfiguracion, cargar

_CONFIG = cargar("series/bcch")
CAMPOS_CATALOGO = ("nombre", "descripcion", "categoria", "unidad", "tipo_variacion", "sinonimos")

FUENTES = _CONFIG["fuentes"]
NATIONAL_SERIES = _CONFIG["nacionales"]
REGIONS = _CONFIG["regiones"]
REGION_IDS = [region["id"] for region in REGIONS]
REGION_NOMBRES = {region["id"]: region["nombre"] for region in REGIONS}
PIB_ACTIVITIES = {clave: actividad["codigo"] for clave, actividad in _CONFIG["actividades_pib_regional"].items()}
IED_REGION_GROUPS = {grupo: datos["segmento"] for grupo, datos in _CONFIG["ied_regional"]["grupos"].items()}

_EEE = _CONFIG["expectativas_pib"]
EEE_PIB_OLD_CODES = {int(anio): str(codigo) for anio, codigo in _EEE["codigos_antiguos"].items()}
EEE_FIRST_YEAR = _EEE["primer_anio"]
EEE_YEARS_AHEAD = _EEE["anios_adelante"]


def eee_pib_years(today=None):
    """Años proyectados que se sincronizan: desde el primero configurado hasta unos años adelante del actual."""
    return range(EEE_FIRST_YEAR, (today or date.today()).year + EEE_YEARS_AHEAD + 1)


def eee_pib_code(year):
    return _EEE["codigo"].format(anio=EEE_PIB_OLD_CODES.get(year, year))


def _rellenar(plantilla, valores):
    """Reemplaza {campo} en los textos de una plantilla (también dentro de las listas)."""
    if isinstance(plantilla, str):
        return plantilla.format_map(valores)
    if isinstance(plantilla, list):
        return [_rellenar(elemento, valores) for elemento in plantilla]
    if isinstance(plantilla, dict):
        return {clave: _rellenar(valor, valores) for clave, valor in plantilla.items()}
    return plantilla


def _entrada(clave, datos, region=None):
    """(clave, entrada) con el código, la frecuencia y los metadatos del catálogo de una serie."""
    faltan = [campo for campo in ("codigo", "frecuencia", "fuente", *CAMPOS_CATALOGO) if campo not in datos]
    if faltan:
        raise ErrorDeConfiguracion(f"config/series/bcch.yaml: a la serie {clave!r} le falta {', '.join(faltan)}")
    if datos["fuente"] not in FUENTES:
        raise ErrorDeConfiguracion(f"config/series/bcch.yaml: la serie {clave!r} usa la fuente desconocida "
                                   f"{datos['fuente']!r}")
    catalogo = {campo: datos[campo] for campo in CAMPOS_CATALOGO}
    catalogo.update(region=region, fuente=FUENTES[datos["fuente"]])
    return clave, {"id": datos["codigo"], "name": datos["nombre"], "frequency": datos["frecuencia"], "catalogo": catalogo}


def _series_regionales(region):
    valores = {**region, "nombre_min": region["nombre"].lower()}
    for plantilla_clave, plantilla in _CONFIG["plantillas_regionales"].items():
        yield _entrada(plantilla_clave.format_map(valores), _rellenar(plantilla, valores), region["id"])
    for actividad, datos in _CONFIG["actividades_pib_regional"].items():
        valores_actividad = {**valores, "actividad": actividad, "codigo_actividad": datos["codigo"],
                             "nombre_actividad": datos["nombre"]}
        for plantilla_clave, plantilla in _CONFIG["plantilla_actividad_regional"].items():
            yield _entrada(plantilla_clave.format_map(valores_actividad), _rellenar(plantilla, valores_actividad),
                           region["id"])


def _series_ied():
    ied = _CONFIG["ied_regional"]
    yield _entrada("ied_total", ied["total"])
    for grupo, datos in ied["grupos"].items():
        valores = {"grupo": grupo, "nombre": datos["nombre"], "nombre_min": datos["nombre"].lower()}
        entrada = {**_rellenar(ied["plantilla"], valores), "codigo": f"{ied['prefijo_codigo']}.{datos['segmento']}.A"}
        yield _entrada(f"ied_reg_{grupo}", entrada, grupo)


def _nombre_min(nombre):
    """'Cobre' -> 'cobre', sin tocar el resto (así 'Bienes (valor FOB)' conserva FOB)."""
    return nombre[:1].lower() + nombre[1:]


def _series_comercio_exterior():
    """(clave, entrada, ubicación) de cada serie de comercio exterior; la ubicación dice su grupo, la clave de la
    serie que la contiene y su nombre corto."""
    for grupo, datos in _CONFIG["comercio_exterior"].items():
        prefijo, series = datos["prefijo_clave"], datos["series"]
        for clave, serie in series.items():
            padre = serie["padre"]
            if padre is not None and padre not in series:
                raise ErrorDeConfiguracion(f"config/series/bcch.yaml: comercio_exterior.{grupo}.{clave} tiene un padre "
                                           f"que no existe: {padre!r}")
            dentro = f" Es parte de «{_nombre_min(series[padre]['nombre'])}»." if padre is not None else ""
            valores = {"clave": clave, "nombre": serie["nombre"], "nombre_min": _nombre_min(serie["nombre"]),
                       "dentro": dentro}
            propios = {campo: valor for campo, valor in serie.items() if campo not in ("nombre", "padre")}
            entrada = {**_rellenar(datos["plantilla"], valores), **propios}
            yield (f"{prefijo}{clave}", entrada,
                   {"grupo": grupo, "padre": None if padre is None else f"{prefijo}{padre}", "nombre": serie["nombre"]})


def _series_expectativas():
    for anio in eee_pib_years():
        entrada = {**_rellenar(_EEE["plantilla"], {"anio": anio}), "codigo": eee_pib_code(anio)}
        yield _entrada(f"eee_pib_{anio}", entrada)


def build_series_config():
    """Todas las series a sincronizar, en orden: {clave: {"id", "name", "frequency", "catalogo"}}."""
    entradas = [_entrada(clave, datos) for clave, datos in NATIONAL_SERIES.items()]
    for region in REGIONS:
        entradas += _series_regionales(region)
    entradas += _series_ied()
    entradas += _series_expectativas()
    entradas += [_entrada(clave, entrada) for clave, entrada, _ in _series_comercio_exterior()]
    series = dict(entradas)
    if len(series) != len(entradas):
        raise ErrorDeConfiguracion("config/series/bcch.yaml: hay claves de serie repetidas")
    return series


_SERIES = build_series_config()
SERIES_CONFIG = {clave: {campo: datos[campo] for campo in ("id", "name", "frequency")} for clave, datos in _SERIES.items()}
SERIES_CATALOGO = {clave: datos["catalogo"] for clave, datos in _SERIES.items()}
COMERCIO_EXTERIOR = {clave: ubicacion for clave, _, ubicacion in _series_comercio_exterior()}
