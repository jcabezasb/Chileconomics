"""Pruebas de los modelos de series de tiempo (python/modelos/, config/modelos.yaml)."""

import json
import random

import pytest

import construir_gold as gold
import modelos
from lago import silver
from modelos import arima


def _mensual(valores, desde=(2001, 1)):
    anio, mes = desde
    datos = []
    for valor in valores:
        datos.append({"date": f"{anio}-{mes:02d}-01", "value": valor})
        anio, mes = (anio + 1, 1) if mes == 12 else (anio, mes + 1)
    return datos


def _ar1(n, phi=0.7, media=3.0, semilla=7):
    """Un AR(1) simulado: x_t = media + phi (x_{t-1} − media) + e_t, con semilla fija."""
    azar = random.Random(semilla)
    x, valores = media, []
    for _ in range(n):
        x = media + phi * (x - media) + azar.gauss(0, 0.3)
        valores.append(round(x, 6))
    return valores


CONFIG_AR = {"id": "prueba", "nombre": "Prueba", "tipo": "arima", "indicador": "inflacion", "desde": "2001-01-01",
             "minimo_observaciones": 60, "horizontes": [1, 3, 6, 12], "d": 0, "constante": True, "max_p": 2,
             "max_q": 1, "criterio": "aic", "explicacion": "Texto."}


# --- Piezas ----------------------------------------------------------------------------------------

def test_fechas_siguientes_cruza_el_anio():
    assert arima.fechas_siguientes("2026-11-01", 3, "M") == ["2026-12-01", "2027-01-01", "2027-02-01"]
    assert arima.fechas_siguientes("2026-07-01", 2, "T") == ["2026-10-01", "2027-01-01"]


def test_muestra_filtra_desde_y_quita_vacios_del_final():
    datos = _mensual([1.0, 2.0, 3.0, None], desde=(2000, 11))
    fechas, valores = arima.muestra(datos, "2000-12-01", "M")
    assert fechas == ["2000-12-01", "2001-01-01"] and valores == [2.0, 3.0]


def test_muestra_rechaza_meses_faltantes():
    datos = _mensual([1.0, 2.0, 3.0])
    del datos[1]
    with pytest.raises(ValueError, match="falta"):
        arima.muestra(datos, "2001-01-01", "M")
    with pytest.raises(ValueError, match="vacío"):
        arima.muestra(_mensual([1.0, None, 3.0]), "2001-01-01", "M")


# --- Estimación ------------------------------------------------------------------------------------

def test_ar1_simulado_recupera_el_modelo_y_las_bandas_se_abren():
    indicador = {"unidad": "%", "frecuencia": "M", "datos": _mensual(_ar1(300))}
    salida = arima.estimar(CONFIG_AR, indicador, [68, 95])
    esp = salida["especificacion"]
    assert esp["orden"] == [1, 0, 0]
    coeficientes = {c["nombre"]: c["valor"] for c in esp["coeficientes"]}
    assert coeficientes["ar.L1"] == pytest.approx(0.7, abs=0.1)
    assert coeficientes["const"] == pytest.approx(3.0, abs=0.2)
    # Se probaron todas las combinaciones de la grilla, y la elegida es la de menor AIC.
    assert len(esp["candidatos"]) == 3 * 2
    assert min(c["aic"] for c in esp["candidatos"]) == esp["aic"]

    pronostico = salida["pronostico"]
    assert [p["horizonte"] for p in pronostico] == list(range(1, 13))
    assert pronostico[0]["date"] == "2026-01-01"  # 300 meses desde 2001-01 terminan en 2025-12
    for p in pronostico:
        (bajo68, alto68), (bajo95, alto95) = p["bandas"]["68"], p["bandas"]["95"]
        assert bajo95 < bajo68 < p["value"] < alto68 < alto95
    anchos = [p["bandas"]["95"][1] - p["bandas"]["95"][0] for p in pronostico]
    assert anchos == sorted(anchos)
    # A 12 meses, un AR(1) con phi = 0,7 ya volvió casi a su media.
    assert pronostico[-1]["value"] == pytest.approx(3.0, abs=0.3)


def test_salida_completa_y_reproducible():
    indicador = {"unidad": "%", "frecuencia": "M", "datos": _mensual(_ar1(120))}
    salida = arima.estimar(CONFIG_AR, indicador, [68, 95])
    assert salida == arima.estimar(CONFIG_AR, indicador, [68, 95])
    json.dumps(salida, allow_nan=False)  # sin NaN: gold no los acepta
    assert salida["muestra"] == {"desde": "2001-01-01", "hasta": "2010-12-01", "observaciones": 120}
    assert salida["ultimo_dato"] == indicador["datos"][-1]
    assert salida["horizontes"] == [1, 3, 6, 12] and salida["bandas"] == [68, 95]
    assert salida["serie"] == {"indicador": "inflacion", "unidad": "%", "frecuencia": "M"}


def test_pocos_datos_no_estima():
    indicador = {"unidad": "%", "frecuencia": "M", "datos": _mensual(_ar1(40))}
    with pytest.raises(ValueError, match="40 datos"):
        arima.estimar(CONFIG_AR, indicador, [68, 95])


def test_construir_sin_indicador_no_publica_nada():
    assert modelos.construir(lambda ident: None) == {}


# --- Configuración ---------------------------------------------------------------------------------

def test_configuracion_de_modelos_coherente():
    indicadores = {d[0] for d in gold._definiciones()}
    assert modelos.NOTA and modelos.BANDAS == sorted(modelos.BANDAS)
    assert all(0 < b < 100 for b in modelos.BANDAS)
    ids = [m["id"] for m in modelos.MODELOS]
    assert len(ids) == len(set(ids))
    for modelo in modelos.MODELOS:
        assert modelo["tipo"] in modelos.TIPOS, modelo["id"]
        assert modelo["indicador"] in indicadores, modelo["id"]
        assert modelo["horizontes"] == sorted(modelo["horizontes"]) and modelo["horizontes"][0] >= 1
        assert modelo["criterio"] in arima.CRITERIOS
        assert modelo["explicacion"].strip()


# --- Gold ------------------------------------------------------------------------------------------

def _ipc_desde_inflacion(inflaciones):
    """Un IPC cuyo indicador de inflación anual da exactamente esas tasas (12 meses de base en 100)."""
    ipc = [100.0] * 12
    for tasa in inflaciones:
        ipc.append(ipc[-12] * (1 + tasa / 100))
    return _mensual(ipc, desde=(2000, 1))


def test_construir_gold_publica_el_modelo_de_inflacion(lago):
    silver.escribir("bcch", "ipc_general.json", {"clave": "ipc_general", "datos": _ipc_desde_inflacion(_ar1(150))})
    assert gold.construir_gold() == 0
    salida = json.loads((lago / "gold" / "modelos" / "arima_inflacion.json").read_text(encoding="utf-8"))
    assert salida["serie"]["indicador"] == "inflacion"
    assert salida["muestra"]["observaciones"] == 150
    assert len(salida["pronostico"]) == max(salida["horizontes"])
    assert "académico" in salida["nota"]


def test_construir_gold_conserva_el_modelo_anterior_si_no_se_puede_estimar(lago):
    anterior = lago / "gold" / "modelos" / "arima_inflacion.json"
    anterior.parent.mkdir(parents=True)
    anterior.write_text('{"antes": true}', encoding="utf-8")
    silver.escribir("bcch", "ipc_general.json", {"clave": "ipc_general", "datos": _ipc_desde_inflacion(_ar1(20))})
    assert gold.construir_gold() == 0
    assert json.loads(anterior.read_text(encoding="utf-8")) == {"antes": True}
