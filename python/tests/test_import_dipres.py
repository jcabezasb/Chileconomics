"""Pruebas del importador de la DIPRES con un Excel armado en la prueba (mismo formato que el real)."""

import os
import sys
from datetime import date

import pytest
from openpyxl import Workbook

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import import_dipres  # noqa: E402

MONTH_HEADER = ["Enero", "Febrero", "Marzo", "1°Trim.", "Abril", "Mayo", "Junio", "2°Trim.", "1°Sem.",
                "Julio", "Agosto", "Septiembre", "3°Trim.", "Octubre", "Noviembre", "Diciembre",
                "4°Trim.", "2°Sem.", "Total Año"]
MONTH_POSITIONS = [i for i, name in enumerate(MONTH_HEADER) if "Trim" not in name and "Sem" not in name and "Total" not in name]

# Valor mensual de cada partida hoja (millones). Los totales se calculan para que cuadren.
LEAVES = {
    "renta_anual_impuesto": 50, "renta_anual_pagos": -30, "renta_mensual": 40, "ppm": 60,
    "iva_declarado": 200, "iva_constructoras": -5, "iva_devoluciones": -45,
    "tabacos": 10, "combustibles": 20, "pesca": 1, "actos_juridicos": 8, "comercio_exterior": 4,
    "otros_tributarios_fluctuacion": -3, "otros_tributarios_resto": 7,
    "cobre": 30, "imposiciones": 25, "donaciones": 1, "rentas_propiedad": 9, "ingresos_operacion": 6,
    "otros_ingresos": 4, "venta_activos": 1,
    "personal": 100, "bienes_servicios": 40, "intereses": 20, "subsidios": 150, "prestaciones": 90,
    "otros_gastos": 2, "inversion": 30, "transferencias_capital": 35,
}


def node_values():
    values = dict(LEAVES)

    def total(item):
        if item["id"] in values:
            return values[item["id"]]
        values[item["id"]] = sum(total(child) for child in item["children"])
        return values[item["id"]]

    for item in import_dipres.TREE:
        total(item)
    values["balance"] = values["ingresos"] - values["gastos"]
    values["resultado_operativo"] = values["ingresos"] - values["venta_activos"] - values["gasto_corriente"]
    values["mineria_privada"] = 70
    values["resto_contribuyentes"] = values["tributarios"] - 70
    return values


def month_row(label, value, months, offset, rest=None):
    cells = [None] * offset + [label]
    numbers = [None] * len(MONTH_HEADER)
    for position in MONTH_POSITIONS[:months]:
        numbers[position] = value
    for position in MONTH_POSITIONS[months:]:
        numbers[position] = rest
    return cells + numbers


def write_workbook(path, year=2025, months=12, break_sum=False, format_2026=False, rest=None):
    """rest: lo que traen los meses sin publicar.
    format_2026: como el informe 2026 (fila de meses solo hasta el último publicado y marca " */"
    antes de algunas etiquetas)."""
    values = node_values()
    if break_sum:
        values["personal"] += 1000
    workbook = Workbook()
    total = workbook.active
    total.title = "Total"
    total.append([None, f"ESTADO DE OPERACIONES DE GOBIERNO  {year}"])
    header = MONTH_HEADER[:MONTH_POSITIONS[months - 1] + 1] + ["Acumulado"] if format_2026 else MONTH_HEADER
    total.append([None, None] + header)
    tax = workbook.create_sheet("IngTrib")
    tax.append([f"EJECUCION INGRESOS TRIBUTARIOS {year} 1/"])
    tax.append([None, "Ley de Presupuestos Aprobada"] + MONTH_HEADER)

    sources = [item for item in list(import_dipres.walk(import_dipres.TREE)) + import_dipres.EXTRA if item["source"]]
    for item in sources:
        source = item["source"]
        if source["sheet"] == "Total":
            label = source["label"] + (" 1/" if item["id"] == "prestaciones" else "")
            row = month_row(label, values[item["id"]], months, offset=1, rest=rest)
            if format_2026 and item["id"] == "tributarios":
                row[0] = " */"
            total.append(row)
        else:
            # La hoja tributaria tiene una columna extra (ley aprobada) antes de los meses.
            tax.append(["    " + source["label"], 999] + month_row(None, values[item["id"]], months, offset=0, rest=rest)[1:])
    workbook.save(path)


