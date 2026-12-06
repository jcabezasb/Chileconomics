# Lago de datos para la IA (bronze, silver y gold)

Fecha: 2026-12-06 · Estado: borrador para aprobación

## Para qué

Chileconomics quiere sumar un chatbot y un semáforo de alertas que expliquen la economía a personas
sin formación económica. Para eso la IA necesita acceso a **todos** los datos del sitio, ordenados y
descritos, y con los cálculos hechos por código según criterios definidos por el dueño (economista),
nunca por el modelo. Este documento cubre solo esa base: el "lago de datos". El chatbot, sus
herramientas y el semáforo vienen después y se diseñan aparte.

Los modelos de lenguaje no leerán archivos directamente: las herramientas del chatbot (código) leerán
el lago y le pasarán al modelo resultados chicos. Por eso el lago se optimiza para que el código lo lea
fácil y para que el dueño lo pueda abrir y revisar.

## Objetivos

- Una carpeta `data/` con tres capas:
  - **bronze**: lo que entrega la fuente, tal cual, para poder reprocesar sin volver a descargar.
  - **silver**: series limpias en un único formato, más un **catálogo** que describe cada serie.
  - **gold**: indicadores calculados con los criterios del sitio (inflación, crecimiento, etc.).
- Que la sincronización diaria existente (`.github/workflows/data-sync.yml`) llene el lago.
- Historial de versiones de los datos vía git (qué decía cada dato en cada fecha), sin que el
  repositorio crezca de forma descontrolada.

## No objetivos (por ahora)

- El chatbot, su menú de herramientas, la función de Vercel y el semáforo.
- Las otras cuatro fuentes (DIPRES, IED por país, proyecciones, mercados de EE.UU.): se suman después,
  una a una, con la misma estructura. La estructura de carpetas debe admitirlas sin rediseño.
- Cambiar el sitio: sigue leyendo `public/data/*.json` exactamente como hoy. `bcch_series.json` debe
  seguir generándose con el mismo contenido.
- Una herramienta para consultar versiones antiguas (vintages): basta con que el historial exista.

## Anti-objetivos (lo que haría fracasar esto aunque funcione)

- Números en gold que no coincidan con los que muestra el sitio para el mismo indicador.
- Datos inventados o de relleno: si falta un dato, falta (regla del proyecto).
- Romper o atrasar la publicación diaria del sitio porque falló algo del lago.
- Infraestructura nueva (bases de datos, servicios externos, cuentas): todo son archivos en el repo.

## Enfoques considerados

| Enfoque | Qué es | Por qué sí / no |
|---|---|---|
| **A. Archivos en el repo (elegido)** | Carpetas `bronze/silver/gold` con JSON, llenadas por los scripts de Python | Sin servicios nuevos, reutiliza scripts y pruebas, historial gratis con git, legible por el dueño |
| B. Un archivo SQLite/DuckDB | Tablas consultables con SQL | Flexible, pero suma tecnología, DuckDB es problemático en funciones de Vercel y git no muestra diferencias en binarios |
| C. Base en la nube (Supabase) | Postgres administrado | Agrega un punto de falla y credenciales para ~10 MB de datos de solo lectura; tendría sentido después para datos operacionales del chatbot (conversaciones, límites de uso), no para esto |

El dueño eligió A. Formato JSON en silver y gold (CSV y Parquet descartados: no aportan con este
volumen y Parquet no es legible a simple vista). Si los datos crecieran mucho, pasar de A a B es directo.

## Diseño

### Estructura

```
data/
  bronze/
    bcch/<clave>.json          respuesta de la API por serie, sin redondear ni recortar
  silver/
    catalogo.json              una entrada por serie (ver abajo)
    series/<clave>.json        {"clave", "datos": [{"date": "YYYY-MM-DD", "value": n|null}]}
  gold/
    <indicador>.json           indicadores calculados (ver abajo)
  manifiesto.json              fecha de la última corrida y, por capa, qué se actualizó
```

- `data/` va en la raíz del repo, fuera de `public/`: Vercel no la publica. La futura función del
  chatbot la incluirá en su paquete.
- Un archivo por serie, sobrescrito en cada corrida. **No** se crean archivos con fecha: git guarda las
  versiones anteriores.
- Ningún archivo de serie lleva la fecha de descarga adentro (si no, cambiaría todos los días aunque el
  dato no cambie). Esa fecha va solo en `manifiesto.json`.
- Un archivo solo se reescribe si su contenido cambió. Así el commit diario contiene solo lo que cambió.

### Bronze (Banco Central)

Lo que `bcchapi` devuelve por serie, convertido a JSON sin transformar: sin redondear, con los valores
nulos y sin recortar los nulos iniciales. Para el Banco Central la diferencia con silver es chica, pero
la capa existe para que las fuentes en Excel (que vienen después) tengan el mismo esquema, y para poder
rehacer silver si se corrige la limpieza.

### Silver

- `series/<clave>.json`: la misma limpieza que hoy hace `sync_bcch_data.py` (fecha `YYYY-MM-DD`,
  6 decimales, desde el primer valor no nulo). El contenido de `datos` debe ser idéntico a
  `bcch_series.json → series[clave].data`.
- `catalogo.json`: lista de entradas, una por clave de `SERIES_CONFIG`:

