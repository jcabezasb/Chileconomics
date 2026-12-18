"""Pruebas del semáforo: el color sale de reglas fijas, y sin datos no se inventa un color."""

import pytest

import construir_gold as gold
import semaforo


@pytest.mark.parametrize("valor, esperado", [(3, "verde"), (2, "verde"), (4, "verde"), (4.01, "amarillo"),
                                             (1, "amarillo"), (5.5, "rojo"), (0.5, "rojo")])
def test_color_con_rango_cerrado(valor, esperado):
    assert semaforo.color(valor, (2, 4), (1, 5)) == esperado


def test_color_con_rango_abierto():
    assert semaforo.color(2.5, (2, None), (0, None)) == "verde"
    assert semaforo.color(-0.1, (2, None), (0, None)) == "rojo"
    assert semaforo.color(0.8, (None, 0.3), (None, 1.0)) == "amarillo"


def test_resumir():
    datos = [{"date": f"2026-0{m}-01", "value": v} for m, v in ((1, 1.0), (2, 2.0), (3, 6.0))]
    assert semaforo.resumir(datos, "ultimo") == (6.0, "2026-03-01")
    assert semaforo.resumir(datos, "promedio_3") == (3.0, "2026-03-01")
    assert semaforo.resumir(datos[:2], "promedio_3") == (None, None)


def test_evaluar_explica_la_regla():
    criterio = next(c for c in semaforo.CRITERIOS if c["id"] == "inflacion")
    item = semaforo.evaluar(criterio, {"unidad": "%", "datos": [{"date": "2026-10-01", "value": 4.523}]})
    assert (item["color"], item["valor"], item["fecha"]) == ("amarillo", 4.52, "2026-10-01")
    assert item["rangos"] == {"verde": "entre 2% y 4%", "amarillo": "entre 1% y 2%, o entre 4% y 5%",
                              "rojo": "menos de 1%, o más de 5%"}
    assert item["regla"] == ("Verde: entre 2% y 4%. Amarillo: entre 1% y 2%, o entre 4% y 5%. "
                             "Rojo: menos de 1%, o más de 5%.")
    assert item["fundamento"]


@pytest.mark.parametrize("verde, amarillo, unidad, esperado", [
    # Actividad: solo un límite inferior.
    ((2, None), (0, None), "%", {"verde": "2% o más", "amarillo": "entre 0% y 2%", "rojo": "menos de 0%"}),
    # Balance fiscal: rojo es un déficit de más de 3% del PIB.
    ((-1, None), (-3, None), "%", {"verde": "-1% o más", "amarillo": "entre -3% y -1%", "rojo": "menos de -3%"}),
    # Desempleo: solo un límite superior, en puntos porcentuales.
    ((None, 0.3), (None, 1.0), "puntos porcentuales",
     {"verde": "+0,3 pp o menos", "amarillo": "entre +0,3 pp y +1 pp", "rojo": "más de +1 pp"}),
])
def test_cada_color_dice_su_rango(verde, amarillo, unidad, esperado):
    criterio = {"verde": verde, "amarillo": amarillo}
    assert semaforo.rangos_en_texto(criterio, unidad) == esperado


@pytest.mark.parametrize("criterio", semaforo.CRITERIOS, ids=lambda c: c["id"])
def test_cada_criterio_configurado_tiene_texto_para_los_tres_colores(criterio):
    rangos = semaforo.rangos_en_texto(criterio, "%")
    assert set(rangos) == {"verde", "amarillo", "rojo"} and all(rangos.values())


@pytest.mark.parametrize("valor, decimales, publicado", [
    (3.27, 1, 3.27),     # lejos de un límite: basta un decimal
    (4.03, 2, 4.03),     # con un decimal sería 4,0% (verde), pero es amarillo
    (4.004, 3, 4.004),   # ni con dos decimales alcanza (4,00%)
    (4.0, 1, 4.0),       # justo en el límite cuenta como verde, y 4,0% también
    (1.949, 2, 1.95),    # se publica 1,95: con un decimal el sitio podría mostrar "2,0%" (verde)
])
def test_el_valor_publicado_no_contradice_su_color(valor, decimales, publicado):
    criterio = next(c for c in semaforo.CRITERIOS if c["id"] == "inflacion")
    item = semaforo.evaluar(criterio, {"unidad": "%", "frecuencia": "M",
                                       "datos": [{"date": "2026-10-01", "value": valor}]})
    assert (item["decimales"], item["valor"]) == (decimales, publicado)
    assert semaforo.color(round(item["valor"], item["decimales"]), criterio["verde"], criterio["amarillo"]) == item["color"]


