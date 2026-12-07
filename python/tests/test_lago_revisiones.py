"""Pruebas del registro de revisiones y de la reconstrucción de versiones pasadas."""

import pytest

from lago import revisiones, silver


def serie(*puntos):
    return [{"date": d, "value": v} for d, v in puntos]


def cambios(fuente, nombre):
    """El registro sin la línea "inicio" (que se prueba aparte)."""
    return [c for c in revisiones.leer(fuente, nombre) if c["tipo"] != "inicio"]


def test_primera_version_no_anota_nada(lago, monkeypatch):
    monkeypatch.setattr(revisiones, "hoy", lambda: "2026-12-07")
    silver.escribir_serie("bcch", "pib", serie(("2026-01-01", 100)))
    # Solo la fecha de inicio de la cobertura; ningún dato como "nuevo".
    assert revisiones.leer("bcch", "pib.json") == [{"detectado": "2026-12-07", "tipo": "inicio"}]


def test_anota_revisiones_nuevos_y_eliminados(lago, monkeypatch):
    monkeypatch.setattr(revisiones, "hoy", lambda: "2026-12-07")
    silver.escribir_serie("bcch", "pib", serie(("2026-01-01", 100), ("2026-04-01", 43305)))
    silver.escribir_serie("bcch", "pib", serie(("2026-04-01", 43307), ("2026-07-01", 44000)))
    assert cambios("bcch", "pib") == [
        {"detectado": "2026-12-07", "periodo": "2026-04-01", "tipo": "revision", "antes": 43305, "despues": 43307},
        {"detectado": "2026-12-07", "periodo": "2026-07-01", "tipo": "nuevo", "despues": 44000},
        {"detectado": "2026-12-07", "periodo": "2026-01-01", "tipo": "eliminado", "antes": 100},
    ]


def test_sin_cambios_no_anota_y_estado_se_ignora(lago):
    silver.escribir_serie("bcch", "pib", serie(("2026-01-01", 100)))
    silver.escribir_serie("bcch", "pib", serie(("2026-01-01", 100)))
    silver.guardar_estado("bcch", {"a": 1})
    silver.guardar_estado("bcch", {"a": 2})
    assert cambios("bcch", "pib") == []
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
    actual, registro = silver.leer("bcch", "pib.json"), revisiones.leer("bcch", "pib")
    for dia, datos in versiones.items():
        assert revisiones.reconstruir(actual, registro, dia)["datos"] == datos
    # Un día intermedio queda como la versión vigente ese día.
    assert revisiones.reconstruir(actual, registro, "2026-11-15")["datos"] == versiones["2026-11-01"]


def test_tablas_se_identifican_por_sus_dimensiones(lago, monkeypatch):
    monkeypatch.setattr(revisiones, "hoy", lambda: "2026-12-07")
    columnas = ["pais", "anio", "valor"]
    inicial = [{"pais": "Chile", "anio": 2025, "valor": 1}, {"pais": "Perú", "anio": 2025, "valor": 2}]
    silver.escribir_tabla("fmi", "t.json", "t", columnas, inicial)
    silver.escribir_tabla("fmi", "t.json", "t", columnas,
                          [{"pais": "Chile", "anio": 2025, "valor": 1.5}, {"pais": "Perú", "anio": 2025, "valor": 2}])
    assert cambios("fmi", "t") == [{"detectado": "2026-12-07", "fila": {"pais": "Chile", "anio": 2025},
                                            "tipo": "revision", "antes": 1, "despues": 1.5}]
    # Cobertura desde el 7: el mismo día, antes de la revisión, no se puede pedir; se prueba con el registro
    # corrido un día hacia atrás.
    registro = [dict(c, detectado="2026-12-06") if c["tipo"] == "inicio" else c for c in revisiones.leer("fmi", "t")]
    pasado = revisiones.reconstruir(silver.leer("fmi", "t.json"), registro, "2026-12-06")
    assert pasado["registros"] == inicial


def test_no_compara_tablas_con_identificadores_repetidos():
    tabla = {"columnas": ["pais", "valor"], "registros": [{"pais": "Chile", "valor": 1}, {"pais": "Chile", "valor": 2}]}
    assert revisiones.diferencias(tabla, {**tabla, "registros": tabla["registros"][:1]}) == []


def test_no_compara_si_cambio_la_forma_del_archivo():
    viejo = {"registros": [{"pais": "Chile", "valor": 1}]}  # formato antiguo, sin columnas
    nuevo = {"columnas": ["pais", "valor"], "registros": [{"pais": "Chile", "valor": 2}]}
    assert revisiones.diferencias(viejo, nuevo) == []
    assert revisiones.diferencias({**nuevo, "columnas": ["pais", "anio", "valor"]}, nuevo) == []


def test_cambio_de_forma_deja_una_brecha_que_reconstruir_no_cruza(lago, monkeypatch):
    columnas = ["pais", "valor"]
    monkeypatch.setattr(revisiones, "hoy", lambda: "2026-12-01")
    silver.escribir_tabla("fmi", "t.json", "t", columnas, [{"pais": "Chile", "valor": 1}])
    monkeypatch.setattr(revisiones, "hoy", lambda: "2026-12-05")
    silver.escribir_tabla("fmi", "t.json", "t", ["pais", "anio", "valor"], [{"pais": "Chile", "anio": 2025, "valor": 2}])
    monkeypatch.setattr(revisiones, "hoy", lambda: "2026-12-07")
    silver.escribir_tabla("fmi", "t.json", "t", ["pais", "anio", "valor"], [{"pais": "Chile", "anio": 2025, "valor": 3}])
    actual, registro = silver.leer("fmi", "t.json"), revisiones.leer("fmi", "t")
    assert [c["tipo"] for c in registro] == ["inicio", "sin_registro", "revision"]
    assert revisiones.reconstruir(actual, registro, "2026-12-06")["registros"][0]["valor"] == 2
    with pytest.raises(ValueError, match="2026-12-05"):
        revisiones.reconstruir(actual, registro, "2026-12-02")


