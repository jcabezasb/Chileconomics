"""Los flujos de GitHub Actions nombran rutas del repositorio. Si una carpeta cambia de lugar, `git diff -- ruta`
no falla: responde "sin cambios" y el control deja de funcionar sin avisar."""

import re
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parents[2]
RUTA = re.compile(r"(?<![\w./-])(?:public|python|config|data|docs|src|api|biblioteca)/[\w./-]*\w")
FUERA_DE_GIT = {"data/casen"}  # los microdatos se bajan durante el flujo (.gitignore)


@pytest.mark.parametrize("flujo", sorted((RAIZ / ".github/workflows").glob("*.yml")), ids=lambda flujo: flujo.stem)
def test_las_rutas_que_nombra_cada_flujo_existen(flujo):
    rutas = set(RUTA.findall(flujo.read_text(encoding="utf-8"))) - FUERA_DE_GIT
    assert [ruta for ruta in sorted(rutas) if not (RAIZ / ruta).exists()] == []
