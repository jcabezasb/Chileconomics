"""Pruebas de las versiones de bronze: guardar solo si el contenido cambió y anotar qué cambió."""

import io
import json
from datetime import date, datetime

from openpyxl import Workbook

from lago import bronze


def excel(valores, creado=datetime(2026, 1, 1)):
    libro = Workbook()
    hoja = libro.active
    hoja.title = "Total"
    for fila in valores:
        hoja.append(fila)
    libro.properties.created = creado
    libro.properties.modified = creado
    salida = io.BytesIO()
    libro.save(salida)
    return salida.getvalue()


def respuesta_bcch(observaciones):
    # Como la API real: en Latin-1 y con tildes en el nombre de la serie.
    return json.dumps({"Codigo": 0, "Descripcion": "Success", "Series": {
        "descripEsp": "Tipo de cambio nominal (dólar observado $CLP/USD)", "seriesId": "F073.TCO.PRE.Z.D",
        "Obs": [{"indexDateString": d, "value": v, "statusCode": "OK"} for d, v in observaciones],
    }, "SeriesInfos": []}, ensure_ascii=False).encode("latin-1")


def test_excel_with_same_cells_has_same_fingerprint():
    a = excel([["año", 2025], ["ingresos", 100]], creado=datetime(2026, 1, 1))
    b = excel([["año", 2025], ["ingresos", 100]], creado=datetime(2026, 6, 1))
    assert a != b
    assert bronze.huella(a, "xlsx") == bronze.huella(b, "xlsx")


def test_excel_with_one_changed_cell_has_different_fingerprint():
    a = excel([["ingresos", 100]])
    b = excel([["ingresos", 101]])
    assert bronze.huella(a, "xlsx") != bronze.huella(b, "xlsx")


def test_xml_header_is_ignored():
    a = b"<m><message:Header><message:Prepared>2026-12-06T10:00</message:Prepared></message:Header><Obs v='1'/></m>"
    b = b"<m><message:Header><message:Prepared>2026-12-07T11:00</message:Prepared></message:Header><Obs v='1'/></m>"
    c = b"<m><message:Header><message:Prepared>2026-12-07T11:00</message:Prepared></message:Header><Obs v='2'/></m>"
    assert bronze.huella(a, "xml") == bronze.huella(b, "xml")
    assert bronze.huella(a, "xml") != bronze.huella(c, "xml")


def test_same_content_is_saved_once(lago):
    contenido = respuesta_bcch([("02-01-2026", "900.1")])
    primera = bronze.guardar_version("bcch", "dolar", contenido, "json", "git", hoy=date(2026, 12, 6))
    assert primera["cambios"] == {"primera_version": True}
    assert primera["archivo"] == "bcch/dolar.json"
    assert bronze.guardar_version("bcch", "dolar", contenido, "json", "git", hoy=date(2026, 12, 7)) is None
    assert len(bronze.leer_registro("bcch")) == 1


def test_git_mode_overwrites_and_logs_new_and_revised_dates(lago):
    bronze.guardar_version("bcch", "dolar", respuesta_bcch([("02-01-2026", "900.1"), ("03-01-2026", "901")]),
                           "json", "git", hoy=date(2026, 12, 6))
    entrada = bronze.guardar_version(
        "bcch", "dolar", respuesta_bcch([("02-01-2026", "900.1"), ("03-01-2026", "905"), ("04-01-2026", "910")]),
        "json", "git", hoy=date(2026, 12, 7))
    assert entrada["cambios"] == {
        "fechas_nuevas": ["2026-01-04"],
        "valores_revisados": [{"fecha": "2026-01-03", "antes": "901", "despues": "905"}],
    }
    assert sorted(p.name for p in (lago / "bronze" / "bcch").iterdir()) == ["dolar.json", "registro.jsonl"]
    assert bronze.recursos("bcch", "json", "git") == ["dolar"]


def test_copies_mode_keeps_both_excel_files_and_lists_changed_cells(lago):
    bronze.guardar_version("dipres", "informe_2026", excel([["ingresos", 100]]), "xlsx", "copias",
                           hoy=date(2026, 12, 6))
    assert bronze.guardar_version("dipres", "informe_2026", excel([["ingresos", 100]], creado=datetime(2026, 5, 5)),
                                  "xlsx", "copias", hoy=date(2026, 12, 7)) is None
    entrada = bronze.guardar_version("dipres", "informe_2026", excel([["ingresos", 120]]), "xlsx", "copias",
                                     hoy=date(2026, 12, 8))
    assert entrada["archivo"] == "dipres/informe_2026/2026-12-08.xlsx"
    assert entrada["cambios"] == {"celdas": [{"hoja": "Total", "celda": "B1", "antes": 100, "despues": 120}]}
    assert [p.name for p in bronze.versiones("dipres", "informe_2026", "xlsx")] == ["2026-12-06.xlsx", "2026-12-08.xlsx"]
    assert bronze.ultima_version("dipres", "informe_2026", "xlsx", "copias").name == "2026-12-08.xlsx"
    assert bronze.recursos("dipres", "xlsx", "copias") == ["informe_2026"]


