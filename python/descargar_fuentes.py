"""Descarga todas las fuentes al mismo tiempo (cada una es un sitio distinto y escribe en su propia carpeta).

Es lo primero de la sincronización (.github/workflows/data-sync.yml); después construir_gold.py arma lo que lee el
sitio. Si falla una fuente opcional, se conserva lo último que había de ella y solo queda un aviso. Si falla el
Banco Central, que es la base del sitio, el script termina con error y no se publica nada.

Uso: npm run sync-data        (requiere BCCH_USER y BCCH_PASSWORD en .env)
"""

import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

from config import cargar

CARPETA = Path(__file__).parent
OBLIGATORIA = "sync_bcch_data.py"
OPCIONALES = ("import_ied_paises.py", "import_proyecciones.py", "import_mercados_eeuu.py", "import_banco_mundial.py",
              "import_dipres.py")
MAXIMO_MINUTOS = cargar("fuentes")["descarga"]["maximo_minutos"]


def correr(script):
    """Corre un importador: (código de salida, todo lo que imprimió). Si pasa el plazo, se corta y cuenta como falla."""
    try:
        # -u: sin guardar la salida en memoria, para no perderla si hay que cortarlo.
        resultado = subprocess.run([sys.executable, "-u", CARPETA / script], stdout=subprocess.PIPE,
                                   stderr=subprocess.STDOUT, timeout=MAXIMO_MINUTOS * 60)
        return resultado.returncode, resultado.stdout.decode("utf-8", errors="replace")
    except subprocess.TimeoutExpired as error:
        salida = (error.stdout or b"").decode("utf-8", errors="replace")
        return 1, f"{salida}\nSe cortó: tardó más de {MAXIMO_MINUTOS} minutos."


def main():
    scripts = (OBLIGATORIA, *OPCIONALES)
    codigos = {}
    with ThreadPoolExecutor(len(scripts)) as grupo:
        tareas = {grupo.submit(correr, script): script for script in scripts}
        for tarea in as_completed(tareas):  # cada una se muestra al terminar, sin esperar a las demás
            script = tareas[tarea]
            codigos[script], salida = tarea.result()
            # ::group:: y ::warning:: son marcas de GitHub Actions: un bloque plegable por fuente y un aviso arriba.
            print(f"::group::{script}\n{salida}\n::endgroup::", flush=True)
            if codigos[script] and script != OBLIGATORIA:
                print(f"::warning::{script} falló: se conservan los datos anteriores de esa fuente", flush=True)
    return codigos[OBLIGATORIA]


if __name__ == "__main__":
    sys.exit(main())
