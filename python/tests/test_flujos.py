"""Los flujos de GitHub Actions nombran rutas del repositorio. Si una carpeta cambia de lugar, `git diff -- ruta`
no falla: responde "sin cambios" y el control deja de funcionar sin avisar."""

import json
import os
import re
import subprocess
from pathlib import Path

import pytest
import yaml

import calidad

RAIZ = Path(__file__).resolve().parents[2]
RUTA = re.compile(r"(?<![\w./-])(?:public|python|config|data|docs|src|api|biblioteca)/[\w./-]*\w")
FLUJOS = sorted((RAIZ / ".github/workflows").glob("*.yml"))
FUERA_DE_GIT = {"data/casen"}  # los microdatos se bajan durante el flujo (.gitignore)


@pytest.mark.parametrize("flujo", FLUJOS, ids=lambda flujo: flujo.stem)
def test_las_rutas_que_nombra_cada_flujo_existen(flujo):
    rutas = set(RUTA.findall(flujo.read_text(encoding="utf-8"))) - FUERA_DE_GIT
    assert [ruta for ruta in sorted(rutas) if not (RAIZ / ruta).exists()] == []


GH_FALSO = """#!/bin/bash
# Un issue de mentira en un archivo: cuerpo.md es su texto y comentarios.md, lo que se comentó.
case "$1 $2" in
  "issue list") [ -f cuerpo.md ] && echo 120 || true ;;
  "issue view") cat cuerpo.md ;;
  "issue edit") cp "$5" cuerpo.md ;;
  "issue create") cp "$8" cuerpo.md ;;
  "issue comment") cat "$5" >> comentarios.md ;;
esac
"""


def test_el_issue_de_avisos_se_comenta_solo_cuando_aparece_un_aviso_nuevo(tmp_path):
    flujo = yaml.safe_load((RAIZ / ".github/workflows/data-sync.yml").read_text(encoding="utf-8"))
    guion = flujo["jobs"]["avisos"]["steps"][-1]["run"].replace("${{ needs.sync.outputs.hay_avisos }}", "si")
    (tmp_path / "gh").write_text(GH_FALSO, encoding="utf-8")
    (tmp_path / "gh").chmod(0o755)

    def correr(*avisos):
        informe = {"avisos": [calidad._aviso("alerta", "atrasada", detalle, clave, clave) for clave, detalle in avisos],
                   "sin_datos": []}
        (tmp_path / "avisos.md").write_text(calidad.markdown(informe, para_issue=True), encoding="utf-8")
        (tmp_path / "comentarios.md").unlink(missing_ok=True)
        subprocess.run(["bash", "-e", "-c", guion], check=True, cwd=tmp_path,
                       env={**os.environ, "RUNNER_TEMP": str(tmp_path), "PATH": f"{tmp_path}:{os.environ['PATH']}"})
        comentarios = tmp_path / "comentarios.md"
        return comentarios.read_text(encoding="utf-8") if comentarios.exists() else None

    assert correr(("dolar", "8 días")) is None  # se crea el issue: GitHub ya avisa
    assert correr(("dolar", "9 días")) is None  # el mismo aviso, con otro texto
    comentario = correr(("dolar", "9 días"), ("cobre", "8 días"))
    assert "`cobre`" in comentario and "`dolar`" not in comentario
    assert correr(("cobre", "9 días")) is None  # uno se resolvió
    assert "`cobre`" in (tmp_path / "cuerpo.md").read_text(encoding="utf-8")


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
