"""Configuración común de las pruebas: el paquete del lago apunta a una carpeta temporal."""

import os
import sys

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from lago import rutas  # noqa: E402


@pytest.fixture
def lago(tmp_path, monkeypatch):
    """Carpetas bronze, silver y gold vacías en tmp_path (nunca las reales del repositorio)."""
    monkeypatch.setattr(rutas, "BRONZE", tmp_path / "bronze")
    monkeypatch.setattr(rutas, "SILVER", tmp_path / "silver")
    monkeypatch.setattr(rutas, "REVISIONES", tmp_path / "revisiones")
    monkeypatch.setattr(rutas, "GOLD", tmp_path / "gold")
    return tmp_path
