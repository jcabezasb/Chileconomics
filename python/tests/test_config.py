"""Pruebas de la configuración (config/*.yaml): un error al editar un YAML debe aparecer aquí, en el CI,
y no en la sincronización de datos."""

from pathlib import Path

import pytest

import bcch_shared
import config
import construir_gold
import import_dipres
import import_mercados_eeuu
import semaforo
from catalogo import FRECUENCIAS, TIPOS_VARIACION

CAMPOS_SERIE = ("nombre", "descripcion", "categoria", "unidad", "tipo_variacion", "sinonimos")


def test_every_yaml_file_loads():
    archivos = sorted(Path(config.CARPETA).rglob("*.yaml"))
    assert archivos
    for archivo in archivos:
        nombre = archivo.relative_to(config.CARPETA).with_suffix("").as_posix()
        assert isinstance(config.cargar(nombre), dict), nombre


def test_missing_file_gives_a_clear_error():
    with pytest.raises(config.ErrorDeConfiguracion, match="No existe config/no_existe.yaml"):
        config.cargar("no_existe")


def test_cargar_returns_a_copy():
    config.cargar("fuentes")["comun"]["timeout_segundos"] = -1
    assert config.cargar("fuentes")["comun"]["timeout_segundos"] > 0


def test_sources_inherit_common_values():
    for nombre in ("bcch", "ied_paises", "proyecciones", "dipres", "mercados_eeuu"):
        fuente = config.fuente(nombre)
        assert fuente["timeout_segundos"] > 0
        assert fuente["user_agent"]
    assert config.fuente("ied_paises")["user_agent"] != config.fuente("dipres")["user_agent"]  # se puede reemplazar


def test_bcch_series_are_complete():
    for clave, serie in bcch_shared.SERIES_CONFIG.items():
        assert serie["id"] and serie["name"], clave
        assert serie["frequency"] in FRECUENCIAS, clave
        meta = bcch_shared.SERIES_CATALOGO[clave]
        for campo in CAMPOS_SERIE:
            assert meta[campo], (clave, campo)
        assert meta["tipo_variacion"] in TIPOS_VARIACION, clave
        assert "{" not in meta["nombre"] + meta["descripcion"] + serie["id"], f"plantilla sin completar en {clave}"


def test_bcch_codes_are_unique():
    codigos = [serie["id"] for serie in bcch_shared.SERIES_CONFIG.values()]
    repetidos = {codigo for codigo in codigos if codigos.count(codigo) > 1}
    assert not repetidos


def test_regions_have_all_their_codes_as_text():
    campos = {"id", "nombre", "codigo_pib", "codigo_poblacion", "codigo_fuerza_trabajo", "codigo_empleo",
              "segmento_actividades"}
    assert len(bcch_shared.REGIONS) == 16
    for region in bcch_shared.REGIONS:
        assert set(region) == campos, region
        # Un código como 08 sin comillas podría leerse como número: todos deben ser texto.
        assert all(isinstance(valor, str) and valor for valor in region.values()), region


def test_us_series_cover_every_column_downloaded():
    descargadas = (set(import_mercados_eeuu.TREASURY_NOMINAL) | set(import_mercados_eeuu.TREASURY_REAL)
                   | set(import_mercados_eeuu.FRED) | {"effr", "fed_low", "fed_high"})
    eeuu = config.cargar("series/mercados_eeuu")
    assert descargadas == set(eeuu["series"])
    for clave, serie in eeuu["series"].items():
        assert serie["fuente"] in eeuu["fuentes"], clave
        assert serie["tipo_variacion"] in TIPOS_VARIACION, clave


def test_dipres_tree_ids_are_unique_and_rows_are_complete():
    partidas = list(import_dipres.walk(import_dipres.TREE)) + import_dipres.EXTRA
    ids = [p["id"] for p in partidas]
    assert len(ids) == len(set(ids))
    for partida in partidas:
        if partida["sum_of_children"]:
            assert partida["children"] and partida["source"] is None, partida["id"]
        else:
            assert partida["source"]["sheet"] in ("Total", "IngTrib") and partida["source"]["label"], partida["id"]
    assert set(config.cargar("dipres")["saldos"]) <= set(ids)


def test_traffic_light_criteria_are_consistent():
    indicadores = {definicion[0] for definicion in construir_gold._definiciones()}
    assert isinstance(semaforo.MESES_HISTORIA, int) and semaforo.MESES_HISTORIA >= 12
    for criterio in semaforo.CRITERIOS:
        assert criterio["indicador"] in indicadores, criterio["id"]
        assert criterio["resumen"] in semaforo.RESUMENES, criterio["id"]
        (verde_min, verde_max), (amarillo_min, amarillo_max) = criterio["verde"], criterio["amarillo"]
        # El amarillo contiene al verde.
        assert amarillo_min is None or (verde_min is not None and amarillo_min <= verde_min), criterio["id"]
        assert amarillo_max is None or (verde_max is not None and verde_max <= amarillo_max), criterio["id"]
        assert criterio["fundamento"]


def test_credenciales_solo_a_bcentral():
    url = config.cargar("fuentes")["bcch"]["api_url"]
    assert config.url_para_credenciales(url) == url
    for mala in [
        "http://si3.bcentral.cl/x",                 # sin https
        "https://bcentral.cl.otro.com/x",           # otro dominio que empieza igual
        "https://otrobcentral.cl/x",                # otro dominio que termina igual
        "si3.bcentral.cl/x",                        # sin esquema
        "https://otro.com\\@si3.bcentral.cl/x",     # ambigua: cada librería lee otro servidor
        "https://usuario@si3.bcentral.cl/x",        # usuario dentro de la URL
        "https://si3.bcentral.cl:8443/x",           # otro puerto
        "https://si3.bcentral.cl /x",               # espacios
    ]:
        with pytest.raises(config.ErrorDeConfiguracion):
            config.url_para_credenciales(mala)


def test_tolerancia_de_fallas_del_banco_central():
    # Con 1 o más, una caída total del Banco Central no detendría la sincronización.
    assert 0 <= config.fuente("bcch")["maximo_proporcion_fallidas"] < 1
