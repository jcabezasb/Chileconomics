"""Muestra el registro de revisiones (lago/revisiones.py) y reconstruye versiones pasadas de silver.

Uso: npm run lago:revisiones                                  (resumen: cambios por archivo)
     npm run lago:revisiones -- bcch pib                      (cada cambio de un archivo)
     npm run lago:revisiones -- bcch pib --al 2026-10-01      (el archivo tal como estaba ese día)
"""

import json
import sys
from pathlib import Path

from lago import revisiones, rutas, silver


def resumen():
    carpeta = Path(rutas.REVISIONES)
    archivos = sorted(carpeta.glob("*/*.jsonl")) if carpeta.exists() else []
    if not archivos:
        print("Todavía no hay revisiones registradas.")
    for archivo in archivos:
        cambios = revisiones.leer(archivo.parent.name, archivo.stem)
        tipos = {t: sum(c["tipo"] == t for c in cambios) for t in ("revision", "nuevo", "eliminado")}
        print(f"{archivo.parent.name}/{archivo.stem}: {tipos['revision']} revisiones, {tipos['nuevo']} nuevos, "
              f"{tipos['eliminado']} eliminados (desde {cambios[0]['detectado']})")


def main(argumentos):
    if not argumentos:
        return resumen()
    fuente, nombre = argumentos[0], argumentos[1]
    if "--al" in argumentos:
        fecha = argumentos[argumentos.index("--al") + 1]
        actual = silver.leer(fuente, f"{nombre}.json")
        if actual is None:
            sys.exit(f"No existe data/silver/{fuente}/{nombre}.json")
        print(json.dumps(revisiones.reconstruir(actual, revisiones.leer(fuente, nombre), fecha),
                         ensure_ascii=False, indent=1))
        return
    for c in revisiones.leer(fuente, nombre):
        donde = c.get("periodo") or json.dumps(c.get("fila"), ensure_ascii=False)
        print(f"{c['detectado']}  {c['tipo']:<9}  {donde}: {c.get('antes', '—')} -> {c.get('despues', '—')}")


if __name__ == "__main__":
    main(sys.argv[1:])
