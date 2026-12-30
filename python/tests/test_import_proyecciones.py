"""Pruebas del importador de proyecciones (IPoM y FMI) con datos armados en la prueba."""

import os
import sys
from datetime import datetime

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import import_proyecciones as ip  # noqa: E402


@pytest.mark.parametrize("value, expected", [
    ("4,5 - 5,5", [4.5, 5.5]),
    ("4,25-5,25", [4.25, 5.25]),
    ("3,0- 4,0", [3.0, 4.0]),
    ("-2,5 / -1,5", [-2.5, -1.5]),
    ("-7,5/-5,5", [-7.5, -5.5]),
    ("-0,5 /0", [-0.5, 0.0]),
    ("2 / 2,75", [2.0, 2.75]),
    ("5,2", [5.2, 5.2]),
    (2.2829615, [2.28, 2.28]),
    (-0.0478, [-0.05, -0.05]),
    (None, None),
    ("s/i", None),
    ("4,5 – 5,5", [4.5, 5.5]),  # guion largo
    ("−2,5—−1,5", [-2.5, -1.5]),
])
def test_parse_range(value, expected):
    assert ip.parse_range(value) == expected


def test_find_ipom_link():
    html = (
        '<a href="/documents/1/2/IPoM Septiembre 2026.pdf/x">pdf</a>'
        '<a href="/documents/33528/8620949/Proyecciones IPoM 2010-2028 Septiembre 2026.xlsx/aac0">xlsx</a>'
    )
    assert ip.find_ipom_link(html) == (
        "https://www.bcentral.cl/documents/33528/8620949/Proyecciones%20IPoM%202010-2028%20Septiembre%202026.xlsx/aac0"
    )
    assert ip.find_ipom_link('<a href="/otro.xlsx">x</a>') is None


def ipom_rows():
    """Hoja como la del Banco Central: bloques por año proyectado, una columna por IPoM."""
    return [
        ["IPOM", None, "Año de proyección", None, None, None, "Año de proyección", None, None],
        [None, None, 2025, None, None, None, 2026, None, None],
        [None, None, datetime(2024, 9, 1), datetime(2025, 3, 1), datetime(2025, 12, 1), None,
         datetime(2025, 3, 1), datetime(2026, 9, 26), None],
        ["Variables (*)", None, None, None, None, None, None, None, None],
        ["PIB", None, "1,5 / 2,5", "1,75 /2,75", 2.4, None, None, "0,25 / 0,75", None],
        ["Ingreso nacional", None, 3, 3, 3, None, 3, 3, None],
    ]


def test_parse_ipom_groups_by_report():
    vintages = ip.parse_ipom(ipom_rows())
    assert [v["date"] for v in vintages] == ["2024-09-01", "2025-03-01", "2025-12-01", "2026-09-01"]
    assert vintages[0] == {"date": "2024-09-01", "label": "IPoM septiembre 2024", "values": {"2025": [1.5, 2.5]}}
    # El IPoM de marzo 2025 proyecta 2025; para 2026 la celda está vacía y no se inventa nada.
    assert vintages[1]["values"] == {"2025": [1.75, 2.75]}
    assert vintages[2]["values"] == {"2025": [2.4, 2.4]}
    assert vintages[3] == {"date": "2026-09-01", "label": "IPoM septiembre 2026", "values": {"2026": [0.25, 0.75]}}


def test_an_unreadable_projection_is_an_error_not_a_silent_gap():
    rows = ipom_rows()
    rows[4][7] = "0,25 / 0,75 (1)"
    with pytest.raises(ValueError, match="2026 del IPoM 2026-09"):
        ip.parse_ipom(rows)
    rows[4][7] = " "  # una celda en blanco sí es normal
    assert len(ip.parse_ipom(rows)) == 3


class Respuesta:
    def __init__(self, text="", ok=True):
        self.text, self.content, self.ok, self.status_code = text, text.encode(), ok, 200 if ok else 500

    def raise_for_status(self):
        pass


def test_ipom_that_loses_editions_is_rejected(lago, monkeypatch):
    def edicion(anio):
        return {"date": f"{anio}-09-01", "label": f"IPoM septiembre {anio}", "values": {str(anio): [1.0, 2.0]}}
    ip.escribir_tabla("ipom.json", "proyecciones_ipom", [edicion(2025), edicion(2026)], "BC")
    monkeypatch.setattr(ip.requests, "get", lambda url, **_: Respuesta('<a href="/a/Proyecciones IPoM 2010-2028.xlsx/x">'))
    monkeypatch.setattr(ip, "read_ipom_excel", lambda content: [edicion(2025)])
    with pytest.raises(ValueError, match="ya no trae ediciones que antes traía: IPoM septiembre 2026"):
        ip.download_ipom(datetime(2026, 12, 6).date())
    assert ip.bronze.recursos("proyecciones", "xlsx", "copias") == []


def test_parse_ipom_requires_rows():
    with pytest.raises(ValueError):
        ip.parse_ipom([["Otra cosa", 1, 2]])


WEO_XML = """<?xml version='1.0' encoding='UTF-8'?>
<message:StructureSpecificData xmlns:message="http://www.sdmx.org/resources/sdmxml/schemas/v2_1/message">
<message:DataSet PUBLICATION_DATE="2026-10-13T02:00:00Z" action="Replace">
<Series COUNTRY="CHL" INDICATOR="NGDP_RPCH" FREQUENCY="A">
<Obs TIME_PERIOD="2025" OBS_VALUE="2.459255"/>
<Obs TIME_PERIOD="2026" OBS_VALUE="0.605295"/>
<Obs TIME_PERIOD="2027" OBS_VALUE="2.610688"/>
<Obs TIME_PERIOD="2028" OBS_VALUE="NaN"/>
</Series></message:DataSet></message:StructureSpecificData>"""


