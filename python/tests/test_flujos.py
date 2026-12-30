"""Los flujos de GitHub Actions nombran rutas del repositorio. Si una carpeta cambia de lugar, `git diff -- ruta`
no falla: responde "sin cambios" y el control deja de funcionar sin avisar."""

import json
import re
from pathlib import Path

import pytest
import yaml

RAIZ = Path(__file__).resolve().parents[2]
RUTA = re.compile(r"(?<![\w./-])(?:public|python|config|data|docs|src|api|biblioteca)/[\w./-]*\w")
FLUJOS = sorted((RAIZ / ".github/workflows").glob("*.yml"))
FUERA_DE_GIT = {"data/casen"}  # los microdatos se bajan durante el flujo (.gitignore)


@pytest.mark.parametrize("flujo", FLUJOS, ids=lambda flujo: flujo.stem)
def test_las_rutas_que_nombra_cada_flujo_existen(flujo):
    rutas = set(RUTA.findall(flujo.read_text(encoding="utf-8"))) - FUERA_DE_GIT
    assert [ruta for ruta in sorted(rutas) if not (RAIZ / ruta).exists()] == []


def _comandos(trabajo):
    return "\n".join(paso.get("run", "") for paso in trabajo["steps"])


@pytest.mark.parametrize("flujo", FLUJOS, ids=lambda flujo: flujo.stem)
def test_todo_flujo_que_publica_datos_revisa_antes_la_calidad(flujo):
    for trabajo in yaml.safe_load(flujo.read_text(encoding="utf-8"))["jobs"].values():
        antes, push, _ = _comandos(trabajo).partition("git push")
        assert not push or "python python/calidad.py" in antes


@pytest.mark.parametrize("flujo", FLUJOS, ids=lambda flujo: flujo.stem)
def test_cada_flujo_declara_sus_permisos_y_un_pr_no_puede_escribir(flujo):
    contenido = yaml.safe_load(flujo.read_text(encoding="utf-8"))
    assert "write" not in contenido["permissions"].values() or "pull_request" not in contenido[True]  # True: "on"
    if "pull_request" in contenido[True]:
        for trabajo in contenido["jobs"].values():
            if "write" in trabajo.get("permissions", {}).values():
                assert "github.event_name == 'workflow_dispatch'" in trabajo.get("if", "")


def test_node_es_la_misma_version_en_todas_partes():
    """Vercel usa engines (package.json); el CI y nvm, .nvmrc."""
    version = (RAIZ / ".nvmrc").read_text(encoding="utf-8").strip()
    assert json.loads((RAIZ / "package.json").read_text(encoding="utf-8"))["engines"]["node"] == f"{version}.x"
    assert f"Node {version} " in (RAIZ / "README.md").read_text(encoding="utf-8")
