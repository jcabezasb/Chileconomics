"""Pruebas de los modelos de series de tiempo (python/modelos/, config/modelos.yaml)."""

import json
import random
import subprocess
import sys
from pathlib import Path

import pytest

import construir_gold as gold
import estimar_modelos
import modelos
from config import ErrorDeConfiguracion
from lago import silver
from modelos import arima, evaluacion, laboratorio, referencias, series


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


def _paseo_aleatorio(n, semilla=3):
    """x_t = x_{t-1} + e_t: no vuelve a ninguna media (tiene raíz unitaria)."""
    azar = random.Random(semilla)
    x, valores = 100.0, []
    for _ in range(n):
        x += azar.gauss(0, 1)
        valores.append(round(x, 6))
    return valores


ARIMA = {"id": "arima_automatico", "nombre": "ARIMA automático", "tipo": "arima", "max_d": 1, "prueba": "kpss",
         "significancia": 0.05, "constante": True, "max_p": 2, "max_q": 1, "criterio": "aic", "max_iteraciones": 500,
         "explicacion": "Texto."}
VARIABLE = {"id": "inflacion", "nombre": "Inflación anual", "indicador": "inflacion", "desde": "2001-01-01",
            "minimo_observaciones": 60, "horizontes": [1, 3, 6, 12], "modelos": [ARIMA]}


# --- Piezas comunes --------------------------------------------------------------------------------

def test_fechas_siguientes_cruza_el_anio():
    assert series.fechas_siguientes("2026-11-01", 3, "M") == ["2026-12-01", "2027-01-01", "2027-02-01"]
    assert series.fechas_siguientes("2026-07-01", 2, "T") == ["2026-10-01", "2027-01-01"]


def test_muestra_filtra_desde_y_quita_vacios_del_final():
    datos = _mensual([1.0, 2.0, 3.0, None], desde=(2000, 11))
    fechas, valores = series.muestra(datos, "2000-12-01", "M")
    assert fechas == ["2000-12-01", "2001-01-01"] and valores == [2.0, 3.0]


def test_muestra_rechaza_meses_faltantes():
    datos = _mensual([1.0, 2.0, 3.0])
    del datos[1]
    with pytest.raises(ValueError, match="falta"):
        series.muestra(datos, "2001-01-01", "M")
    with pytest.raises(ValueError, match="vacío"):
        series.muestra(_mensual([1.0, None, 3.0]), "2001-01-01", "M")


# --- Diferenciación (d) ----------------------------------------------------------------------------

@pytest.mark.parametrize("prueba", arima.PRUEBAS)
def test_serie_estacionaria_no_se_diferencia(prueba):
    d, pruebas = arima.elegir_d(_ar1(300), ARIMA | {"prueba": prueba})
    assert d == 0
    assert [p["d"] for p in pruebas] == [0] and pruebas[0]["estacionaria"]


@pytest.mark.parametrize("prueba", arima.PRUEBAS)
def test_paseo_aleatorio_se_diferencia_una_vez(prueba):
    d, pruebas = arima.elegir_d(_paseo_aleatorio(300), ARIMA | {"prueba": prueba})
    assert d == 1
    assert [(p["d"], p["estacionaria"]) for p in pruebas] == [(0, False), (1, True)]


def test_max_d_cero_obliga_a_modelar_el_nivel():
    d, pruebas = arima.elegir_d(_paseo_aleatorio(300), ARIMA | {"max_d": 0})
    assert d == 0 and len(pruebas) == 1 and not pruebas[0]["estacionaria"]


# --- Estimación ------------------------------------------------------------------------------------

