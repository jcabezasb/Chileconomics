"""Carpetas del lago. Las funciones leen estas variables al momento de usarlas, así que las pruebas
pueden apuntarlas a una carpeta temporal con monkeypatch."""

from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
BRONZE = RAIZ / "data" / "bronze"
SILVER = RAIZ / "data" / "silver"
REVISIONES = RAIZ / "data" / "revisiones"
GOLD = RAIZ / "public" / "data" / "gold"
