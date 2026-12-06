"""Revisa que cada fuente se haya consultado con éxito hace poco.

Cada importador anota en data/silver/<fuente>/_estado.json el día en que revisó la fuente sin errores
(si falla, la fecha queda como estaba). Si una fuente lleva más de MAXIMO_DIAS días sin revisarse, algo
está roto (la fuente cambió su formato, se cayó su sitio, cambió una dirección) y este script termina
con error. En la sincronización diaria (GitHub Actions) eso deja la corrida en rojo y GitHub manda un
correo: así una falla no pasa semanas sin que nadie la note.

Uso: python python/revisar_fuentes.py
"""

import sys
from datetime import date

from lago import silver

MAXIMO_DIAS = 3  # todas se revisan a diario: tres días seguidos sin éxito ya no es una caída pasajera

NOMBRES = {
    "bcch": "Banco Central: series (API)",
    "ied_paises": "Banco Central: IED por país (Excel)",
    "proyecciones_ipom": "Banco Central: proyecciones del IPoM (Excel)",
    "proyecciones_fmi": "FMI: proyecciones del WEO (API)",
    "dipres": "DIPRES: finanzas públicas (Excel)",
    "mercados_eeuu_treasury": "Tesoro de EE.UU.: bonos",
    "mercados_eeuu_nyfed": "Fed de Nueva York: tasa de fondos federales",
    "mercados_eeuu_fred": "FRED: dólar global y VIX",
}


def fechas_revision():
    """{fuente: 'YYYY-MM-DD' del último día revisado con éxito, o None si nunca se revisó}."""
    proyecciones = silver.estado("proyecciones")
    mercados = silver.estado("mercados_eeuu").get("fuentes", {})
    fechas = {
        "bcch": silver.estado("bcch").get("actualizado"),
        "ied_paises": silver.estado("ied_paises").get("checked_at"),
        "proyecciones_ipom": proyecciones.get("ipom", {}).get("checked_at"),
        "proyecciones_fmi": proyecciones.get("weo", {}).get("checked_at"),
        "dipres": silver.estado("dipres").get("checked_at"),
    }
    for clave in ("treasury", "nyfed", "fred"):
        fechas[f"mercados_eeuu_{clave}"] = mercados.get(clave, {}).get("checked_at")
    return {fuente: (str(fecha)[:10] if fecha else None) for fuente, fecha in fechas.items()}


def atrasadas(fechas, hoy, maximo=MAXIMO_DIAS):
    """[(fuente, fecha, días sin revisar)] de las fuentes con más de `maximo` días (o sin fecha)."""
    out = []
    for fuente, fecha in fechas.items():
        dias = None if fecha is None else (hoy - date.fromisoformat(fecha)).days
        if dias is None or dias > maximo:
            out.append((fuente, fecha, dias))
    return out


def main(hoy=None):
    hoy = hoy or date.today()
    fechas = fechas_revision()
    for fuente, fecha in fechas.items():
        print(f"{NOMBRES.get(fuente, fuente)}: revisada {fecha or 'nunca'}")
    problemas = atrasadas(fechas, hoy)
    if not problemas:
        print(f"\nTodas las fuentes se revisaron en los últimos {MAXIMO_DIAS} días.")
        return 0
    print(f"\nFUENTES ATRASADAS (más de {MAXIMO_DIAS} días sin revisarse con éxito):")
    for fuente, fecha, dias in problemas:
        cuando = "nunca se ha revisado" if fecha is None else f"última revisión {fecha}, hace {dias} días"
        print(f"  - {NOMBRES.get(fuente, fuente)}: {cuando}")
    print("Revisa el paso de esa fuente en esta misma corrida para ver el error.")
    return 1


if __name__ == "__main__":
    sys.exit(main())
