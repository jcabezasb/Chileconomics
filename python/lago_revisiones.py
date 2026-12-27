"""Muestra el registro de revisiones (lago/revisiones.py) y reconstruye versiones pasadas de silver.

Uso: npm run lago:revisiones                                    (resumen: cambios por archivo)
     npm run lago:revisiones -- bcch pib_total                    (cada cambio de un archivo)
     npm run lago:revisiones -- bcch pib_total --al 2026-10-01    (el archivo tal como estaba ese día)
"""

import argparse
import json
import re
import sys
from datetime import date
from pathlib import Path

from lago import revisiones, rutas, silver

NOMBRE_VALIDO = re.compile(r"^[A-Za-z0-9_-]+$")  # sin "/" ni "..": la ruta no puede salir del lago


def resumen():
    carpeta = Path(rutas.REVISIONES)
    archivos = sorted(carpeta.glob("*/*.jsonl")) if carpeta.exists() else []
    lineas = 0
    for archivo in archivos:
        registro = revisiones.leer(archivo.parent.name, archivo.stem)
        cambios = [c for c in registro if c["tipo"] != "inicio"]
        if not cambios:
            continue  # solo la línea de inicio: todavía no cambió nada
        lineas += 1
        tipos = {t: sum(c["tipo"] == t for c in cambios) for t in ("revision", "nuevo", "eliminado", "sin_registro")}
        brechas = f", {tipos['sin_registro']} sin registro" if tipos["sin_registro"] else ""
        print(f"{archivo.parent.name}/{archivo.stem}: {tipos['revision']} revisiones, {tipos['nuevo']} nuevos, "
              f"{tipos['eliminado']} eliminados{brechas} (registro desde {registro[0]['detectado']})")
    if not lineas:
        print("Todavía no hay revisiones registradas.")


def _fecha(texto):
    try:
        return date.fromisoformat(texto).isoformat()
    except ValueError:
        raise argparse.ArgumentTypeError(f"fecha inválida: {texto} (usa YYYY-MM-DD)") from None


def _nombre(texto):
    if not NOMBRE_VALIDO.match(texto):
        raise argparse.ArgumentTypeError(f"nombre inválido: {texto}")
    return texto


def main(argumentos):
    parser = argparse.ArgumentParser(prog="lago:revisiones", description="Registro de revisiones de silver.")
    parser.add_argument("fuente", nargs="?", type=_nombre, help="fuente, por ejemplo bcch")
    parser.add_argument("archivo", nargs="?", type=_nombre, help="archivo de silver sin .json, por ejemplo pib")
    parser.add_argument("--al", type=_fecha, help="reconstruye el archivo tal como estaba ese día (YYYY-MM-DD)")
    args = parser.parse_args(argumentos)

    if not args.fuente:
        if args.al:
            parser.error("--al necesita fuente y archivo")
        resumen()
        return
    if not args.archivo:
        parser.error("falta el archivo (por ejemplo: bcch pib_total)")

    if args.al:
        actual = silver.leer(args.fuente, f"{args.archivo}.json")
        if actual is None:
            sys.exit(f"No existe data/silver/{args.fuente}/{args.archivo}.json")
        try:
            pasado = revisiones.reconstruir(actual, revisiones.leer(args.fuente, args.archivo), args.al)
        except ValueError as error:
            sys.exit(str(error))
        print(json.dumps(pasado, ensure_ascii=False, indent=1))
        return

    for c in revisiones.leer(args.fuente, args.archivo):
        if c["tipo"] == "inicio":
            print(f"{c['detectado']}  inicio del registro")
            continue
        if c["tipo"] == "sin_registro":
            print(f"{c['detectado']}  sin registro: {c['motivo']}")
            continue
        donde = c.get("periodo") or json.dumps(c.get("fila"), ensure_ascii=False)
        print(f"{c['detectado']}  {c['tipo']:<9}  {donde}: {c.get('antes', '—')} -> {c.get('despues', '—')}")


if __name__ == "__main__":
    main(sys.argv[1:])