def test_la_historia_dice_sus_decimales_solo_cuando_hacen_falta():
    historia = semaforo.historia(_inflacion(), {"frecuencia": "M", "datos": _mensual([3.0, 4.03])})
    assert "decimales" not in historia[0]
    assert historia[1]["decimales"] == 2


def test_el_promedio_de_3_no_arrastra_ruido_de_decimales():
    # (-0,1 + 0,3 - 0,2) / 3 da -0,00000000000000000925 en el computador, que sería rojo (bajo 0%). El
    # promedio es 0%, que está justo en el límite y cuenta como amarillo.
    actividad = next(c for c in semaforo.CRITERIOS if c["resumen"] == "promedio_3")
    datos = _mensual([-0.1, 0.3, -0.2])
    assert semaforo.resumir(datos, "promedio_3") == (0.0, datos[-1]["date"])
    item = semaforo.evaluar(actividad, {"unidad": "%", "frecuencia": "M", "datos": datos})
    assert (item["valor"], item["color"]) == (0.0, "amarillo")
    assert (item["historia"][-1]["valor"], item["historia"][-1]["color"]) == (0.0, "amarillo")


@pytest.mark.parametrize("valores, color", [
    ([-0.1, 0.3, -0.200001], "rojo"),     # promedio -0,000000333: con 6 decimales se vería "-0,0" (amarillo)
    ([2.0, 2.0, 1.999999], "amarillo"),   # promedio 1,999999667: con 6 decimales se vería "2,0" (verde)
])
def test_el_valor_publicado_conserva_su_color_aunque_haga_falta_mas_de_6_decimales(valores, color):
    actividad = next(c for c in semaforo.CRITERIOS if c["resumen"] == "promedio_3")
    item = semaforo.evaluar(actividad, {"unidad": "%", "frecuencia": "M", "datos": _mensual(valores)})
    assert item["color"] == color
    for punto in (item, {**item["historia"][-1], "decimales": item["historia"][-1].get("decimales", 1)}):
        assert punto["color"] == color
        mostrados = semaforo._redondeos(punto["valor"], punto["decimales"])
        assert {semaforo.color(x, actividad["verde"], actividad["amarillo"]) for x in mostrados} == {color}


def test_sin_datos_no_hay_color():
    criterio = semaforo.CRITERIOS[0]
    assert semaforo.evaluar(criterio, None)["color"] == "sin_datos"
    assert semaforo.evaluar(criterio, {"datos": []})["valor"] is None


def test_cada_criterio_usa_un_indicador_de_gold_y_rangos_coherentes():
    indicadores = {d[0] for d in gold._definiciones()}
    for criterio in semaforo.CRITERIOS:
        assert criterio["indicador"] in indicadores
        assert criterio["resumen"] in semaforo.RESUMENES
        (vmin, vmax), (amin, amax) = criterio["verde"], criterio["amarillo"]
        # El amarillo contiene al verde.
        assert (amin is None or (vmin is not None and amin <= vmin)) and (amax is None or (vmax is not None and amax >= vmax))


# --- Lo que necesita el sitio para mostrarlo (#58) ----------------------------------------------------

def _inflacion():
    return next(c for c in semaforo.CRITERIOS if c["id"] == "inflacion")


def test_evaluar_trae_lo_que_muestra_el_sitio():
    indicador = {"nombre": "Inflación anual (IPC)", "unidad": "%", "frecuencia": "M",
                 "datos": [{"date": "2026-10-01", "value": 4.5}]}
    item = semaforo.evaluar(_inflacion(), indicador)
    assert item["medida"] == "Inflación anual (IPC)"
    assert item["frecuencia"] == "M"
    assert item["ficha"] == "ipc"


