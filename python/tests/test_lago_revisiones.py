"""Pruebas del registro de revisiones y de la reconstrucción de versiones pasadas."""

from lago import revisiones, silver


def serie(*puntos):
    return [{"date": d, "value": v} for d, v in puntos]


def test_primera_version_no_anota_nada(lago):
    silver.escribir_serie("bcch", "pib", serie(("2026-01-01", 100)))
    assert revisiones.leer("bcch", "pib.json") == []


def test_anota_revisiones_nuevos_y_eliminados(lago, monkeypatch):
    monkeypatch.setattr(revisiones, "hoy", lambda: "2026-12-07")
    silver.escribir_serie("bcch", "pib", serie(("2026-01-01", 100), ("2026-04-01", 43305)))
    silver.escribir_serie("bcch", "pib", serie(("2026-04-01", 43307), ("2026-07-01", 44000)))
    assert revisiones.leer("bcch", "pib") == [
        {"detectado": "2026-12-07", "periodo": "2026-04-01", "tipo": "revision", "antes": 43305, "despues": 43307},
        {"detectado": "2026-12-07", "periodo": "2026-07-01", "tipo": "nuevo", "despues": 44000},
        {"detectado": "2026-12-07", "periodo": "2026-01-01", "tipo": "eliminado", "antes": 100},
    ]


def test_sin_cambios_no_anota_y_estado_se_ignora(lago):
    silver.escribir_serie("bcch", "pib", serie(("2026-01-01", 100)))
    silver.escribir_serie("bcch", "pib", serie(("2026-01-01", 100)))
    silver.guardar_estado("bcch", {"a": 1})
    silver.guardar_estado("bcch", {"a": 2})
    assert revisiones.leer("bcch", "pib") == []
    assert revisiones.leer("bcch", "_estado") == []


def test_reconstruye_versiones_pasadas(lago, monkeypatch):
    versiones = {
        "2026-10-01": serie(("2026-01-01", 100), ("2026-04-01", 200)),
        "2026-11-01": serie(("2026-01-01", 101), ("2026-04-01", 200), ("2026-07-01", 300)),
        "2026-12-01": serie(("2026-01-01", 102), ("2026-07-01", 301)),
    }
    for dia, datos in versiones.items():
        monkeypatch.setattr(revisiones, "hoy", lambda dia=dia: dia)
        silver.escribir_serie("bcch", "pib", datos)
    actual, cambios = silver.leer("bcch", "pib.json"), revisiones.leer("bcch", "pib")
    for dia, datos in versiones.items():
        assert revisiones.reconstruir(actual, cambios, dia)["datos"] == datos
    # Un día intermedio queda como la versión vigente ese día.
    assert revisiones.reconstruir(actual, cambios, "2026-11-15")["datos"] == versiones["2026-11-01"]


def test_tablas_se_identifican_por_sus_dimensiones(lago, monkeypatch):
    monkeypatch.setattr(revisiones, "hoy", lambda: "2026-12-07")
    columnas = ["pais", "anio", "valor"]
    inicial = [{"pais": "Chile", "anio": 2025, "valor": 1}, {"pais": "Perú", "anio": 2025, "valor": 2}]
    silver.escribir_tabla("fmi", "t.json", "t", columnas, inicial)
    silver.escribir_tabla("fmi", "t.json", "t", columnas,
                          [{"pais": "Chile", "anio": 2025, "valor": 1.5}, {"pais": "Perú", "anio": 2025, "valor": 2}])
    assert revisiones.leer("fmi", "t") == [{"detectado": "2026-12-07", "fila": {"pais": "Chile", "anio": 2025},
                                            "tipo": "revision", "antes": 1, "despues": 1.5}]
    pasado = revisiones.reconstruir(silver.leer("fmi", "t.json"), revisiones.leer("fmi", "t"), "2026-12-06")
    assert pasado["registros"] == inicial


def test_no_compara_tablas_con_identificadores_repetidos():
    tabla = {"columnas": ["pais", "valor"], "registros": [{"pais": "Chile", "valor": 1}, {"pais": "Chile", "valor": 2}]}
    assert revisiones.diferencias(tabla, {**tabla, "registros": tabla["registros"][:1]}) == []


def test_no_compara_si_cambio_la_forma_del_archivo():
    viejo = {"registros": [{"pais": "Chile", "valor": 1}]}  # formato antiguo, sin columnas
    nuevo = {"columnas": ["pais", "valor"], "registros": [{"pais": "Chile", "valor": 2}]}
    assert revisiones.diferencias(viejo, nuevo) == []
    assert revisiones.diferencias({**nuevo, "columnas": ["pais", "anio", "valor"]}, nuevo) == []
