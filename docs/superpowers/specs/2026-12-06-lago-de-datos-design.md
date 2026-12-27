# Lago de datos (bronze, silver y gold)

Fecha: 2026-12-06 · Estado: aprobado por el dueño con cambios (todas las fuentes, bronze versionado,
el sitio lee gold).

## Para qué

Chileconomics quiere sumar un chatbot y un semáforo de alertas que expliquen la economía a personas
sin formación económica. Para eso la IA necesita acceso a **todos** los datos del sitio, ordenados y
descritos, con los cálculos hechos por código según criterios definidos por el dueño (economista),
nunca por el modelo. El chatbot, sus herramientas y el semáforo se diseñan después, sobre este lago.

Las tres capas:

- **bronze**: copia exacta de lo que entrega cada fuente (Excel, CSV, JSON o XML, tal cual), con
  historial de versiones.
- **silver**: la limpieza: datos ordenados y validados de cada fuente, más un **catálogo** que describe
  cada serie.
- **gold**: los cálculos y lo que consumen el sitio, el semáforo y el chatbot.

## Objetivos

- Las cinco fuentes en el lago: Banco Central (API), DIPRES, IED por país, proyecciones (IPoM y FMI) y
  mercados de EE.UU. (Tesoro, Fed de Nueva York y FRED).
- **Bronze versionado**: en cada descarga se compara con la última versión guardada. Si el contenido es
  igual, no se guarda nada. Si cambió (aunque sea un número o una celda), se guarda la nueva versión y
  se anota en un registro qué cambió (qué fechas, filas o celdas).
- El sitio (gráficos y tablas) lee gold, y los indicadores calculados (inflación, variaciones,
  per cápita) salen de gold en vez de calcularse en el navegador.
- La sincronización diaria de GitHub llena las tres capas.

## No objetivos (por ahora)

- El chatbot, su menú de herramientas, la función de Vercel y el semáforo.
- Indicadores nuevos (tasas reales, umbrales de alerta, ratios nuevos): los define el dueño después,
  con el formato de gold.
- Una interfaz para navegar versiones: basta el registro y una herramienta de línea de comandos. (Después se
  agregó: sección Lago de datos del sitio, ver `docs/arquitectura.md`.)

## Anti-objetivos

- Números en gold distintos de los que el sitio mostraba antes para el mismo indicador.
- Datos inventados o de relleno: si falta un dato, falta.
- Romper o atrasar la publicación diaria: si una fuente falla se conserva lo anterior, como hoy.
- Infraestructura nueva: todo son archivos en el repo.
- Un repositorio que crezca sin control.

## Decisiones

### Estructura

```
data/                                  no se publica (Vercel solo sirve public/)
  bronze/<fuente>/...                  copias exactas
  bronze/<fuente>/registro.jsonl       una línea por versión nueva: fecha, archivo, huella, qué cambió
  silver/catalogo.json                 descripción de cada serie de todas las fuentes
  silver/<fuente>/...                  datos limpios + _estado.json (día en que se revisó la fuente)
public/data/gold/                      lo que consumen el sitio, el semáforo y el chatbot
  bcch_series.json, finanzas_publicas.json, ied_paises.json, proyecciones.json, mercados_eeuu.json
                                       mismo formato que los JSON actuales de public/data
  indicadores/<id>.json                indicadores calculados
  catalogo.json                        catálogo de series + indicadores
```

Los JSON actuales de `public/data/*.json` pasan a `public/data/gold/` y los escribe solo el paso de gold.

### Versiones en bronze: dos modos

Guardar una copia completa con fecha de cada versión de las respuestas de API que cambian todos los
días (dólar, cobre, tasas, Tesoro) sumaría unos 6 MB diarios, más de 2 GB al año en la carpeta del
repo. Por eso:

| Modo | Fuentes | Cómo se guarda una versión nueva |
|---|---|---|
| **copias** | Excel de DIPRES, IED e IPoM (cambian pocas veces al año) | Un archivo nuevo con fecha junto a los anteriores: `bronze/dipres/<recurso>/2026-12-06.xlsx`. Ambos quedan en la carpeta y se pueden abrir y comparar. |
| **git** | Respuestas de API (Banco Central, Tesoro, NY Fed, FRED, FMI) | Se sobrescribe el archivo (`bronze/bcch/dolar.json`); la versión anterior queda en el historial de git, que guarda solo diferencias comprimidas. |

En ambos modos el registro anota cada versión nueva con el detalle del cambio, así que siempre se
puede saber dónde cambió algo sin abrir los archivos.

**Comparar contenido, no bytes.** La huella de un archivo ignora lo que cambia en cada descarga aunque
los datos sean iguales: en los Excel se comparan los valores de las celdas (no la fecha interna del
archivo) y en el XML del FMI se ignora el encabezado (trae la hora de la consulta).

**Qué anota el registro como cambio:**
- JSON del Banco Central: fechas nuevas, valores revisados (fecha, antes y después) y fechas eliminadas.
- CSV: filas nuevas, eliminadas y modificadas.
- Excel: celdas modificadas (hoja, celda, antes y después).
- XML: solo que cambió, con su tamaño.
Las listas se truncan a 50 elementos con el total.

`python/lago_cambios.py` (`npm run lago:cambios -- <fuente>`) muestra el registro de forma legible.