def test_parses_tree_and_published_months(tmp_path):
    path = tmp_path / "informe.xlsx"
    write_workbook(path, year=2026, months=6)
    parsed = import_dipres.parse_workbook(str(path))
    assert parsed["year"] == 2026
    assert parsed["months"] == [1, 2, 3, 4, 5, 6]
    values = node_values()
    assert parsed["series"]["ingresos"][6] == values["ingresos"]
    assert parsed["series"]["gasto_capital"][1] == LEAVES["inversion"] + LEAVES["transferencias_capital"]
    assert parsed["series"]["otros_gastos"][3] == LEAVES["otros_gastos"]  # "Otros" bajo los gastos
    assert parsed["series"]["renta_anual_impuesto"][2] == LEAVES["renta_anual_impuesto"]


def test_rejects_workbook_whose_totals_do_not_add_up(tmp_path):
    path = tmp_path / "informe.xlsx"
    write_workbook(path, break_sum=True)
    with pytest.raises(ValueError, match="no cuadran"):
        import_dipres.parse_workbook(str(path))


def edit_row(path, sheet, label, month, value):
    """Cambia la celda de un mes (1 a 12) en la fila con esa etiqueta."""
    workbook = import_dipres.load_workbook(path)
    for row in workbook[sheet].iter_rows():
        if any(isinstance(c.value, str) and import_dipres.normalize(c.value) == import_dipres.normalize(label) for c in row):
            row[2 + MONTH_POSITIONS[month - 1]].value = value
    workbook.save(path)


@pytest.mark.parametrize("value", ["n.d.", None])
def test_a_missing_amount_in_a_published_month_is_an_error_not_zero(tmp_path, value):
    path = tmp_path / "informe.xlsx"
    write_workbook(path, year=2026, months=6)
    balance = next(item for item in import_dipres.EXTRA if item["id"] == "balance")["source"]["label"]
    edit_row(path, "Total", balance, 4, value)
    with pytest.raises(ValueError, match="no trae un número en abril"):
        import_dipres.parse_workbook(str(path))


@pytest.mark.parametrize("value", [0, "n.d."])
def test_future_months_filled_with_zeros_are_not_published(tmp_path, value):
    path = tmp_path / "informe.xlsx"
    write_workbook(path, year=2027, months=3, rest=value)
    assert import_dipres.parse_workbook(str(path))["months"] == [1, 2, 3]


def test_downloads_the_current_and_the_previous_year(monkeypatch):
    class Respuesta:
        content = b"excel"
        text = "".join(f'<a href="articles-{n}_doc_xls_informes.xlsx?ts=1">x</a>' for n in (3, 2, 1))

        def raise_for_status(self):
            pass
    monkeypatch.setattr(import_dipres.requests, "get", lambda url, **_: Respuesta())
    assert [import_dipres.resource_name(link)[9] for _, link in import_dipres.download()] == ["3", "2"]
    assert len(import_dipres.download(all_years=True)) == 3


def test_merge_replaces_only_the_years_in_the_new_files(tmp_path):
    old_path, new_path = tmp_path / "2025.xlsx", tmp_path / "2026.xlsx"
    write_workbook(old_path, year=2025, months=12)
    write_workbook(new_path, year=2026, months=3)
    first = import_dipres.merge(None, [import_dipres.parse_workbook(str(old_path))])
    assert sorted(first["ingresos"]) == [f"2025-{m:02d}" for m in range(1, 13)]

    first["ingresos"]["2026-01"] = 999  # un dato viejo de 2026: el archivo de 2026 lo reemplaza
    second = import_dipres.merge(first, [import_dipres.parse_workbook(str(new_path))])
    assert len(second["ingresos"]) == 15
    assert second["ingresos"]["2025-01"] == first["ingresos"]["2025-01"]
    assert second["ingresos"]["2026-01"] != 999


def test_silver_has_a_table_of_partidas_and_one_series_each(lago, tmp_path):
    path = tmp_path / "articles-1_doc_xls_informes.xlsx"
    write_workbook(path, year=2026, months=3)
    assert import_dipres.main([str(path)]) == 0
    tabla = import_dipres.silver.leer("dipres", "partidas.json")
    assert tabla["columnas"] == ["id", "nombre", "padre", "grupo"]
    por_id = {fila["id"]: fila for fila in tabla["registros"]}
    assert por_id["ingresos"]["padre"] is None and por_id["tributarios"]["padre"] == "ingresos"
    assert por_id["balance"]["grupo"] == "extra"
    serie = import_dipres.silver.leer("dipres", "dipres_ingresos.json")
    assert [p["date"] for p in serie["datos"]] == ["2026-01-01", "2026-02-01", "2026-03-01"]
    sitio = import_dipres.formato_sitio()
    assert sitio["tree"][0]["id"] == "ingresos" and "source" not in sitio["tree"][0]
    assert len(sitio["series"]["ingresos"]) == 3