@pytest.mark.parametrize("frecuencia, dias", [("M", 120), ("D", 7), ("A", 800)])
def test_plazo_para_dato_atrasado_sale_de_calidad(frecuencia, dias):
    # Gold publica el plazo y el sitio lo compara con la fecha de hoy (como en Fuentes): así el aviso
    # sigue siendo correcto aunque la sincronización deje de correr y gold no se vuelva a armar.
    indicador = {"unidad": "%", "frecuencia": frecuencia, "datos": [{"date": "2026-06-01", "value": 3.0}]}
    item = semaforo.evaluar(_inflacion(), indicador)
    assert item["maximo_dias"] == dias
    assert "atrasado" not in item


def test_sin_frecuencia_no_hay_plazo():
    assert semaforo.evaluar(_inflacion(), None)["maximo_dias"] is None


def test_cada_criterio_dice_donde_verlo_en_el_sitio():
    for criterio in semaforo.CRITERIOS:
        assert isinstance(criterio.get("ficha"), str) and criterio["ficha"], criterio["id"]


# --- Historia de cada criterio (#58, etapa 3) ---------------------------------------------------------

def _mensual(valores, desde=(2026, 1)):
    anio, mes = desde
    datos = []
    for valor in valores:
        datos.append({"date": f"{anio}-{mes:02d}-01", "value": valor})
        anio, mes = (anio + 1, 1) if mes == 12 else (anio, mes + 1)
    return datos


def test_historia_aplica_la_regla_de_hoy_a_cada_mes():
    historia = semaforo.historia(_inflacion(), {"frecuencia": "M", "datos": _mensual([3.0, 4.5, 6.0])})
    assert historia == [{"fecha": "2026-01-01", "valor": 3.0, "color": "verde"},
                        {"fecha": "2026-02-01", "valor": 4.5, "color": "amarillo"},
                        {"fecha": "2026-03-01", "valor": 6.0, "color": "rojo"}]


def test_historia_con_promedio_de_3_usa_los_3_datos_anteriores_de_cada_mes():
    actividad = next(c for c in semaforo.CRITERIOS if c["resumen"] == "promedio_3")
    historia = semaforo.historia(actividad, {"frecuencia": "M", "datos": _mensual([3.0, 0.0, 0.0, 6.0])})
    # Los dos primeros meses no tienen 3 datos: no hay color.
    assert [(p["fecha"], p["valor"]) for p in historia] == [("2026-03-01", 1.0), ("2026-04-01", 2.0)]


def test_historia_con_promedio_de_3_no_promedia_meses_separados_por_un_hueco():
    actividad = next(c for c in semaforo.CRITERIOS if c["resumen"] == "promedio_3")
    # Falta marzo: abril y mayo no tienen los 3 meses seguidos que pide la regla, junio sí.
    datos = [{"date": f"2026-{mes:02d}-01", "value": valor}
             for mes, valor in [(1, 9.0), (2, 0.0), (4, 3.0), (5, 3.0), (6, 3.0)]]
    historia = semaforo.historia(actividad, {"frecuencia": "M", "datos": datos})
    assert [(p["fecha"], p["valor"]) for p in historia] == [("2026-06-01", 3.0)]


def test_historia_de_una_serie_diaria_toma_el_ultimo_dato_de_cada_mes():
    dolar = next(c for c in semaforo.CRITERIOS if c["id"] == "dolar")
    datos = [{"date": "2026-01-05", "value": 1.0}, {"date": "2026-01-30", "value": 15.0},
             {"date": "2026-02-02", "value": 25.0}]
    historia = semaforo.historia(dolar, {"frecuencia": "D", "datos": datos})
    assert historia == [{"fecha": "2026-01-01", "valor": 15.0, "color": "amarillo"},
                        {"fecha": "2026-02-01", "valor": 25.0, "color": "rojo"}]


def test_historia_guarda_solo_los_ultimos_meses_configurados():
    datos = _mensual([3.0] * (semaforo.MESES_HISTORIA + 24), desde=(2010, 1))
    historia = semaforo.historia(_inflacion(), {"frecuencia": "M", "datos": datos})
    assert len(historia) == semaforo.MESES_HISTORIA
    assert historia[-1]["fecha"] == datos[-1]["date"]


def test_historia_anual_cubre_los_mismos_anios():
    fiscal = next(c for c in semaforo.CRITERIOS if c["id"] == "balance_fiscal")
    datos = [{"date": f"{anio}-01-01", "value": -2.0} for anio in range(2000, 2026)]
    historia = semaforo.historia(fiscal, {"frecuencia": "A", "datos": datos})
    assert len(historia) == semaforo.MESES_HISTORIA // 12
    assert historia[-1]["fecha"] == "2025-01-01"