### Recursos de bronze por fuente

| Fuente | Modo | Archivos | Qué se descarga cada día |
|---|---|---|---|
| bcch | git | `bcch/<clave>.json` (respuesta GetSeries, sin credenciales) | las 271 series completas |
| dipres | copias | `dipres/<recurso>/<fecha>.xlsx`, un recurso por Excel anual | el informe más reciente |
| ied_paises | copias | `ied_paises/ied_pais_sector_region/<fecha>.xlsx` | el Excel completo |
| proyecciones | copias + git | `proyecciones/ipom/<fecha>.xlsx`, `proyecciones/fmi/<flujo>_<versión>.xml` | Excel del IPoM y ediciones del WEO |
| mercados_eeuu | git | `tesoro/<tipo>_<año>.csv`, `nyfed/effr_<año>.json`, `fred/<código>.csv` | los dos últimos años del Tesoro y NY Fed; FRED completo |

Las series del Banco Central se piden directo a la API REST, con los mismos parámetros que usa
`bcchapi`, para guardar los bytes exactos de la respuesta.

### Silver

Silver se reconstruye desde bronze (la última versión de cada recurso). En las fuentes donde bronze
no contiene toda la historia (las ediciones antiguas del FMI que ya no publica la API), silver combina lo
que ya tenía con lo que trae bronze, y bronze manda.

| Fuente | Silver |
|---|---|
| bcch | `silver/bcch/<clave>.json`: `{"clave", "datos": [{"date", "value"}]}` con la misma limpieza que hoy |
| mercados_eeuu | `silver/mercados_eeuu/<clave>.json`: mismo formato, desde 2015, 4 decimales |
| dipres | `silver/dipres/partidas.json`: estructura de partidas y valores mensuales (millones de pesos) |
| ied_paises | `silver/ied_paises/ied.json`: años y bloques por sentido, medida, continente, país y sector |
| proyecciones | `silver/proyecciones/ipom.json` y `fmi.json`: ediciones con sus proyecciones por año |

Cada fuente tiene `silver/<fuente>/_estado.json` con el día en que se revisó (`revisado`) y la URL o
nombre de la fuente.

**Arranque**: el primer silver se construye descargando todo lo que se puede (los 12 Excel anuales de
la DIPRES, todos los años del Tesoro y la NY Fed). Lo que no se puede descargar al armar el lago (la
API del Banco Central necesita credenciales y la página del IPoM bloquea descargas fuera de GitHub
Actions) se siembra una sola vez desde los JSON actuales del sitio, y la primera sincronización diaria
lo reemplaza con datos sacados de bronze.

### Catálogo (`silver/catalogo.json`, publicado también en gold)

Una entrada por serie de todas las fuentes: `clave`, `fuente`, `nombre`, `descripcion` (español simple),
`categoria`, `unidad`, `frecuencia` (D, M, T, A), `tipo_variacion` (`porcentual` o `puntos`), `sinonimos`,
`region`, `codigo_fuente`, `archivo` (dónde está en silver), `desde`, `hasta`. Las series regionales,
de IED regional, de expectativas y las partidas de la DIPRES usan plantillas. Una prueba exige
entrada completa para cada serie.

### Gold

- Los cinco JSON del sitio, con **el mismo contenido** que los actuales (prueba de igualdad al migrar).
- `indicadores/<id>.json`: `{"id", "nombre", "descripcion", "formula", "unidad", "frecuencia",
  "series_origen", "datos": [{"date", "value"}]}` con 6 decimales. Primera tanda, con las mismas fórmulas
  que hoy usa el sitio:
  - `inflacion`, `inflacion_subyacente`, `inflacion_volatil`: variación % respecto de 12 observaciones
    atrás de `ipc_general`, `ipc_core`, `ipc_volatile` (= `yoyByLag(serie, 12)`).
  - `imacec_var12m` y `imacec_<sector>_var12m`: ídem para el IMACEC y sus sectores.
  - `pib_crecimiento`: variación % respecto de 4 trimestres atrás de `pib_real`.
  - `pib_per_capita` y `pib_per_capita_<región>`: suma de los 4 trimestres de cada año completo × 10⁹
    sobre la población del año (= `buildAnnualPerCapita`).
- `catalogo.json`: catálogo de series + metadatos de los indicadores.

El sitio carga sus datos desde `/data/gold/` y lee de gold la inflación y las variaciones del IMACEC en
vez de calcularlas.

### Flujo diario (`data-sync.yml`)

Cada paso de fuente descarga → guarda bronze → reconstruye su silver (si falla, se conserva lo anterior,
como hoy). Después, `python/construir_gold.py` arma gold desde silver. Si gold falla, el paso falla y no
se hace commit: el sitio sigue con los datos anteriores y el error queda visible. El commit incluye
`data/` y `public/data/gold/`.

### Tamaño esperado

Repo actual: 13 MB tras ~10 meses. Bronze en modo git crece con diferencias comprimidas (pocos MB al año);
las copias de Excel suman unos pocos MB por versión, unas 10 a 20 versiones al año. Se espera crecer
decenas de MB al año; GitHub advierte cerca de 1 GB.

## Lo que queda a criterio de quien construye

- Nombres internos y organización de los módulos de Python.
- Redacción de las descripciones del catálogo (borrador para que el dueño revise).
