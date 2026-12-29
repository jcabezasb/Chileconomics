"""Pruebas del índice del lago (publicar_lago.py): catálogo de las tres capas y días con versiones."""

import json
import os
import subprocess
from pathlib import Path

import pytest

import publicar_lago as lago_indice
from config import CARPETA, cargar


def test_coincide_con_comodines_y_exclusiones():
    patrones = ["silver/bcch/*", "!silver/bcch/expo_*"]
    assert lago_indice.coincide("silver/bcch/dolar", patrones)
    assert not lago_indice.coincide("silver/bcch/expo_total", patrones)
    assert not lago_indice.coincide("silver/dipres/partidas", patrones)
    assert not lago_indice.coincide("silver/bcch/dolar", [])
    # El único comodín es *, igual que en el sitio (lagoView.js): los demás signos son texto.
    assert not lago_indice.coincide("silver/bcch/dolar", ["silver/bcch/dola?"])
    assert not lago_indice.coincide("silver/bcch/dolar", ["silver/bcch/dola[r]"])


def test_huella_igual_a_la_de_git():
    # git hash-object de un archivo con "hola\n".
    assert lago_indice.huella_git(b"hola\n") == "5c1b14949828006ed75a3e8858957f86a2f7e2eb"


def test_un_dia_es_version_solo_si_el_archivo_termino_distinto():
    estados = [("2026-12-01", "c1", {"a": "1", "b": "1"}),
               ("2026-12-02", "c2", {"a": "1", "b": "1"}),   # nada cambió: no es un día con versiones
               ("2026-12-03", "c3", {"a": "2", "b": "1", "nuevo": "1"}),
               ("2026-12-04", None, {"a": "2", "b": "2", "nuevo": "1"})]
    assert lago_indice.armar_versiones(estados, ["a", "b", "nuevo"]) == {
        "dias": [["2026-12-01", "c1"], ["2026-12-03", "c3"], ["2026-12-04", None]],
        "cambios": {"a": [0, 1], "b": [0, 2], "nuevo": [1]},
        "retiros": {},
    }


def test_una_tabla_que_se_retira_y_vuelve_anota_su_ausencia():
    estados = [("2026-12-01", "c1", {"a": "1", "b": "1"}),
               ("2026-12-02", "c2", {"b": "1"}),
               ("2026-12-03", "c3", {"b": "2"}),
               ("2026-12-04", "c4", {"a": "1", "b": "2"})]  # vuelve igual que antes: es un cambio
    assert lago_indice.armar_versiones(estados, ["a", "b"]) == {
        "dias": [["2026-12-01", "c1"], ["2026-12-02", "c2"], ["2026-12-03", "c3"], ["2026-12-04", "c4"]],
        "cambios": {"a": [0, 3], "b": [0, 2]},
        "retiros": {"a": [1]},
    }


@pytest.fixture
def repositorio(tmp_path, monkeypatch):
    """Repositorio de git temporal con un archivo de silver; publicar(fecha, valor) hace un commit."""
    def git(*argumentos, fecha="2026-12-01T12:00:00Z"):
        entorno = {"GIT_AUTHOR_DATE": fecha, "GIT_COMMITTER_DATE": fecha, "PATH": os.environ["PATH"],
                   "HOME": str(tmp_path)}
        return subprocess.run(["git", "-c", "user.name=p", "-c", "user.email=p@p", "-c", "commit.gpgsign=false",
                               *argumentos], cwd=tmp_path, check=True, capture_output=True, text=True, env=entorno).stdout
    git("init", "-b", "main")
    archivo = tmp_path / "data" / "silver" / "x.json"
    archivo.parent.mkdir(parents=True)
    monkeypatch.setattr(lago_indice.rutas, "RAIZ", tmp_path)

    def publicar(fecha, valor):
        archivo.write_text(valor)
        git("add", ".")
        git("commit", "-m", "datos", fecha=fecha)
        return git("rev-parse", "HEAD").strip()
    return archivo, publicar


def test_versiones_desde_git_usan_el_ultimo_commit_de_cada_dia(repositorio):
    archivo, publicar = repositorio
    publicar("2026-12-01T10:00:00Z", "1")
    segundo = publicar("2026-12-02T01:30:00Z", "2")  # 22:30 del 1 en Chile
    # Los días son los de Chile: a las 22:30 (UTC-3) en UTC ya es el día siguiente.
    tercero = publicar("2026-12-02T22:30:00-03:00", "3")
    archivo.write_text("4")  # lo que bajó la sincronización de hoy, sin commit todavía
    versiones = lago_indice.construir_versiones(["data/silver/x.json"], "main", "2026-12-05")
    assert versiones == {"dias": [["2026-12-01", segundo], ["2026-12-02", tercero], ["2026-12-05", None]],
                         "cambios": {"data/silver/x.json": [0, 1, 2]}, "retiros": {}}


