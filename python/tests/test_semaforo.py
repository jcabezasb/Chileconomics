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
    assert item["regla"] == "Verde entre 2% y 4%; amarillo entre 1% y 5%; rojo fuera de esos rangos."
    assert item["fundamento"]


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