def test_ar1_simulado_recupera_el_modelo_y_las_bandas_se_abren():
    futuras = series.fechas_siguientes("2025-12-01", 12, "M")
    salida = arima.estimar(ARIMA, _ar1(300), futuras, [68, 95])
    esp = salida["especificacion"]
    assert esp["orden"] == [1, 0, 0]
    coeficientes = {c["nombre"]: c["valor"] for c in esp["coeficientes"]}
    assert coeficientes["ar.L1"] == pytest.approx(0.7, abs=0.1)
    assert coeficientes["const"] == pytest.approx(3.0, abs=0.2)
    # Se probaron todas las combinaciones de la grilla, y la elegida es la de menor AIC.
    assert len(esp["candidatos"]) == 3 * 2
    assert min(c["aic"] for c in esp["candidatos"] if c["convergio"]) == esp["aic"]
    assert esp["diferenciacion"]["prueba"] == "kpss"

    pronostico = salida["pronostico"]
    assert [p["horizonte"] for p in pronostico] == list(range(1, 13))
    assert [p["date"] for p in pronostico] == futuras
    for p in pronostico:
        (bajo68, alto68), (bajo95, alto95) = p["bandas"]["68"], p["bandas"]["95"]
        assert bajo95 < bajo68 < p["value"] < alto68 < alto95
    anchos = [p["bandas"]["95"][1] - p["bandas"]["95"][0] for p in pronostico]
    assert anchos == sorted(anchos)
    # A 12 meses, un AR(1) con phi = 0,7 ya volvió casi a su media.
    assert pronostico[-1]["value"] == pytest.approx(3.0, abs=0.3)


def test_paseo_aleatorio_se_estima_en_diferencias():
    salida = arima.estimar(ARIMA | {"constante": False}, _paseo_aleatorio(300), ["2026-01-01"], [95])
    assert salida["especificacion"]["orden"][1] == 1


def test_max_iteraciones_viene_de_la_configuracion():
    # Un modelo que no converge en ese máximo se descarta: con muy pocos pasos, uno que sí se puede estimar se pierde.
    valores = _ar1(300)
    assert arima._ajustar(valores, (2, 0, 1), ARIMA | {"max_iteraciones": 1}) is None
    assert arima._ajustar(valores, (2, 0, 1), ARIMA) is not None


def test_criterio_bic_elige_entre_los_mismos_candidatos():
    salida = arima.estimar(ARIMA | {"criterio": "bic"}, _ar1(300), ["2026-01-01"], [95])
    esp = salida["especificacion"]
    assert min(c["bic"] for c in esp["candidatos"] if c["convergio"]) == esp["bic"]


# --- Una variable con sus modelos ------------------------------------------------------------------

def test_variable_completa_y_reproducible():
    indicador = {"unidad": "%", "frecuencia": "M", "datos": _mensual(_ar1(120))}
    salida = modelos.estimar_variable(VARIABLE, indicador, [68, 95])
    assert salida == modelos.estimar_variable(VARIABLE, indicador, [68, 95])
    json.dumps(salida, allow_nan=False)  # sin NaN: gold no los acepta
    assert salida["muestra"] == {"desde": "2001-01-01", "hasta": "2010-12-01", "observaciones": 120}
    assert salida["ultimo_dato"] == indicador["datos"][-1]
    assert salida["horizontes"] == [1, 3, 6, 12] and salida["bandas"] == [68, 95]
    assert salida["serie"] == {"indicador": "inflacion", "unidad": "%", "frecuencia": "M"}
    assert [m["id"] for m in salida["modelos"]] == ["arima_automatico"]
    assert salida["modelos"][0]["pronostico"][0]["date"] == "2011-01-01"
    assert len(salida["modelos"][0]["pronostico"]) == 12


def test_pocos_datos_no_estima():
    indicador = {"unidad": "%", "frecuencia": "M", "datos": _mensual(_ar1(40))}
    with pytest.raises(ValueError, match="40 datos"):
        modelos.estimar_variable(VARIABLE, indicador, [68, 95])


def test_construir_sin_indicador_no_publica_nada():
    assert modelos.construir(lambda ident: None) == {}


# --- Configuración ---------------------------------------------------------------------------------