def test_same_day_changes_keep_every_copy_in_order(lago):
    # La sincronización corre varias veces al día: un segundo cambio el mismo día no pisa el primero.
    for valor in range(1, 12):
        bronze.guardar_version("ied", "ied", excel([["x", valor]]), "xlsx", "copias", hoy=date(2026, 12, 6))
    bronze.guardar_version("ied", "ied", excel([["x", 99]]), "xlsx", "copias", hoy=date(2026, 12, 7))
    nombres = [p.name for p in bronze.versiones("ied", "ied", "xlsx")]
    assert nombres[:3] == ["2026-12-06.xlsx", "2026-12-06_2.xlsx", "2026-12-06_3.xlsx"]
    assert nombres[-2:] == ["2026-12-06_11.xlsx", "2026-12-07.xlsx"]
    registro = bronze.leer_registro("ied")
    assert [e["archivo"].split("/")[-1] for e in registro] == nombres  # cada entrada apunta a su propia copia
    assert bronze.ultima_version("ied", "ied", "xlsx", "copias").name == "2026-12-07.xlsx"


def test_csv_changes_are_keyed_by_first_column(lago):
    bronze.guardar_version("tesoro", "nominal_2026", b"Date,1 Yr\n01/02/2026,4.1\n", "csv", "git")
    entrada = bronze.guardar_version("tesoro", "nominal_2026", b"Date,1 Yr\n01/03/2026,4.2\n01/02/2026,4.0\n",
                                     "csv", "git")
    assert entrada["cambios"] == {
        "filas_nuevas": ["01/03/2026"],
        "filas_modificadas": [{"clave": "01/02/2026", "antes": "01/02/2026,4.1", "despues": "01/02/2026,4.0"}],
    }


def test_long_change_lists_are_truncated(lago):
    bronze.guardar_version("bcch", "x", respuesta_bcch([]), "json", "git")
    obs = [(f"{d:02d}-01-2000", "1") for d in range(1, 29)] + [(f"{d:02d}-02-2000", "1") for d in range(1, 29)]
    entrada = bronze.guardar_version("bcch", "x", respuesta_bcch(obs), "json", "git")
    assert len(entrada["cambios"]["fechas_nuevas"]) == bronze.MAXIMO_DETALLE
    assert entrada["cambios"]["total_fechas_nuevas"] == 56


def test_resource_names_are_sanitized(lago):
    entrada = bronze.guardar_version("proyecciones", "fmi_WEO_2025_OCT_VINTAGE_1.0.0", b"<a/>", "xml", "git")
    assert entrada["archivo"] == "proyecciones/fmi_WEO_2025_OCT_VINTAGE_1-0-0.xml"


def test_change_log_tool_lists_versions(lago, capsys):
    import lago_cambios

    bronze.guardar_version("bcch", "dolar", respuesta_bcch([("02-01-2026", "900")]), "json", "git", hoy=date(2026, 12, 6))
    bronze.guardar_version("bcch", "dolar", respuesta_bcch([("02-01-2026", "901")]), "json", "git", hoy=date(2026, 12, 7))
    assert lago_cambios.main(["bcch", "dolar"]) == 0
    salida = capsys.readouterr().out
    assert "2026-12-06  bcch/dolar.json" in salida and "primera versión" in salida
    assert 'valores revisados (1): {"fecha": "2026-01-02", "antes": "900", "despues": "901"}' in salida
    assert lago_cambios.main([]) == 0
    assert "bcch: 2 versiones, 1 recursos, última 2026-12-07" in capsys.readouterr().out


def test_una_linea_cortada_del_registro_no_impide_leer_ni_agregar(lago, capsys):
    bronze.registrar("x", {"recurso": "a"})
    with open(lago / "bronze/x/registro.jsonl", "a", encoding="utf-8") as archivo:
        archivo.write('{"recurso": "b", "camb')
    bronze.registrar("x", {"recurso": "c"})
    assert [entrada["recurso"] for entrada in bronze.leer_registro("x")] == ["a", "c"]
    assert "línea 2" in capsys.readouterr().out
