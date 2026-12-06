"""Muestra el historial de versiones de bronze: qué cambió en cada fuente y cuándo.

Uso: npm run lago:cambios                       (resumen de todas las fuentes)
     npm run lago:cambios -- dipres             (versiones de una fuente)
     npm run lago:cambios -- bcch dolar         (versiones de un recurso)
     npm run lago:cambios -- bcch dolar --todo  (sin recortar las listas de cambios)

En modo "copias" (Excel) cada versión es un archivo con fecha en data/bronze/<fuente>/<recurso>/.
En modo "git" (respuestas de API) el archivo se sobrescribe; una versión anterior se recupera con
  git log --oneline -- data/bronze/<archivo>
  git show <commit>:data/bronze/<archivo>
"""

import json
import sys
from pathlib import Path

from lago import bronze, rutas

DETALLE = 5


def fuentes():
    carpeta = Path(rutas.BRONZE)
    return sorted(p.name for p in carpeta.iterdir() if (p / "registro.jsonl").exists()) if carpeta.exists() else []


def describir(cambios, todo=False):
    if cambios.get("primera_version"):
        return "primera versión"
    partes = []
    for clave, valor in cambios.items():
        if clave.startswith("total_"):
            continue
        if isinstance(valor, list):
            total = cambios.get(f"total_{clave}", len(valor))
            muestra = valor if todo else valor[:DETALLE]
            texto = ", ".join(json.dumps(item, ensure_ascii=False) if isinstance(item, dict) else str(item) for item in muestra)
            resto = "" if todo or total <= DETALLE else f" … y {total - DETALLE} más"
            partes.append(f"{clave.replace('_', ' ')} ({total}): {texto}{resto}")
        else:
            partes.append(f"{clave.replace('_', ' ')}: {valor}")
    return "; ".join(partes)


def main(args):
    todo = "--todo" in args
    args = [a for a in args if not a.startswith("--")]
    if not args:
        for fuente in fuentes():
            registro = bronze.leer_registro(fuente)
            ultima = registro[-1]["fecha"] if registro else "-"
            print(f"{fuente}: {len(registro)} versiones, {len({e['recurso'] for e in registro})} recursos, última {ultima}")
        return 0
    fuente, recurso = args[0], (args[1] if len(args) > 1 else None)
    registro = [e for e in bronze.leer_registro(fuente) if recurso is None or e["recurso"] == recurso]
    if not registro:
        print(f"No hay versiones registradas para {fuente}{' / ' + recurso if recurso else ''}.")
        return 1
    for entrada in registro:
        print(f"{entrada['fecha']}  {entrada['archivo']}  ({entrada['bytes']:,} bytes)")
        print(f"    {describir(entrada['cambios'], todo)}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