def test_sin_cambios_hoy_no_agrega_el_dia(repositorio):
    _, publicar = repositorio
    commit = publicar("2026-12-01T10:00:00Z", "1")
    assert lago_indice.construir_versiones(["data/silver/x.json"], "main", "2026-12-05")["dias"] == [["2026-12-01", commit]]


def test_lo_publicado_hoy_ya_lleva_su_commit(repositorio):
    _, publicar = repositorio
    publicar("2026-12-01T10:00:00Z", "1")
    hoy = publicar("2026-12-05T10:00:00Z", "2")
    versiones = lago_indice.construir_versiones(["data/silver/x.json"], "main", "2026-12-05")
    assert versiones["dias"][-1] == ["2026-12-05", hoy]


def test_publicar_el_indice_no_cambia_el_indice(repositorio):
    archivo, publicar = repositorio
    publicar("2026-12-05T10:00:00Z", "1")
    antes = lago_indice.construir_versiones(["data/silver/x.json"], "main", "2026-12-05")
    indice = archivo.parents[2] / "public" / "data" / "gold" / "lago_versiones.json"
    indice.parent.mkdir(parents=True)
    indice.write_text("{}")
    publicar("2026-12-05T10:01:00Z", "1")  # commit que solo trae el índice
    assert lago_indice.construir_versiones(["data/silver/x.json"], "main", "2026-12-06") == antes


# --- Con los datos del repositorio ----------------------------------------------------------------------

@pytest.fixture(scope="module")
def catalogo():
    return {tabla["id"]: tabla for tabla in lago_indice.construir_catalogo()}


def test_todas_las_tablas_estan_descritas_y_existen(catalogo):
    for ident, tabla in catalogo.items():
        assert (lago_indice.rutas.RAIZ / tabla["archivo"]).is_file(), ident
        assert tabla.get("nombre"), f"{ident} no tiene nombre (config/lago.yaml, tablas)"
        assert tabla.get("descripcion"), f"{ident} no tiene descripción (config/lago.yaml, tablas)"


def test_cada_tabla_de_bronze_y_silver_tiene_una_sola_fuente(catalogo):
    for ident, tabla in catalogo.items():
        if tabla["capa"] != "gold":
            assert len(tabla.get("fuentes", [])) == 1, f"{ident}: falta su fuente en config/lago.yaml"


def test_cada_silver_sale_de_bronze_y_los_origenes_existen(catalogo):
    for ident, tabla in catalogo.items():
        for patron in tabla.get("origen", []):
            if not patron.startswith("!"):
                assert any(lago_indice.coincide(otra, [patron]) for otra in catalogo), f"{ident}: {patron} no existe"


def test_los_textos_de_la_configuracion_se_usan(catalogo):
    sobrantes = [ident for ident in cargar("lago")["tablas"] if ident not in catalogo]
    assert sobrantes == []


def test_cada_tabla_de_silver_y_gold_esta_en_un_tema(catalogo):
    temas = cargar("lago")["temas"].values()
    sueltas = [ident for ident, tabla in catalogo.items() if tabla["capa"] != "bronze"
               and not any(lago_indice.coincide(ident, tema["tablas"]) for tema in temas)]
    assert sueltas == [], "agregarlas a un tema en config/lago.yaml"


def test_los_patrones_de_los_temas_calzan_con_alguna_tabla(catalogo):
    for clave, tema in cargar("lago")["temas"].items():
        for patron in tema["tablas"]:
            assert any(lago_indice.coincide(ident, [patron.removeprefix("!")]) for ident in catalogo), f"{clave}: {patron}"


def test_vercel_permite_bajar_los_archivos():
    """La política de seguridad del sitio debe permitir la dirección de donde se bajan bronze y silver."""
    politica = json.dumps(json.loads((Path(CARPETA).parent / "vercel.json").read_text(encoding="utf-8")))
    servidor = "/".join(cargar("lago")["repositorio"]["archivos"].split("/")[:3])
    conexiones = politica.split("connect-src")[1].split(";")[0]
    assert servidor in conexiones.split()
