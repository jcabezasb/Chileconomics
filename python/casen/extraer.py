"""Extrae los microdatos de la CASEN a parquet recortados (etapa 1 del issue #79).

Se corre a mano en un PC, una vez por edición; no es parte de la sincronización diaria. Para cada
edición de config/casen.yaml:

1. Baja la base oficial (.dta o .dta.zip) del Observatorio Social a la carpeta de originales, si no
   está ya.
2. Lee solo las columnas de config/casen.yaml (las que la edición tenga) con pyreadstat.
3. Escribe casen_<año>.parquet en la carpeta de salida.

Al final escribe manifiesto.json con, por edición: la dirección de origen, la fecha de descarga, la
huella SHA-256 del archivo original, su tamaño, las columnas guardadas (con su nombre en la base),
las que faltaron y el número de filas.

Los datos no van al repositorio: por defecto se guardan en data/casen_raw/ y data/casen/, que git
ignora. Las bases pesan entre 5 MB (1992, comprimida) y 1,6 GB (2024).

    python python/casen/extraer.py                        # todas las ediciones
    python python/casen/extraer.py --ediciones 2022 2024
    python python/casen/extraer.py --originales /otro/disco/raw --salida /otro/disco/parquet

Necesita pandas, pyarrow y pyreadstat (requirements-casen.txt).
"""

import argparse
import hashlib
import json
import sys
import zipfile
from datetime import datetime, UTC
from pathlib import Path

import pyreadstat
import requests

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from config import cargar, encabezados, fuente  # noqa: E402

RAIZ = Path(__file__).resolve().parents[2]
DESCARGA = fuente("casen")  # tiempo de espera y nombre con que se presenta el sitio: config/fuentes.yaml
TROZO = 1 << 20  # 1 MB por lectura al bajar y al calcular la huella


def sha256(ruta):
    huella = hashlib.sha256()
    with open(ruta, "rb") as archivo:
        while bloque := archivo.read(TROZO):
            huella.update(bloque)
    return huella.hexdigest()


def bajar(url, destino):
    """Baja url a destino (vía un .part, para no dejar archivos a medias). Si ya existe, no la baja."""
    if destino.exists():
        print(f"  ya estaba: {destino.name}")
        return
    parcial = destino.with_suffix(destino.suffix + ".part")
    print(f"  bajando {url}")
    with requests.get(url, stream=True, headers=encabezados(DESCARGA), timeout=DESCARGA["timeout_segundos"]) as respuesta:
        respuesta.raise_for_status()
        with open(parcial, "wb") as archivo:
            for bloque in respuesta.iter_content(TROZO):
                archivo.write(bloque)
    parcial.rename(destino)


def ruta_dta(original):
    """Devuelve el .dta: el mismo archivo o, si viene en .zip, el .dta que trae (se descomprime al lado)."""
    if original.suffix != ".zip":
        return original
    with zipfile.ZipFile(original) as comprimido:
        # Algunos .zip se armaron en un Mac y traen copias ocultas (__MACOSX/._archivo.dta): se ignoran.
        nombres = [
            n for n in comprimido.namelist()
            if n.lower().endswith(".dta") and not n.startswith("__MACOSX/") and not Path(n).name.startswith("._")
        ]
        if len(nombres) != 1:
            raise ValueError(f"{original.name} debería traer un solo .dta y trae {nombres}")
        destino = original.parent / Path(nombres[0]).name
        # El tamaño, para no usar un .dta que quedó a medio descomprimir en una corrida interrumpida.
        if not destino.exists() or destino.stat().st_size != comprimido.getinfo(nombres[0]).file_size:
            print(f"  descomprimiendo {nombres[0]}")
            with comprimido.open(nombres[0]) as fuente, open(destino, "wb") as salida:
                while bloque := fuente.read(TROZO):
                    salida.write(bloque)
    return destino


def recortar(dta, columnas):
    """Lee del .dta solo las columnas pedidas, con su nombre en el parquet.

    columnas es {nombre en el parquet: [nombres posibles en la base]}; se usa el primero que exista.
    Devuelve (tabla, columnas que faltaron, {nombre en el parquet: nombre en la base}).
    Se usa pyreadstat y no pandas.read_stata porque pandas decodifica todos los textos largos (strL)
    de la base, aunque no se pidan, y en 2020 algunos traen UTF-8 cortado y fallan.
    """
    _, meta = pyreadstat.read_dta(dta, metadataonly=True)
    disponibles = {nombre.lower(): nombre for nombre in meta.column_names}
    origen, faltantes = {}, []
    for destino, alias in columnas.items():
        encontrado = next((disponibles[a.lower()] for a in alias if a.lower() in disponibles), None)
        if encontrado is None:
            faltantes.append(destino)
        else:
            origen[destino] = encontrado
    # Se guardan los códigos numéricos (sin etiquetas), que son los que usan los libros de códigos.
    tabla, _ = pyreadstat.read_dta(dta, usecols=list(origen.values()), disable_datetime_conversion=True)
    tabla = tabla.rename(columns={v: k for k, v in origen.items()})[list(origen)]
    return tabla, faltantes, origen


def extraer(anio, relativa, cfg, originales, salida):
    url = f"{cfg['base_url'].rstrip('/')}/{relativa}"
    original = originales / Path(relativa).name
    bajar(url, original)
    tabla, faltantes, origen = recortar(ruta_dta(original), cfg["columnas"])
    parquet = salida / f"casen_{anio}.parquet"
    tabla.to_parquet(parquet, index=False)
    print(f"  {parquet.name}: {len(tabla):,} filas, {tabla.shape[1]} columnas; faltan {faltantes or 'ninguna'}")
    return {
        "edicion": anio,
        "origen": url,
        "descargado": datetime.fromtimestamp(original.stat().st_mtime, UTC).isoformat(timespec="seconds"),
        "sha256": sha256(original),
        "bytes_original": original.stat().st_size,
        "parquet": parquet.name,
        "bytes_parquet": parquet.stat().st_size,
        "filas": len(tabla),
        "columnas": origen,
        "columnas_faltantes": faltantes,
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--ediciones", nargs="*", type=int, help="años a extraer (por defecto, todos)")
    parser.add_argument("--originales", type=Path, default=RAIZ / "data" / "casen_raw")
    parser.add_argument("--salida", type=Path, default=RAIZ / "data" / "casen")
    args = parser.parse_args(argv)

    cfg = cargar("casen")
    ediciones = {int(a): r for a, r in cfg["ediciones"].items()}
    pedidas = args.ediciones or sorted(ediciones)
    desconocidas = set(pedidas) - set(ediciones)
    if desconocidas:
        parser.error(f"ediciones que no están en config/casen.yaml: {sorted(desconocidas)}")

    args.originales.mkdir(parents=True, exist_ok=True)
    args.salida.mkdir(parents=True, exist_ok=True)
    manifiesto_ruta = args.salida / "manifiesto.json"
    manifiesto = json.loads(manifiesto_ruta.read_text(encoding="utf-8")) if manifiesto_ruta.exists() else {}

    for anio in pedidas:
        print(f"CASEN {anio}")
        manifiesto[str(anio)] = extraer(anio, ediciones[anio], cfg, args.originales, args.salida)
        manifiesto_ruta.write_text(json.dumps(manifiesto, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Manifiesto: {manifiesto_ruta}")


if __name__ == "__main__":
    main()