def test_parse_weo():
    values, published = ip.parse_weo(WEO_XML)
    assert values == {"2025": 2.46, "2026": 0.61, "2027": 2.61}
    assert published == "2026-10-13"


def test_weo_vintage_from_name_and_publication():
    values = {"2025": 2.5, "2026": 2.0}
    assert ip.weo_vintage("WEO_2025_OCT_VINTAGE", values, None) == {
        "date": "2025-10-01", "label": "WEO octubre 2025", "values": {"2025": 2.5, "2026": 2.0},
    }
    # La edición vigente se identifica por su fecha de publicación; los años ya cerrados no se guardan.
    assert ip.weo_vintage("WEO", values, "2026-10-13") == {
        "date": "2026-10-01", "label": "WEO octubre 2026", "values": {"2026": 2.0},
    }
    # Una corrección posterior de la misma edición no crea otra ("WEO noviembre 2026").
    assert ip.weo_vintage("WEO", values, "2026-11-20")["label"] == "WEO octubre 2026"
    assert ip.weo_vintage("WEO", {"2026": 2.0, "2027": 2.5}, "2027-01-15")["label"] == "WEO octubre 2026"
    assert ip.weo_vintage("WEO", values, None) is None
    assert ip.weo_vintage("WEO_RARO", values, None) is None


def test_weo_flows():
    xml = ('<str:Dataflow id="WEO" version="9.0.0"/><str:Dataflow id="WEO" version="6.0.0"/>'
           '<str:Dataflow id="WEO_2026_APR_VINTAGE" version="1.0.0"/><str:Dataflow id="PCPS" version="9.0.0"/>')
    assert ip.weo_flows(xml) == [("WEO", "6.0.0"), ("WEO", "9.0.0"), ("WEO_2026_APR_VINTAGE", "1.0.0")]


@pytest.mark.parametrize("vigente", [Respuesta(ok=False), Respuesta(WEO_XML.split("<Series")[0] + "</message:DataSet>"
                                                                    "</message:StructureSpecificData>")])
def test_weo_without_the_current_edition_is_a_failure(lago, monkeypatch, vigente):
    catalogo = Respuesta('<x id="WEO" version="9.0.0"/><x id="WEO_2026_APR_VINTAGE" version="1.0.0"/>')

    def get(url, **_):
        return catalogo if "/dataflow/" in url else vigente if "IMF.RES,WEO," in url else Respuesta(WEO_XML)
    monkeypatch.setattr(ip.requests, "get", get)
    with pytest.raises(ValueError, match="edición vigente"):
        ip.download_weo(datetime(2026, 12, 6).date())
    assert ip.bronze.recursos("proyecciones", "xml", "git") == ["fmi_WEO_2026_APR_VINTAGE_1-0-0"]  # la otra se guarda


def test_flow_of_resource_reverses_the_bronze_name():
    resource = ip.bronze.nombre_recurso(ip.weo_resource("WEO_2025_OCT_VINTAGE", "1.0.0"))
    assert resource == "fmi_WEO_2025_OCT_VINTAGE_1-0-0"
    assert ip.flow_of_resource(resource) == "WEO_2025_OCT_VINTAGE"
    assert ip.flow_of_resource("fmi_WEO_9-0-0") == "WEO"


def test_silver_keeps_old_editions_and_adds_bronze(lago):
    old = {"date": "2024-04-01", "label": "WEO abril 2024", "values": {"2024": 2.0}}
    ip.escribir_tabla("fmi.json", "proyecciones_fmi", [old], "FMI")
    ip.bronze.guardar_version("proyecciones", "fmi_WEO_9-0-0", WEO_XML.encode(), "xml", "git")
    ip.construir_silver()
    registros = ip.silver.leer_registros("proyecciones", "fmi.json")
    assert registros[0] == {"edicion": "WEO abril 2024", "fecha_edicion": "2024-04-01", "anio": 2024, "valor": 2.0}
    vintages = ip.a_vintages(registros)
    assert [v["date"] for v in vintages] == ["2024-04-01", "2026-10-01"]
    assert vintages[1]["values"] == {"2026": 0.61, "2027": 2.61}


def test_main_keeps_check_dates_of_failing_sources(lago, monkeypatch):
    ip.silver.guardar_estado("proyecciones", {"ipom": {"source": "x", "checked_at": "2026-01-01"}})

    def fail(today):
        raise ValueError("bloqueado")

    monkeypatch.setattr(ip, "download_ipom", fail)
    monkeypatch.setattr(ip, "download_weo", lambda today: None)
    assert ip.main(datetime(2026, 12, 6).date()) == 1
    estado = ip.silver.estado("proyecciones")
    assert estado["ipom"]["checked_at"] == "2026-01-01"
    assert estado["weo"]["checked_at"] == "2026-12-06"
    assert estado["nota"] == ip.NOTE


def test_ipom_table_keeps_the_range():
    vintages = [{"date": "2026-09-01", "label": "IPoM septiembre 2026", "values": {"2026": [0.25, 0.75]}}]
    registros = ip.a_registros(vintages, rango=True)
    assert registros == [{"edicion": "IPoM septiembre 2026", "fecha_edicion": "2026-09-01", "anio": 2026,
                          "minimo": 0.25, "maximo": 0.75}]
    assert ip.a_vintages(registros) == vintages