def test_configuracion_de_modelos_coherente():
    indicadores = {d[0] for d in gold._definiciones()}
    assert modelos.NOTA and sorted(modelos.BANDAS) == modelos.BANDAS
    assert all(0 < b < 100 for b in modelos.BANDAS)
    ids = [v["id"] for v in modelos.VARIABLES]
    assert len(ids) == len(set(ids))
    for variable in modelos.VARIABLES:
        assert variable["indicador"] in indicadores, variable["id"]
        assert variable["horizontes"] == sorted(variable["horizontes"]) and variable["horizontes"][0] >= 1
        assert variable["modelos"], variable["id"]
        ids_modelos = [m["id"] for m in variable["modelos"]]
        assert len(ids_modelos) == len(set(ids_modelos)), variable["id"]
        for modelo in variable["modelos"]:
            assert modelo["tipo"] in modelos.TIPOS, modelo["id"]
            assert modelo["explicacion"].strip()
            if modelo["tipo"] == "arima":
                assert modelo["max_iteraciones"] >= 1, modelo["id"]
            if modelo["tipo"] == "arima" and "orden" not in modelo:
                assert modelo["criterio"] in arima.CRITERIOS and modelo["prueba"] in arima.PRUEBAS
                assert 0 < modelo["significancia"] < 1 and modelo["max_d"] in (0, 1, 2)


def test_constante_con_max_d_dos_se_rechaza_al_cargar():
    # Con d = 2, statsmodels no acepta una tendencia lineal: todos los candidatos fallarían.
    con_dos = VARIABLE | {"modelos": [ARIMA | {"max_d": 2}]}
    with pytest.raises(ErrorDeConfiguracion, match="max_d"):
        modelos.validar([con_dos])
    modelos.validar([VARIABLE | {"modelos": [ARIMA | {"max_d": 2, "constante": False}]}])
    modelos.validar(modelos.VARIABLES)


# --- Gold ------------------------------------------------------------------------------------------

def _ipc_desde_inflacion(inflaciones):
    """Un IPC cuyo indicador de inflación anual da exactamente esas tasas (12 meses de base en 100)."""
    ipc = [100.0] * 12
    for tasa in inflaciones:
        ipc.append(ipc[-12] * (1 + tasa / 100))
    return _mensual(ipc, desde=(2000, 1))


def test_estimar_modelos_publica_la_inflacion(lago, monkeypatch):
    # Grilla chica para que la prueba sea rápida; la configuración real se revisa arriba.
    monkeypatch.setattr(modelos, "VARIABLES", [VARIABLE])
    silver.escribir("bcch", "ipc_general.json", {"clave": "ipc_general", "datos": _ipc_desde_inflacion(_ar1(150))})
    assert gold.construir_gold() == 0
    assert not (lago / "gold" / "modelos").exists()  # la sincronización ya no estima modelos
    assert estimar_modelos.main() == 0
    salida = json.loads((lago / "gold" / "modelos" / "inflacion.json").read_text(encoding="utf-8"))
    assert salida["serie"]["indicador"] == "inflacion"
    assert salida["muestra"]["observaciones"] == 150
    assert len(salida["modelos"][0]["pronostico"]) == max(salida["horizontes"])
    assert "académico" in salida["nota"]


def test_estimar_modelos_conserva_el_archivo_anterior_y_avisa_si_no_se_puede_estimar(lago):
    anterior = lago / "gold" / "modelos" / "inflacion.json"
    anterior.parent.mkdir(parents=True)
    anterior.write_text('{"antes": true}', encoding="utf-8")
    silver.escribir("bcch", "ipc_general.json", {"clave": "ipc_general", "datos": _ipc_desde_inflacion(_ar1(20))})
    assert gold.construir_gold() == 0
    assert estimar_modelos.main() == 1
    assert json.loads(anterior.read_text(encoding="utf-8")) == {"antes": True}


