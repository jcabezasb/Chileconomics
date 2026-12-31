"""Estima los modelos de series de tiempo y escribe public/data/gold/modelos/<variable>.json (issue #56), y los datos
del laboratorio (/laboratorio) en modelos/laboratorio/<variable>.json.

Es un proceso aparte de la sincronización de datos: corre en su propio flujo de GitHub
(.github/workflows/modelos.yml), después de cada sincronización, con sus propias dependencias
(requirements-modelos.txt). Lee los indicadores que ya dejó construir_gold.py en gold, así que primero
hay que armar gold.

Solo se estiman las variables con datos nuevos: las que tienen un dato nuevo o un dato pasado corregido
en su muestra, o cambios en su configuración o en el código que las estima (la "huella" no coincide con la
del archivo publicado). Las demás quedan como están. Cada variable se estima de nuevo con sus reglas; si una no se
puede estimar, queda su archivo anterior y el script termina con error (código 1) después de escribir las
demás, para que la corrida quede en rojo y GitHub avise. Los archivos de variables que ya no están en la
configuración se borran.

Uso:
  npm run modelos                                    # las variables con datos nuevos
  python python/estimar_modelos.py --todas           # todas (por ejemplo, si cambió el código)
  python python/estimar_modelos.py --pendientes      # solo lista, una por línea, las variables con datos
                                                     # nuevos y los archivos de variables retiradas que
                                                     # falta borrar, sin estimar (no necesita statsmodels)
"""

import argparse
import sys
from pathlib import Path

import modelos
from lago import rutas
from lago.archivos import escribir_json, leer_json
from lago.gold import leer_serie


def _gold(nombre):
    return Path(rutas.GOLD) / nombre


def _leer_publicado(ident):
    try:
        return leer_json(_gold(f"modelos/{ident}.json"))
    except ValueError:  # un archivo mal formado se estima de nuevo
        return None


def _retiradas():
    """Archivos de gold/modelos de variables que ya no están en config/modelos.yaml (por ejemplo, porque se
    renombraron): hay que borrarlos."""
    vigentes = {f"{v['id']}.json" for v in modelos.VARIABLES}
    con_laboratorio = {f"{v['id']}.json" for v in modelos.VARIABLES if v.get("laboratorio")}
    return [*(a for a in sorted(_gold("modelos").glob("*.json")) if a.name not in vigentes),
            *(a for a in sorted(_gold("modelos/laboratorio").glob("*.json")) if a.name not in con_laboratorio)]


def _nombre(archivo):
    """'inflacion' o 'laboratorio/inflacion'."""
    return archivo.relative_to(_gold("modelos")).with_suffix("").as_posix()


def main(argv=()):
    parser = argparse.ArgumentParser(description="Estima los modelos de config/modelos.yaml.")
    grupo = parser.add_mutually_exclusive_group()
    grupo.add_argument("--todas", action="store_true", help="estimar todas las variables, tengan o no datos nuevos")
    grupo.add_argument("--pendientes", action="store_true",
                       help="solo listar las variables con datos nuevos y las retiradas, una por línea, sin estimar")
    args = parser.parse_args(argv)

    pendientes = modelos.pendientes(leer_serie, _leer_publicado)
    if args.pendientes:
        for ident in pendientes:
            print(ident)
        # Un retiro también es trabajo pendiente: si la corrida que debía borrar el archivo no terminó, la
        # siguiente lo borra aunque ninguna variable tenga datos nuevos.
        for archivo in _retiradas():
            print(f"{_nombre(archivo)} (retirada)")
        return 0
    solo = None if args.todas else pendientes
    for variable in modelos.VARIABLES:
        if solo is not None and variable["id"] not in solo:
            print(f"{variable['id']}: sin datos nuevos, no se estima")

    salidas = modelos.construir(leer_serie, solo)
    for ident, salida in salidas.items():
        cambio = escribir_json(_gold(f"modelos/{ident}.json"), salida, compacto=False)
        elegidos = ", ".join(f"{m['id']} {m['especificacion']['modelo']}"
                             + (str(tuple(m["especificacion"]["orden"])) if "orden" in m["especificacion"] else "")
                             for m in salida["modelos"])
        if salida.get("evaluacion"):
            elegidos += "; ganadores: " + ", ".join(f"h={g['horizonte']} {g['modelo']}"
                                                    for g in salida["evaluacion"]["ganadores"])
        print(f"{ident}: {elegidos}, con {salida['muestra']['observaciones']} datos "
              f"({'actualizado' if cambio else 'sin cambios'})")
    armados = modelos.construir_laboratorio(leer_serie, solo)
    for ident, salida in armados.items():
        cambio = escribir_json(_gold(f"modelos/laboratorio/{ident}.json"), salida)
        print(f"laboratorio/{ident}: {len(salida['candidatos'])} candidatos ({'actualizado' if cambio else 'sin cambios'})")
    # Un archivo de una variable que ya no está en config/modelos.yaml (por ejemplo, porque se renombró) se
    # borra: si no, quedaría publicado para siempre. El de una variable que falló sí está, y se conserva.
    for archivo in _retiradas():
        archivo.unlink()
        print(f"{_nombre(archivo)}: ya no está en config/modelos.yaml, se borra su archivo")
    faltan = [v["id"] for v in modelos.VARIABLES
              if (solo is None or v["id"] in solo) and v["id"] not in salidas]
    faltan += [f"laboratorio/{v['id']}" for v in modelos.VARIABLES
               if v.get("laboratorio") and (solo is None or v["id"] in solo) and v["id"] not in armados]
    if faltan:
        print(f"Sin estimar: {', '.join(faltan)}")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
