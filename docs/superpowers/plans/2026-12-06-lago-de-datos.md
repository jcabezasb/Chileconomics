# Lago de datos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Las cinco fuentes de datos pasan por bronze (copia exacta versionada), silver (limpieza +
catálogo) y gold (lo que leen el sitio y la futura IA).

**Architecture:** Un paquete `python/lago/` con lo común (rutas, versiones de bronze, registro,
escritura). Cada importador existente descarga → `guardar_version` → `construir_silver`. Un script
`construir_gold.py` arma gold desde silver. El frontend carga `/data/gold/`.

**Tech Stack:** Python 3.12 (requests, openpyxl, pytest), React + Vite + Vitest.

**Spec:** `docs/superpowers/specs/2026-12-06-lago-de-datos-design.md`

## Global Constraints

- Fechas `YYYY-MM-DD`; comentarios y textos en español.
- Nada de datos inventados: si falta un dato, falta.
- Gold reproduce exactamente los JSON actuales del sitio (salvo fechas de revisión).
- Si una fuente falla, se conserva su silver anterior; el sitio sigue publicando.
- Escrituras atómicas (archivo temporal + `os.replace`) y solo si el contenido cambió.
- `npm run lint`, `npm test`, `npm run build`, `python -m pytest python/tests` en verde al terminar.

## Review Focus

- Una descarga idéntica (Excel con otra fecha interna, XML con otra hora en el encabezado) no crea versión nueva.
- Dos corridas el mismo día con contenido distinto en modo copias: la segunda reemplaza el archivo del día y el registro anota ambas.
- Una serie del Banco Central que la API devuelve con error (Codigo ≠ 0) no borra su silver.
- Una fuente sin bronze ni silver previo (primer arranque) no rompe gold: la fuente falta y el resto se arma.
- Valores `NaN` en la API del Banco Central quedan como `null`, nunca como `NaN` en JSON.

---

### Task 1: Núcleo del lago (`python/lago/`)

**Files:** Create `python/lago/__init__.py`, `python/lago/rutas.py`, `python/lago/bronze.py`,
`python/lago/archivos.py`; Test `python/tests/test_lago_bronze.py`.

**Interfaces (Produces):**
- `rutas.RAIZ` (raíz del repo), `rutas.BRONZE`, `rutas.SILVER`, `rutas.GOLD` (`public/data/gold`); todas
  sobrescribibles en pruebas con `monkeypatch`.
- `archivos.escribir_json(ruta, datos, compacto=True) -> bool` (atómico; `False` si el contenido era igual).
- `archivos.leer_json(ruta, defecto=None)`.
- `bronze.huella(contenido: bytes, extension: str) -> str` (`"sha256:<hex>"`; xlsx → valores de celdas;
  xml → sin `<message:Header>…</message:Header>`; resto → bytes).
- `bronze.guardar_version(fuente, recurso, contenido, extension, modo, hoy=None) -> dict | None`:
  compara con la última versión; `None` si es igual; si no, escribe y agrega al registro la entrada
  `{"fecha", "recurso", "archivo", "huella", "bytes", "cambios"}` y la devuelve.
  Modo `"git"` → `bronze/<fuente>/<recurso>.<ext>`; modo `"copias"` → `bronze/<fuente>/<recurso>/<fecha>.<ext>`.
- `bronze.ultima_version(fuente, recurso, modo) -> Path | None`; `bronze.recursos(fuente, modo) -> list[str]`.
- `bronze.describir_cambios(anterior, nuevo, extension) -> dict` (`{"primera_version": True}` si no hay anterior;
  JSON del BCCh: `nuevas`, `revisadas` [{fecha, antes, despues}], `eliminadas`; CSV: `filas_nuevas`,
  `filas_eliminadas`; xlsx: `celdas` [{hoja, celda, antes, despues}]; xml: `{"distinto": True}`; listas
  truncadas a 50 con `total_*`).

- [ ] Pruebas: misma huella para dos xlsx con distinta fecha interna y mismas celdas; distinta si cambia una celda; XML con distinto encabezado = misma huella; `guardar_version` devuelve `None` la segunda vez; modo copias deja dos archivos cuando cambia el contenido; registro con una línea por versión; cambios de JSON BCCh detectan fecha nueva y valor revisado.
- [ ] Implementar y pasar pruebas. Commit.

### Task 2: Banco Central (`python/sync_bcch_data.py`)

**Interfaces:** Produces `sync_bcch_data.descargar_serie(sesion, codigo) -> bytes`,
`sync_bcch_data.leer_respuesta(contenido: bytes) -> list[{"date","value"}]` (misma limpieza que hoy:
fecha `DD-MM-YYYY` → ISO, `NaN` → `None`, 6 decimales, desde el primer no nulo),
`sync_bcch_data.construir_silver(claves) -> dict[clave, datos]` (lee la última versión de bronze;
sin bronze conserva silver anterior). Silver: `silver/bcch/<clave>.json` y `_estado.json` con `actualizado`
(`YYYY-MM-DD HH:MM:SS`).