def test_estimar_modelos_borra_las_variables_que_ya_no_estan_en_la_configuracion(lago, monkeypatch):
    monkeypatch.setattr(modelos, "VARIABLES", [VARIABLE])
    vieja = lago / "gold" / "modelos" / "inflacion_antigua.json"  # por ejemplo, una variable renombrada
    vieja.parent.mkdir(parents=True)
    vieja.write_text('{"antes": true}', encoding="utf-8")
    silver.escribir("bcch", "ipc_general.json", {"clave": "ipc_general", "datos": _ipc_desde_inflacion(_ar1(150))})
    assert gold.construir_gold() == 0
    assert estimar_modelos.main() == 0
    assert sorted(p.name for p in (lago / "gold" / "modelos").iterdir()) == ["inflacion.json"]


# --- Laboratorio (python/modelos/laboratorio.py) ------------------------------------------------------

CON_LABORATORIO = {**VARIABLE, "laboratorio": {"serie_mensual": "inflacion_mensual", "modelo": "arima_automatico",
                                               "rezagos": 24, "residuos_iniciales": 12, "significancia": 0.05}}


def _gold_con_laboratorio(monkeypatch):
    monkeypatch.setattr(modelos, "VARIABLES", [CON_LABORATORIO])
    silver.escribir("bcch", "ipc_general.json", {"clave": "ipc_general", "datos": _ipc_desde_inflacion(_ar1(150))})
    assert gold.construir_gold() == 0


def test_estimar_modelos_publica_el_laboratorio_y_lo_repone_si_falta(lago, monkeypatch, capsys):
    _gold_con_laboratorio(monkeypatch)
    assert estimar_modelos.main() == 0
    archivo = lago / "gold" / "modelos" / "laboratorio" / "inflacion.json"
    salida = json.loads(archivo.read_text(encoding="utf-8"))
    assert len(salida["candidatos"]) == 6
    assert "académico" in salida["nota"]
    capsys.readouterr()
    assert estimar_modelos.main(["--pendientes"]) == 0
    assert capsys.readouterr().out == ""
    archivo.unlink()
    assert estimar_modelos.main(["--pendientes"]) == 0
    assert capsys.readouterr().out == "inflacion\n"


def test_si_falla_el_laboratorio_queda_el_anterior_y_los_modelos_se_publican(lago, monkeypatch):
    _gold_con_laboratorio(monkeypatch)
    archivo = lago / "gold" / "modelos" / "laboratorio" / "inflacion.json"
    archivo.parent.mkdir(parents=True)
    archivo.write_text('{"antes": true}', encoding="utf-8")

    def falla(*_):
        raise ValueError("no se pudo")

    monkeypatch.setattr(laboratorio, "armar", falla)
    assert estimar_modelos.main() == 1
    assert json.loads(archivo.read_text(encoding="utf-8")) == {"antes": True}
    assert (lago / "gold" / "modelos" / "inflacion.json").exists()


def test_se_borra_el_laboratorio_de_una_variable_que_ya_no_lo_tiene(lago, monkeypatch, capsys):
    _gold_con_laboratorio(monkeypatch)
    monkeypatch.setattr(modelos, "VARIABLES", [VARIABLE])
    archivo = lago / "gold" / "modelos" / "laboratorio" / "inflacion.json"
    archivo.parent.mkdir(parents=True)
    archivo.write_text("{}", encoding="utf-8")
    assert estimar_modelos.main(["--pendientes"]) == 0
    assert "laboratorio/inflacion (retirada)" in capsys.readouterr().out
    assert estimar_modelos.main() == 0
    assert not archivo.exists()


# --- Solo se estima con datos nuevos ---------------------------------------------------------------