def test_si_falla_el_registro_queda_una_brecha_y_silver_igual_se_escribe(lago, monkeypatch):
    silver.escribir_serie("bcch", "pib", serie(("2026-01-01", 100)))

    def falla(*_):
        raise OSError("disco lleno")
    monkeypatch.setattr(revisiones, "diferencias", falla)
    silver.escribir_serie("bcch", "pib", serie(("2026-01-01", 101)))
    assert silver.leer("bcch", "pib.json")["datos"] == serie(("2026-01-01", 101))
    assert [c["tipo"] for c in revisiones.leer("bcch", "pib")] == ["inicio", "sin_registro"]


def test_reconstruye_bien_aunque_el_registro_este_desordenado():
    actual = {"clave": "x", "datos": serie(("2026-01-01", 3))}
    registro = [  # orden del archivo distinto al de las fechas
        {"detectado": "2026-12-07", "tipo": "inicio"},
        {"detectado": "2026-12-07", "periodo": "2026-01-01", "tipo": "nuevo", "despues": 1},
        {"detectado": "2026-12-10", "periodo": "2026-01-01", "tipo": "revision", "antes": 2, "despues": 3},
        {"detectado": "2026-12-09", "periodo": "2026-01-01", "tipo": "revision", "antes": 1, "despues": 2},
    ]
    assert revisiones.reconstruir(actual, registro, "2026-12-08")["datos"] == serie(("2026-01-01", 1))


def test_rechaza_fechas_anteriores_a_la_cobertura(lago, monkeypatch):
    monkeypatch.setattr(revisiones, "hoy", lambda: "2026-12-07")
    silver.escribir_serie("bcch", "pib", serie(("2026-01-01", 100)))
    actual, registro = silver.leer("bcch", "pib.json"), revisiones.leer("bcch", "pib")
    assert revisiones.reconstruir(actual, registro, "2026-12-07")["datos"] == serie(("2026-01-01", 100))
    with pytest.raises(ValueError, match="desde el 2026-12-07"):
        revisiones.reconstruir(actual, registro, "2026-10-01")
    with pytest.raises(ValueError, match="todavía"):
        revisiones.reconstruir(actual, [], "2026-12-07")


def test_archivos_que_ya_existian_empiezan_su_cobertura_aunque_no_cambien(lago, monkeypatch):
    silver.escribir_serie("bcch", "pib", serie(("2026-01-01", 100)))
    revisiones.ruta("bcch", "pib").unlink()  # como un archivo anterior a este registro
    monkeypatch.setattr(revisiones, "hoy", lambda: "2026-12-08")
    silver.escribir_serie("bcch", "pib", serie(("2026-01-01", 100)))
    assert revisiones.leer("bcch", "pib") == [{"detectado": "2026-12-08", "tipo": "inicio"}]


def test_no_anota_si_silver_no_cambio(lago, monkeypatch):
    silver.escribir_serie("bcch", "pib", serie(("2026-01-01", 100)))
    llamadas = []
    monkeypatch.setattr(revisiones, "anotar", lambda *a: llamadas.append(a))
    silver.escribir_serie("bcch", "pib", serie(("2026-01-01", 100)))
    assert llamadas == []


def test_recupera_un_inicio_que_fallo_a_medias(lago, monkeypatch):
    destino = revisiones.ruta("bcch", "pib")
    destino.parent.mkdir(parents=True)
    destino.write_text('{"detectado": "2026-12-0')  # quedó escrito a medias
    monkeypatch.setattr(revisiones, "hoy", lambda: "2026-12-09")
    silver.escribir_serie("bcch", "pib", serie(("2026-01-01", 100)))
    registro = revisiones.leer("bcch", "pib")
    assert registro[-1] == {"detectado": "2026-12-09", "tipo": "inicio"}
    assert registro[0]["tipo"] == "sin_registro"


def test_una_linea_cortada_es_un_hueco_que_reconstruir_no_cruza(lago, monkeypatch):
    monkeypatch.setattr(revisiones, "hoy", lambda: "2026-12-01")
    silver.escribir_serie("bcch", "pib", serie(("2026-01-01", 100)))
    destino = revisiones.ruta("bcch", "pib")
    # Interrupción a medias, cortando dentro de una "é" (2 bytes en UTF-8).
    destino.write_bytes(destino.read_bytes() + '{"detectado":"2026-12-05","motivo":"é'.encode()[:-1])
    monkeypatch.setattr(revisiones, "hoy", lambda: "2026-12-07")
    silver.escribir_serie("bcch", "pib", serie(("2026-01-01", 101)))
    actual, registro = silver.leer("bcch", "pib.json"), revisiones.leer("bcch", "pib")
    assert [c["tipo"] for c in registro] == ["inicio", "sin_registro", "revision"]
    assert revisiones.reconstruir(actual, registro, "2026-12-07")["datos"] == serie(("2026-01-01", 101))
    with pytest.raises(ValueError):
        revisiones.reconstruir(actual, registro, "2026-12-03")