- [ ] Pruebas reescritas con respuestas JSON falsas: escribe bronze y silver; falla > 20% → no escribe nada y sale 1; Codigo −50 cuenta como falla; `NaN` → null.
- [ ] Implementar (requests directo a `https://si3.bcentral.cl/SieteRestWS/SieteRestWS.ashx`, parámetros `user`, `pass`, `firstdate=""`, `lastdate=""`, `timeseries`, `function=GetSeries`). Commit.

### Task 3: Mercados de EE.UU.

Bronze git: `tesoro/<tipo>_<año>.csv`, `nyfed/effr_<año>.json` (startDate/endDate del año), `fred/<código>.csv`.
Sin bronze previo se bajan todos los años desde 2015 (NY Fed desde 2016); si no, los dos últimos.
`construir_silver()` parsea todos los recursos de bronze con los parsers actuales → `silver/mercados_eeuu/<clave>.json`
(desde 2015, 4 decimales) + `_estado.json` `{"fuentes": {treasury|nyfed|fred: {name,url,checked_at,series}}}`.

- [ ] Pruebas: silver desde CSV/JSON de ejemplo; una fuente que falla conserva su estado anterior. Commit.

### Task 4: DIPRES

Bronze copias: recurso = nombre del Excel sin extensión (`articles-410030_doc_xls_informes`).
`construir_silver()` parsea la última versión de cada recurso, los ordena por año y aplica `merge` actual
→ `silver/dipres/partidas.json` (salida de `merge`) + `_estado.json`. Opción `--todos` descarga todos los
Excel de la página (arranque).

- [ ] Pruebas: silver desde dos Excel de ejemplo (fixtures existentes); un Excel inválido no toca silver. Commit.

### Task 5: IED por país

Bronze copias, recurso `ied_pais_sector_region`. Silver `silver/ied_paises/ied.json` = `{"years", "inward", "outward"}`
+ `_estado.json` (`checked_at`, `source`). Pruebas con el fixture existente. Commit.

### Task 6: Proyecciones

IPoM: bronze copias `proyecciones/ipom/<fecha>.xlsx` (recurso `ipom`); FMI: bronze git
`proyecciones/fmi_<flujo>_<versión>.xml`. Silver `ipom.json` `{"source","vintages"}` desde la última versión;
`fmi.json` = ediciones de silver anterior ∪ ediciones de todos los XML de bronze (bronze manda).
`_estado.json` `{"ipom": {"checked_at"}, "weo": {"checked_at"}}`. Pruebas con fixtures existentes. Commit.

### Task 7: Catálogo (`python/catalogo.py`)

`construir_catalogo() -> list[dict]` con los campos del spec para: series BCCh (metadatos a mano para las
nacionales, plantillas para regionales/IED/EEE), series de EE.UU., partidas de la DIPRES y dos entradas de
tipo tabla (IED por país, proyecciones). `desde`/`hasta` desde silver. Escribe `silver/catalogo.json`.

- [ ] Prueba: toda clave de `SERIES_CONFIG` y de EE.UU. tiene entrada con campos obligatorios no vacíos y valores permitidos. Commit.

### Task 8: Gold (`python/construir_gold.py`)

`construir_gold() -> int` escribe en `public/data/gold/`: los cinco JSON del sitio (mismo formato que hoy),
`indicadores/<id>.json` (fórmulas del spec), `catalogo.json` (`{"series": [...], "indicadores": [...]}`).
Funciones puras: `var_por_rezago(datos, rezago)`, `per_capita_anual(pib, poblacion)`.

- [ ] Pruebas: `var_por_rezago` y `per_capita_anual` con valores calculados con `yoyByLag` y `buildAnnualPerCapita` de JS; los cinco JSON se arman con el formato esperado desde silver de ejemplo; una fuente sin silver se omite sin error. Commit.

### Task 9: Arranque del lago y migración

Correr las descargas posibles (`--todos` en DIPRES), sembrar silver de BCCh e IPoM desde los JSON actuales
(script de una vez en el scratchpad, no se versiona), construir catálogo y gold, comparar gold con
`public/data/*.json` (igual salvo fechas de revisión) y borrar los JSON viejos. Commit.

### Task 10: Frontend lee gold

Clientes (`src/data/bcch/client.js`, `src/data/dipres/client.js`, `src/data/mercados/client.js`, `useIedView`,
`useProjectionsView`, `useSourcesView`) → `/data/gold/...`. Nuevo `src/data/gold/indicators.js`
(`getIndicator(id) -> Promise<[{date,value}]>`); `indicators.js` usa gold para inflación e IMACEC 12m.
- [ ] `npm run lint`, `npm test`, `npm run build` en verde; revisar el sitio en el navegador. Commit.

### Task 11: Sincronización diaria, herramienta de cambios y documentación

`data-sync.yml`: paso de gold, `git add data public/data/gold`, `paths-ignore` con `data/**`.
`python/lago_cambios.py` + `npm run lago:cambios`, `npm run construir-gold`. Actualizar `CLAUDE.md`,
`docs/arquitectura.md`. Commit y push.