def test_huella_cambia_con_un_dato_nuevo_o_corregido_de_la_muestra():
    datos = _mensual(_ar1(120), desde=(2000, 1))  # la muestra parte en 2001-01
    indicador = {"unidad": "%", "frecuencia": "M", "datos": datos}
    base = modelos.huella(VARIABLE, indicador)
    assert base == modelos.huella(VARIABLE, json.loads(json.dumps(indicador)))

    nuevo = indicador | {"datos": datos + _mensual([3.1], desde=(2010, 1))}
    corregido = indicador | {"datos": [d | {"value": 9.9} if d["date"] == "2005-06-01" else d for d in datos]}
    otra_config = VARIABLE | {"horizontes": [1, 24]}
    assert modelos.huella(VARIABLE, nuevo) != base
    assert modelos.huella(VARIABLE, corregido) != base
    assert modelos.huella(otra_config, indicador) != base

    # Un dato anterior al inicio de la muestra no entra a la estimación: no cambia nada.
    antes = indicador | {"datos": [d | {"value": 9.9} if d["date"] == "2000-06-01" else d for d in datos]}
    assert modelos.huella(VARIABLE, antes) == base


def test_huella_cambia_con_el_codigo(monkeypatch):
    indicador = {"unidad": "%", "frecuencia": "M", "datos": _mensual(_ar1(120))}
    base = modelos.huella(VARIABLE, indicador)
    monkeypatch.setattr(modelos, "VERSION_CODIGO", "otra version")
    assert modelos.huella(VARIABLE, indicador) != base


def test_version_del_codigo_es_estable():
    assert modelos._version_codigo() == modelos.VERSION_CODIGO
    assert len(modelos.VERSION_CODIGO) == 64


def test_pendientes_son_las_variables_sin_archivo_o_con_otra_huella(monkeypatch):
    monkeypatch.setattr(modelos, "VARIABLES", [VARIABLE])
    indicador = {"unidad": "%", "frecuencia": "M", "datos": _mensual(_ar1(120))}
    al_dia = {"huella_datos": modelos.huella(VARIABLE, indicador)}
    assert modelos.pendientes(lambda i: indicador, lambda i: None) == ["inflacion"]
    assert modelos.pendientes(lambda i: indicador, lambda i: {"huella_datos": "otra"}) == ["inflacion"]
    assert modelos.pendientes(lambda i: indicador, lambda i: al_dia) == []
    # Un archivo publicado que no es un objeto JSON se estima de nuevo, sin romper la revisión.
    assert modelos.pendientes(lambda i: indicador, lambda i: ["no", "es", "un", "objeto"]) == ["inflacion"]
    # Sin indicador, o con un hueco en la muestra, queda pendiente: al estimarla se avisa el error.
    assert modelos.pendientes(lambda i: None, lambda i: al_dia) == ["inflacion"]
    con_hueco = indicador | {"datos": indicador["datos"][:50] + indicador["datos"][51:]}
    assert modelos.pendientes(lambda i: con_hueco, lambda i: al_dia) == ["inflacion"]


def test_estimar_modelos_solo_estima_si_cambiaron_los_datos(lago, monkeypatch, capsys):
    monkeypatch.setattr(modelos, "VARIABLES", [VARIABLE])
    inflaciones = _ar1(150)
    silver.escribir("bcch", "ipc_general.json", {"clave": "ipc_general", "datos": _ipc_desde_inflacion(inflaciones)})
    assert gold.construir_gold() == 0
    assert estimar_modelos.main() == 0
    archivo = lago / "gold" / "modelos" / "inflacion.json"
    publicado = archivo.read_text(encoding="utf-8")
    capsys.readouterr()

    # Sin datos nuevos no se estima (si se intentara, esto fallaría) y el archivo queda igual.
    def sin_estimar(tipo):
        raise AssertionError(f"no debía estimar {tipo}")

    estimar = modelos._estimador
    monkeypatch.setattr(modelos, "_estimador", sin_estimar)
    assert estimar_modelos.main(["--pendientes"]) == 0
    assert capsys.readouterr().out == ""
    assert estimar_modelos.main() == 0
    assert "sin datos nuevos" in capsys.readouterr().out
    assert archivo.read_text(encoding="utf-8") == publicado

    # Con --todas se estima igual (por ejemplo, para forzarlo a mano) y sale el mismo archivo.
    usados = []

    def espia(tipo):
        usados.append(tipo)
        return estimar(tipo)

    monkeypatch.setattr(modelos, "_estimador", espia)
    assert estimar_modelos.main(["--todas"]) == 0
    assert usados == ["arima"]
    assert archivo.read_text(encoding="utf-8") == publicado
    monkeypatch.setattr(modelos, "_estimador", estimar)

    # Una corrección de un mes pasado de la muestra sí se estima de nuevo.
    inflaciones[100] += 1
    silver.escribir("bcch", "ipc_general.json", {"clave": "ipc_general", "datos": _ipc_desde_inflacion(inflaciones)})
    assert gold.construir_gold() == 0
    capsys.readouterr()
    assert estimar_modelos.main(["--pendientes"]) == 0
    assert capsys.readouterr().out == "inflacion\n"
    assert estimar_modelos.main() == 0
    assert archivo.read_text(encoding="utf-8") != publicado


