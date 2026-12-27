"""Descarga todas las fuentes al mismo tiempo (cada una es un sitio distinto y escribe en su propia carpeta).

Es lo primero de la sincronización (.github/workflows/data-sync.yml); después construir_gold.py arma lo que lee el
sitio. Si falla una fuente opcional, se conserva lo último que había de ella y solo queda un aviso. Si falla el
Banco Central, que es la base del sitio, el script termina con error y no se publica nada.

Uso: npm run sync-data        (requiere BCCH_USER y BCCH_PASSWORD en .env)
"""

import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

CARPETA = Path(__file__).parent
OBLIGATORIA = "sync_bcch_data.py"
OPCIONALES = ("import_ied_paises.py", "import_proyecciones.py", "import_mercados_eeuu.py", "import_banco_mundial.py",
              "import_dipres.py")


def correr(script):
    return subprocess.run([sys.executable, CARPETA / script], capture_output=True, text=True, encoding="utf-8",
                          errors="replace")


def main():
    scripts = (OBLIGATORIA, *OPCIONALES)
    with ThreadPoolExecutor(len(scripts)) as grupo:
        resultados = dict(zip(scripts, grupo.map(correr, scripts), strict=True))
    for script, resultado in resultados.items():
        # ::group:: y ::warning:: son marcas de GitHub Actions: un bloque plegable por fuente y un aviso arriba.
        print(f"::group::{script}\n{resultado.stdout}{resultado.stderr}\n::endgroup::")
        if resultado.returncode and script != OBLIGATORIA:
            print(f"::warning::{script} falló: se conservan los datos anteriores de esa fuente")
    return resultados[OBLIGATORIA].returncode


if __name__ == "__main__":
    sys.exit(main())
