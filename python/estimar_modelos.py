"""Estima los modelos de series de tiempo y escribe public/data/gold/modelos/<variable>.json (issue #56).

Es un proceso aparte de la sincronización de datos: corre en su propio flujo de GitHub
(.github/workflows/modelos.yml), después de cada sincronización, con sus propias dependencias
(requirements-modelos.txt). Lee los indicadores que ya dejó construir_gold.py en gold, así que primero
hay que armar gold. Cada variable de config/modelos.yaml se estima de nuevo con sus reglas; si una no se
puede estimar, queda su archivo anterior y el script termina con error (código 1) después de escribir las
demás, para que la corrida quede en rojo y GitHub avise. El archivo solo cambia si cambian los datos o la
configuración. Los archivos de variables que ya no están en la configuración se borran.

Uso: npm run modelos
"""

import sys
from pathlib import Path

import modelos
from lago import rutas
from lago.archivos import escribir_json, leer_json


def _gold(nombre):
    return Path(rutas.GOLD) / nombre


def main():
    salidas = modelos.construir(lambda ident: leer_json(_gold(f"indicadores/{ident}.json")))
    for ident, salida in salidas.items():
        cambio = escribir_json(_gold(f"modelos/{ident}.json"), salida, compacto=False)
        elegidos = ", ".join(f"{m['id']} {m['especificacion']['modelo']}{tuple(m['especificacion']['orden'])}"
                             for m in salida["modelos"])
        print(f"{ident}: {elegidos}, con {salida['muestra']['observaciones']} datos "
              f"({'actualizado' if cambio else 'sin cambios'})")
    # Un archivo de una variable que ya no está en config/modelos.yaml (por ejemplo, porque se renombró) se
    # borra: si no, quedaría publicado para siempre. El de una variable que falló sí está, y se conserva.
    vigentes = {f"{v['id']}.json" for v in modelos.VARIABLES}
    for archivo in sorted(_gold("modelos").glob("*.json")):
        if archivo.name not in vigentes:
            archivo.unlink()
            print(f"{archivo.stem}: ya no está en config/modelos.yaml, se borra su archivo")
    faltan = [v["id"] for v in modelos.VARIABLES if v["id"] not in salidas]
    if faltan:
        print(f"Sin estimar: {', '.join(faltan)}")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