def test_pendientes_avisa_archivos_retirados_y_estimar_los_borra(lago, monkeypatch, capsys):
    monkeypatch.setattr(modelos, "VARIABLES", [VARIABLE])
    silver.escribir("bcch", "ipc_general.json", {"clave": "ipc_general", "datos": _ipc_desde_inflacion(_ar1(150))})
    assert gold.construir_gold() == 0
    assert estimar_modelos.main() == 0
    retirado = lago / "gold" / "modelos" / "vieja.json"
    retirado.write_text("{}", encoding="utf-8")
    capsys.readouterr()

    # Ninguna variable tiene datos nuevos, pero queda un archivo por borrar: hay trabajo pendiente.
    def sin_estimar(tipo):
        raise AssertionError(f"no debía estimar {tipo}")

    monkeypatch.setattr(modelos, "_estimador", sin_estimar)
    assert estimar_modelos.main(["--pendientes"]) == 0
    assert capsys.readouterr().out == "vieja (retirada)\n"
    assert estimar_modelos.main() == 0
    assert not retirado.exists()
    capsys.readouterr()
    assert estimar_modelos.main(["--pendientes"]) == 0
    assert capsys.readouterr().out == ""


def test_revisar_pendientes_no_necesita_statsmodels():
    # En GitHub, la revisión corre antes de instalar requirements-modelos.txt.
    codigo = ("import sys, estimar_modelos, modelos; "
              "assert not any(m.split('.')[0] in ('statsmodels', 'numpy', 'scipy', 'pandas') for m in sys.modules)")
    subprocess.run([sys.executable, "-c", codigo], check=True, cwd=Path(estimar_modelos.__file__).parent)


# --- Referencias simples (etapa 2) ------------------------------------------------------------------

FECHAS_FUTURAS = series.fechas_siguientes("2026-11-01", 12, "M")


def test_paseo_aleatorio_repite_el_ultimo_dato_y_sus_bandas_se_abren():
    valores = _paseo_aleatorio(120)
    estimado = referencias.estimar({"tipo": "paseo_aleatorio"}, valores, FECHAS_FUTURAS, [68, 95])
    camino = estimado["pronostico"]
    assert {p["value"] for p in camino} == {series.redondear(valores[-1])}
    ancho = [p["bandas"]["95"][1] - p["bandas"]["95"][0] for p in camino]
    # La incertidumbre se acumula: a 4 meses, la banda es el doble de ancha que a 1 (raíz de 4).
    assert ancho[3] == pytest.approx(2 * ancho[0], rel=1e-3)
    assert camino[0]["bandas"]["68"][1] - camino[0]["bandas"]["68"][0] < ancho[0]


def test_promedio_historico_pronostica_el_promedio_con_bandas_parejas():
    valores = _ar1(120)
    estimado = referencias.estimar({"tipo": "promedio_historico"}, valores, FECHAS_FUTURAS, [95])
    camino = estimado["pronostico"]
    assert camino[0]["value"] == pytest.approx(sum(valores) / len(valores), abs=1e-4)
    assert camino[0]["bandas"] == camino[-1]["bandas"]
    assert estimado["especificacion"]["modelo"] == "Promedio histórico"