| Campo | Ejemplo | Origen |
|---|---|---|
| `clave` | `"desempleo"` | `SERIES_CONFIG` |
| `nombre` | `"Tasa de desempleo"` | escrito a mano (nacionales) o por plantilla (regionales) |
| `descripcion` | `"Porcentaje de la fuerza de trabajo que busca empleo y no lo encuentra."` | ídem; español simple, 1 o 2 frases, pensado para una persona sin formación económica |
| `categoria` | `"mercado_laboral"` | escrito a mano por grupo |
| `unidad` | `"% de la fuerza de trabajo"` | escrito a mano por grupo |
| `frecuencia` | `"M"` | `SERIES_CONFIG` (D, M, T, A) |
| `tipo_variacion` | `"puntos"` | `"porcentual"` para niveles e índices, `"puntos"` para tasas y porcentajes |
| `sinonimos` | `["cesantía", "paro", "desocupación"]` | escrito a mano; sirve para que la IA encuentre la serie |
| `region` | `null` o `"RM"` | plantilla regional |
| `fuente` | `"Banco Central de Chile (BDE), con datos del INE"` | por grupo |
| `codigo_fuente` | `"F049.DES.TAS.INE9.10.M"` | `SERIES_CONFIG` (solo trazabilidad; el sitio sigue sin usarlo) |
| `desde`, `hasta` | `"1986-03-01"`, `"2026-10-01"` | calculado desde silver |

Los metadatos escritos a mano viven en un módulo de Python nuevo (`python/catalogo.py`), junto al
registro de series. Las series regionales (unas 200), las de IED regional y las de expectativas (EEE)
se describen con plantillas, no una por una. Una prueba exige que toda clave de `SERIES_CONFIG` tenga
entrada completa en el catálogo: agregar una serie sin describirla hace fallar el CI.

### Gold

Cada archivo:

```json
{
  "id": "inflacion",
  "nombre": "Inflación anual (IPC)",
  "descripcion": "Cuánto subieron los precios respecto del mismo mes del año anterior.",
  "formula": "Variación % del IPC general respecto del mismo mes del año anterior",
  "unidad": "%",
  "frecuencia": "M",
  "series_origen": ["ipc_general"],
  "datos": [{"date": "2026-10-01", "value": 3.9}]
}
```

Primera tanda: **los indicadores que el sitio ya calcula**, con su misma fórmula, para que sitio e IA
digan lo mismo:

- `inflacion`, `inflacion_subyacente`, `inflacion_volatil`: variación en 12 meses de `ipc_general`,
  `ipc_core`, `ipc_volatile` (hoy `yoyByLag(serie, 12)` en `src/shared/utils/series.js`).
- `imacec_var12m` y sus sectores (`imacec_*`): variación en 12 meses.
- `pib_crecimiento`: variación del `pib_real` respecto del mismo trimestre del año anterior.
- `pib_per_capita` nacional y regional: suma de 4 trimestres sobre la población del año
  (hoy `buildAnnualPerCapita` en `src/shared/utils/perCapita.js`).

Los indicadores nuevos (tasas reales, ratios, umbrales del semáforo) los define el dueño más adelante,
con el mismo formato.

### Flujo diario

1. `sync_bcch_data.py` descarga como hoy y, además, escribe bronze.
2. Un paso nuevo (`python/construir_lago.py`, que también se puede correr a mano con `npm run construir-lago`) lee bronze,
   escribe silver (series y catálogo) y gold, y actualiza el manifiesto.
3. `bcch_series.json` se sigue escribiendo igual que hoy.
4. `data-sync.yml` agrega `data/` al `git add` y corre el paso 2 con `continue-on-error`, igual que las
   otras fuentes: si el lago falla, el sitio se publica igual.

Las protecciones actuales se mantienen: si una serie falla se conserva su versión anterior en todas las
capas (bronze no se toca), y si falla más del 20% no se escribe nada. Gold guarda los valores con
6 decimales, como silver; el redondeo para mostrar lo hace quien los use.

### Tamaño esperado

Hoy el repo pesa 13 MB tras ~10 meses de commits diarios de un JSON de 6 MB. Con un archivo por serie,
cada día cambian solo las ~15 series diarias, y git guarda diferencias comprimidas. Se espera un
crecimiento de pocos MB por año (decenas como máximo cuando entren los Excel de otras fuentes).
GitHub empieza a advertir cerca de 1 GB.

### Pruebas

- Catálogo completo y válido para cada clave de `SERIES_CONFIG` (campos obligatorios, `tipo_variacion`
  y `frecuencia` con valores permitidos).
- Silver idéntico a `bcch_series.json` para las mismas series.
- Gold: cada fórmula con datos de ejemplo y resultados conocidos. Los resultados esperados se obtienen
  una vez con las funciones de JavaScript del sitio (`yoyByLag`, `buildAnnualPerCapita`) y quedan
  fijos en la prueba de Python, para asegurar que ambos calculan lo mismo.
- Un archivo sin cambios no se reescribe.

## Lo que queda a criterio de quien construye

- Nombres exactos de funciones y la organización interna de los módulos de Python.
- Si bronze se guarda desde el DataFrame de `bcchapi` o desde los registros previos a la limpieza.
- Cómo se manejan los huecos al calcular variaciones en 12 meses, siempre que el resultado coincida
  con el sitio en las series actuales.
- Redacción de las descripciones del catálogo: un primer borrador lo escribe quien construye y lo
  revisa el dueño antes del merge.