def test_cambio_dice_desde_cuando_tiene_su_color_y_cual_tenia_antes():
    historia = [{"fecha": "2026-01-01", "color": "verde"}, {"fecha": "2026-02-01", "color": "amarillo"},
                {"fecha": "2026-03-01", "color": "rojo"}, {"fecha": "2026-04-01", "color": "rojo"}]
    assert semaforo.cambio(historia) == {"desde": "2026-03-01", "anterior": "amarillo"}


def test_cambio_sin_cambios_en_la_historia():
    historia = [{"fecha": "2026-01-01", "color": "verde"}, {"fecha": "2026-02-01", "color": "verde"}]
    assert semaforo.cambio(historia) == {"desde": "2026-01-01", "anterior": None}
    assert semaforo.cambio([]) is None


def test_evaluar_trae_historia_y_cambio_coherentes_con_el_color_actual():
    indicador = {"unidad": "%", "frecuencia": "M", "datos": _mensual([3.0, 3.5, 4.5])}
    item = semaforo.evaluar(_inflacion(), indicador)
    assert item["historia"][-1]["color"] == item["color"] == "amarillo"
    assert item["cambio"] == {"desde": "2026-03-01", "anterior": "verde"}
    sin_datos = semaforo.evaluar(_inflacion(), None)
    assert (sin_datos["historia"], sin_datos["cambio"]) == ([], None)


def test_sin_historia_del_periodo_actual_no_hay_cambio():
    # Falta abril: mayo no tiene 3 meses seguidos y la historia termina en marzo (verde), pero el color de
    # hoy (promedio de los últimos 3 datos) es rojo. No se puede decir "rojo desde al menos marzo".
    actividad = next(c for c in semaforo.CRITERIOS if c["resumen"] == "promedio_3")
    datos = [{"date": f"2026-{mes:02d}-01", "value": valor}
             for mes, valor in [(1, 3.0), (2, 3.0), (3, 3.0), (5, -12.0)]]
    item = semaforo.evaluar(actividad, {"unidad": "%", "frecuencia": "M", "datos": datos})
    assert item["color"] == "rojo"
    assert item["historia"][-1]["fecha"] == "2026-03-01"
    assert item["cambio"] is None


def test_sin_cambio_si_la_historia_no_da_el_color_de_hoy():
    # Diaria con promedio de 3: hoy se promedian los 3 últimos días (15%, amarillo) y la historia, el último
    # dato de 3 meses (5, 5 y 15: 8,3%, verde). Mismo mes, distinto color: no hay "desde cuándo" válido.
    dolar = dict(next(c for c in semaforo.CRITERIOS if c["id"] == "dolar"), resumen="promedio_3")
    datos = [{"date": "2026-01-30", "value": 5.0}, {"date": "2026-02-27", "value": 5.0},
             {"date": "2026-03-02", "value": 15.0}, {"date": "2026-03-03", "value": 15.0},
             {"date": "2026-03-04", "value": 15.0}]
    item = semaforo.evaluar(dolar, {"unidad": "%", "frecuencia": "D", "datos": datos})
    assert (item["color"], item["historia"][-1]["color"]) == ("amarillo", "verde")
    assert item["cambio"] is None


def test_cambio_se_corta_en_un_hueco_sin_datos():
    # Falta marzo: el rojo de abril no se puede unir con el de febrero (la franja también lo corta).
    historia = [{"fecha": "2026-01-01", "color": "verde"}, {"fecha": "2026-02-01", "color": "rojo"},
                {"fecha": "2026-04-01", "color": "rojo"}, {"fecha": "2026-05-01", "color": "rojo"}]
    assert semaforo.cambio(historia, "M") == {"desde": "2026-04-01", "anterior": None}


def test_cambio_anual_cuenta_años_seguidos():
    historia = [{"fecha": "2022-01-01", "color": "verde"}, {"fecha": "2023-01-01", "color": "amarillo"},
                {"fecha": "2024-01-01", "color": "amarillo"}]
    assert semaforo.cambio(historia, "A") == {"desde": "2023-01-01", "anterior": "verde"}