def test_orden_fijo_estima_un_ar1_sin_buscar():
    ar1 = {"id": "ar1", "tipo": "arima", "orden": [1, 0, 0], "constante": True, "max_iteraciones": 500}
    estimado = arima.estimar(ar1, _ar1(200, phi=0.7), FECHAS_FUTURAS, [95])
    especificacion = estimado["especificacion"]
    assert especificacion["orden"] == [1, 0, 0] and especificacion["busqueda"] == "orden fijo"
    assert especificacion["candidatos"] == [] and especificacion["diferenciacion"] == {"fija": True}
    phi = next(c["valor"] for c in especificacion["coeficientes"] if c["nombre"] == "ar.L1")
    assert 0.55 < phi < 0.85


# --- Evaluación fuera de muestra (etapa 2) ----------------------------------------------------------

def test_evaluacion_usa_solo_los_datos_conocidos_en_cada_origen():
    # Una serie que sube de a 1 por mes: el paseo aleatorio se equivoca exactamente en h (pronostica el último dato
    # y el dato real está h más arriba). Si mirara el futuro, el error sería 0.
    valores = [float(i) for i in range(40)]
    paseo = {"id": "paseo_aleatorio", "tipo": "paseo_aleatorio"}
    errores = evaluacion.errores_del_modelo(paseo, valores, range(20, 39), [1, 3], 12, modelos.TIPOS)
    assert set(errores[1]) == {-1.0} and set(errores[3]) == {-3.0}
    assert len(errores[1]) == 19 and len(errores[3]) == 17  # los últimos orígenes no tienen dato a 3 meses


def test_evaluacion_resume_errores_y_elige_ganador_por_horizonte():
    fechas = [p["date"] for p in _mensual([0] * 120)]
    valores = _ar1(120, phi=0.9)
    variable = VARIABLE | {"horizontes": [1, 12],
                           "evaluacion": {"desde": "2007-01-01", "reespecificar_cada": 12,
                                          "referencia": "paseo_aleatorio", "nota": "Nota."},
                           "modelos": [{"id": "paseo_aleatorio", "nombre": "Paseo", "tipo": "paseo_aleatorio"},
                                       {"id": "promedio_historico", "nombre": "Promedio",
                                        "tipo": "promedio_historico"}]}
    resultado = evaluacion.evaluar(variable, fechas, valores, modelos.TIPOS)
    assert resultado["desde"] == "2007-01-01" and resultado["origenes"] == 47
    paseo, promedio = resultado["modelos"]
    assert [f["relativo_referencia"] for f in paseo["errores"]] == [1.0, 1.0]
    assert paseo["errores"][0]["n"] == 47 and paseo["errores"][1]["n"] == 36
    assert all(f["rmse"] >= f["mae"] >= abs(f["sesgo"]) for f in paseo["errores"] + promedio["errores"])
    # Con mucha memoria (phi = 0,9) el último dato es mejor guía a 1 mes que el promedio.
    assert resultado["ganadores"][0] == {"horizonte": 1, "modelo": "paseo_aleatorio"}


def test_sin_evaluacion_configurada_no_hay_bloque():
    assert evaluacion.evaluar(VARIABLE, ["2020-01-01", "2020-02-01"], [1.0, 2.0], modelos.TIPOS) is None


def test_referencia_de_la_evaluacion_tiene_que_ser_un_modelo_de_la_variable():
    con_otra = VARIABLE | {"evaluacion": {"desde": "2010-01-01", "reespecificar_cada": 12, "referencia": "no_existe",
                                          "nota": "Nota."}}
    with pytest.raises(ErrorDeConfiguracion, match="referencia"):
        modelos.validar([con_otra])
    with pytest.raises(ErrorDeConfiguracion, match="tipo desconocido"):
        modelos.validar([VARIABLE | {"modelos": [ARIMA | {"tipo": "prophet"}]}])