def test_find_excels_goes_from_newest_to_oldest():
    html = """
        <a href="articles-410030_doc_pdf_Indice.pdf?ts=1">Indice</a>
        <a href="articles-410030_doc_xls_informes.xlsx?ts=1785510639">Informes de Ejecución Presupuestaria</a>
        <a href="articles-369688_doc_xls_informes.xlsx?ts=1769806589">Informes de Ejecución Presupuestaria</a>
        <a href="articles-99111_doc_xls_iniciativas_inversion_region.xls?ts=1">Iniciativas de inversión</a>
    """
    assert import_dipres.find_excels(html) == [
        "https://www.dipres.gob.cl/598/articles-410030_doc_xls_informes.xlsx?ts=1785510639",
        "https://www.dipres.gob.cl/598/articles-369688_doc_xls_informes.xlsx?ts=1769806589",
    ]
    assert import_dipres.find_excels('<a href="otro.pdf">x</a>') == []


def test_main_saves_bronze_silver_and_check_date(lago, tmp_path):
    path = tmp_path / "articles-1_doc_xls_informes.xlsx"
    write_workbook(path, year=2026, months=3)
    assert import_dipres.main([str(path)]) == 0
    assert import_dipres.formato_sitio()["last_period"] == "2026-03"
    assert import_dipres.silver.estado("dipres")["checked_at"] == date.today().isoformat()
    assert import_dipres.bronze.recursos("dipres", "xlsx", "copias") == ["articles-1_doc_xls_informes"]


def test_silver_joins_every_year_in_bronze(lago, tmp_path):
    for year, number in ((2025, 1), (2026, 2)):
        path = tmp_path / f"articles-{number}_doc_xls_informes.xlsx"
        write_workbook(path, year=year, months=12 if year == 2025 else 2)
        assert import_dipres.main([str(path)]) == 0
    data = import_dipres.formato_sitio()
    assert (data["start"], data["last_period"]) == ("2025-01", "2026-02")


def test_copy_number_does_not_decide_between_two_reports_of_the_same_year(lago, tmp_path):
    # El informe "a" cambia dos veces el mismo día (queda como <fecha>_2.xlsx) y después llega el "b", del mismo
    # año: el número de copia ordena las copias de "a", no decide entre "a" y "b".
    for nombre, meses in (("a", 4), ("a", 3), ("b", 2)):
        path = tmp_path / f"articles-{nombre}_doc_xls_informes.xlsx"
        write_workbook(path, year=2026, months=meses)
        assert import_dipres.main([str(path)]) == 0
    assert import_dipres.bronze.ultima_version("dipres", "articles-a_doc_xls_informes", "xlsx", "copias").stem.endswith("_2")
    assert import_dipres.formato_sitio()["last_period"] == "2026-02"


def test_main_does_not_touch_the_data_if_the_download_is_not_an_excel(lago, monkeypatch):
    import_dipres.silver.escribir("dipres", "partidas.json", {"antes": True})
    monkeypatch.setattr(import_dipres, "download", lambda all_years=False: [(b"<html>bloqueado</html>", "https://x/a.xlsx")])
    assert import_dipres.main([]) == 1
    assert import_dipres.silver.leer("dipres", "partidas.json") == {"antes": True}
    assert import_dipres.bronze.recursos("dipres", "xlsx", "copias") == []


def test_resource_name_drops_query_and_extension():
    assert import_dipres.resource_name("https://www.dipres.gob.cl/598/articles-410030_doc_xls_informes.xlsx?ts=17") == (
        "articles-410030_doc_xls_informes")


def test_parses_the_2026_format(tmp_path):
    path = tmp_path / "informe.xlsx"
    write_workbook(path, year=2026, months=9, format_2026=True)
    parsed = import_dipres.parse_workbook(str(path))
    assert parsed["months"] == list(range(1, 10))
    assert parsed["series"]["tributarios"][9] == node_values()["tributarios"]
