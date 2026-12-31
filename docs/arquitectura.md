# Arquitectura

## Flujo de datos: el lago (bronze, silver y gold)

Los planos del sistema (qué corre dónde, qué pasa si algo falla, qué descarga cada sección) están en
[diagramas.md](diagramas.md). Este documento explica cada pieza y las decisiones.

Todas las fuentes pasan por las mismas tres capas. El diseño completo está en
`docs/superpowers/specs/2026-12-06-lago-de-datos-design.md`.

- **Bronze (`data/bronze/<fuente>/`)**: lo que entrega cada fuente, tal cual (Excel, CSV, JSON o XML).
  En cada descarga se compara con la última versión guardada (`python/lago/bronze.py`): si el contenido
  es igual no se guarda nada; si cambió, se guarda la versión nueva y `registro.jsonl` anota qué cambió
  (fechas nuevas, valores revisados, filas o celdas). La comparación es por contenido: en los Excel se
  comparan las celdas (no la fecha interna del archivo) y en el XML del FMI se ignora el encabezado.
  Dos modos:
  - **copias** (Excel de la DIPRES, IED e IPoM, que cambian pocas veces al año): cada versión queda en
    su propio archivo con fecha, `bronze/dipres/<recurso>/2026-12-06.xlsx` (si cambia dos veces el mismo
    día, la segunda queda como `2026-12-06_2.xlsx`).
  - **git** (respuestas de API: Banco Central, Tesoro, NY Fed, FRED, FMI): se sobrescribe el archivo y
    la versión anterior queda en el historial de git. Una copia diaria completa de las series que
    cambian todos los días haría crecer el repositorio en gigabytes al año.

  `npm run lago:cambios [fuente] [recurso]` muestra el registro de forma legible.
- **Revisiones (`data/revisiones/<fuente>/<archivo>.jsonl`)**: la "máquina del tiempo" de los datos
  (`python/lago/revisiones.py`). Cada vez que se reescribe un archivo de silver se compara dato por dato
  con el anterior y se agrega una línea por cada cambio: `{"detectado", "periodo" (o "fila" en una
  tabla), "tipo": "nuevo" | "revision" | "eliminado", "antes", "despues"}`. Ejemplo: el 7 de diciembre
  el Banco Central revisó el PIB de 2026-T3 de 43.305 a 43.307. Solo se agregan líneas, nunca se borran.
  Con el silver de hoy y el registro se reconstruye cualquier versión pasada (`reconstruir`): se
  deshacen los cambios detectados después de la fecha pedida. Sirve desde el día en que empezó el
  registro de cada archivo: su primera línea es `"tipo": "inicio"` (la primera escritura no anota los
  datos como nuevos) y `reconstruir` rechaza las fechas anteriores, en vez de presentar los datos
  actuales como históricos. Si un día el archivo cambió sin poder
  compararse (cambió de forma o falló el registro), se anota una línea `"tipo": "sin_registro"` y
  `reconstruir` no cruza esa fecha (avisa en vez de entregar una versión equivocada). Se anota solo
  después de escribir silver, y si el registro falla la actualización de datos sigue igual.

  `npm run lago:revisiones` (resumen), `npm run lago:revisiones -- bcch pib_total` (cada cambio) y
  `npm run lago:revisiones -- bcch pib_total --al 2026-10-01` (la serie como estaba ese día).
- **Silver (`data/silver/<fuente>/`)**: datos limpios armados desde bronze, con solo dos formas
  (`python/lago/silver.py`):
  - **serie** `{"clave", "unidad"?, "datos": [{"date", "value"}]}`, un archivo por serie: Banco Central,
    EE.UU. y cada partida de la DIPRES (`dipres/dipres_<id>.json`).
  - **tabla larga** `{"clave", "unidad"?, "fuente"?, "nota"?, "columnas", "registros"}`: una fila por
    dato y una columna por dimensión. La IED por país y sector (`ied_paises/ied.json`), las proyecciones
    (`proyecciones/ipom.json` con mínimo y máximo, `proyecciones/fmi.json`) y el listado de partidas
    de la DIPRES (`dipres/partidas.json`: id, nombre, padre).

  Cada fuente tiene `_estado.json` con el día en que se revisó. Si una fuente falla, queda el silver
  anterior. `data/silver/catalogo.json` (`python/catalogo.py`, con los textos de `config/series/`) describe cada serie: nombre,
  descripción en lenguaje simple, unidad, frecuencia, cómo se compara (`porcentual` o `diferencia`),
  sinónimos, fuente y fechas. Una prueba falla si una serie no está descrita o si su frecuencia no
  calza con los datos. `docs/catalogo.md` lo muestra en tablas para revisarlo (`npm run catalogo:documento`).
- **Gold (`public/data/gold/`)**: lo único que se publica. Todas las fórmulas están en
  `python/calculos.py` (funciones puras con pruebas); el sitio ya no calcula, solo filtra y dibuja.
  - `series/<clave>.json`: cada serie completa, una por archivo, en formato compacto (ver "Formato de las
    series"). Las usan el chat, los modelos y los desgloses del detalle.
  - `paquetes/<sección>.json`: las series que muestra una sección, juntas, para que el sitio haga un solo
    pedido. Qué lleva cada uno está en `config/paquetes.yaml`.
  - Tablas de una sección: `finanzas_publicas.json` (por partida y período, el monto, el % del PIB y la
    variación real), `ied_paises.json` y `proyecciones.json`.
  - `comercio_exterior.json`: exportaciones e importaciones de bienes, 166 series mes a mes con su suma de 12 meses y sus
    variaciones. `comercio_resumen.json` trae solo lo que la sección muestra al abrirse, y pesa 20 veces menos.
  - Los indicadores calculados también están en `series/<id>.json`, con su nombre, fórmula y unidad: inflación (anual y mensual), crecimiento del PIB, variaciones en 12 meses
    (IMACEC, dólar, cobre, monedas, TCR, petróleo, dólar global, VIX), cambio del desempleo en 12
    meses, PIB per cápita nacional y regional, crecimiento del PIB de cada región, composición del PIB
    (inversión total, gasto de gobierno, peso de cada componente y su variación), empleo del país como
    suma de las regiones, diferenciales de tasas Chile − EE.UU., compensación inflacionaria y balance,
    ingresos y gasto fiscal como % del PIB.
  - `pib_per_capita.json`: PIB per cápita del último año móvil, nacional y por región, con su
    variación real, el puesto de cada región y cuántas veces el promedio regional.
  - `semaforo.json`: verde, amarillo o rojo para inflación, actividad, desempleo, dólar y balance
    fiscal. El color sale de reglas fijas de `python/semaforo.py` con los umbrales de `config/semaforo.yaml`,
    con la regla y su fundamento en palabras simples. Cada criterio trae también su ficha en el sitio
    (`ficha`) y el plazo para darlo por atrasado (`maximo_dias`, de `config/calidad.yaml`; el sitio lo
    compara con la fecha de hoy, como en Fuentes).
    Además trae su historia (`historia`: el color de cada mes de los últimos `historia_meses`, con las
    reglas de hoy) y desde cuándo tiene su color actual (`cambio`). Lo muestra el bloque "¿Cómo está la
    economía?" de la portada (`src/features/semaforo/`).
  - `modelos/<variable>.json`: modelos de series de tiempo, como ejercicio académico (no son
    pronósticos oficiales; issue #56). Se ordena por variable: cada una (por ahora, la inflación) tiene
    en `config/modelos.yaml` su muestra, sus horizontes y una lista de modelos que compiten. Ninguno
    queda fijo: `python/modelos/` vuelve a buscar la especificación cada vez que corre, con
    `statsmodels`. El ARIMA automático elige la diferenciación (d) con una prueba de raíz unitaria
    (KPSS o ADF) y después los rezagos (p y q, hasta 6 cada uno) por AIC. El archivo trae, por modelo,
    la especificación (pruebas de raíz unitaria, orden, coeficientes con su error estándar, AIC y BIC de
    cada candidato) y el pronóstico con bandas de 68% y 95%. No tiene fecha de cálculo: solo cambia si
    cambian los datos o la configuración. Si una variable no se puede estimar, queda su archivo
    anterior.

    Compiten también **referencias simples** (`python/modelos/referencias.py` y un ARIMA de orden fijo):
    el paseo aleatorio (el próximo dato es el último), el promedio histórico y un AR(1). La **evaluación
    fuera de muestra** (`python/modelos/evaluacion.py`, bloque `evaluacion` del archivo) repite el
    pronóstico en cada mes desde 2010 con solo los datos hasta ese mes y lo compara con lo que pasó
    después: RMSE, MAE y sesgo por modelo y horizonte, el RMSE relativo al paseo aleatorio y el ganador
    de cada horizonte. La búsqueda de cada modelo se repite cada 12 meses de origen (en los demás solo
    se reestiman sus coeficientes). Usa los datos de hoy cortados en cada mes: el lago guarda versiones
    pasadas recién desde diciembre de 2026, así que la evaluación con los datos "como se conocían"
    queda para cuando haya historia de versiones (para la inflación casi no cambia: el IPC no se revisa).

    **La estimación es un proceso aparte de la sincronización**: no la hace `construir_gold.py` sino
    `python/estimar_modelos.py` (`npm run modelos`), que lee los indicadores ya armados en gold. Corre en
    su propio flujo de GitHub (`.github/workflows/modelos.yml`), después de cada sincronización, así los
    datos se publican sin esperar a los modelos y una estimación pesada (como la evaluación fuera de
    muestra) no atrasa la sincronización. **Solo se estima con datos nuevos**: cada archivo guarda la
    huella (`huella_datos`, un sha256) de todo lo que entró a su estimación: los datos de la muestra, la
    unidad, la frecuencia, la configuración y la versión del código, de sus librerías y de Python. Después de una
    sincronización, el flujo compara esa huella con la actual (`estimar_modelos.py --pendientes`, sin
    statsmodels) y estima solo las variables con un dato nuevo o un dato pasado corregido en su muestra,
    o con un cambio de configuración o de código que todavía no se publicó (por ejemplo, porque la
    corrida del cambio se cortó). También borra los archivos de variables retiradas de la configuración.
    Si no hay nada pendiente, termina sin instalar las dependencias de los modelos
    (`requirements-modelos.txt`) ni estimar nada. Al cambiar el código o la
    configuración en `main`, o a mano, estima todas (`--todas`). Sus dependencias van aparte, en `requirements-modelos.txt`,
    con versiones fijas de `statsmodels`, `numpy`, `scipy` y `pandas`. Cada proceso revisa lo suyo: la
    sincronización, el gold de los datos (`calidad.py --solo-gold`), y el flujo de los modelos,
    `gold/modelos/` (`calidad.py --solo-modelos`), así un modelo roto no frena la publicación de los
    datos. Si la sincronización publica indicadores nuevos mientras se estima, el flujo estima de nuevo
    antes de publicar. Los dos flujos publican en `main`: si uno publica justo antes que el otro, el
    segundo vuelve a intentarlo sobre el `main` nuevo (hasta 3 veces). El archivo de una variable que
    se sacó de `config/modelos.yaml` (por ejemplo, porque se renombró) se borra en la corrida siguiente.
  - `modelos/laboratorio/<variable>.json`: material del laboratorio (`/laboratorio` y `cuadernos/`), de las variables con bloque
    `laboratorio` en `config/modelos.yaml`. Trae la serie y su versión mensual con sus autocorrelaciones, pruebas de raíz unitaria y promedio por mes, y
    todos los candidatos del ARIMA automático con su pronóstico y la autocorrelación de sus residuos. Lo arma
    `python/modelos/laboratorio.py` en la misma corrida y con la misma huella que `modelos/<variable>.json`; si falla, queda el
    archivo anterior.
  - `biblioteca.json`: documentos que explican el porqué de los datos (IPoM, Informe de Finanzas Públicas, informes del Consejo Fiscal Autónomo y boletines del INE), desde las fichas de
    `biblioteca/`: enlace y resumen por tema, con la página de cada idea. Lo usan el chat y la sección Biblioteca.
  - `expedientes.json`: por indicador principal, sus partes, su contexto y el resumen de cada año, para que el chat
    responda con los cálculos hechos (`config/expedientes.yaml`).
  - `lago.json` y `lago_versiones.json` (`python/publicar_lago.py`): el índice de la sección Lago de datos. El
    primero describe cada tabla de las tres capas (nombre, fuente, archivo, período, de qué tablas sale; lo que no
    está en el catálogo de series va en `config/lago.yaml`, igual que los temas y qué es cada columna). El segundo dice qué días cambió cada archivo y
    qué días dejó de estar, si se retiró y después volvió.

    **Las versiones pasadas no se copian**: ya están en el historial de git. Para cada día se anota el último
    commit de `main` que tocó los datos, y el navegador pide a GitHub (`raw.githubusercontent.com`, el repositorio
    es público) el archivo de ese commit. Es una versión por día, como quedó al terminarlo (hora de Chile); si un archivo
    cambió varias veces en un día queda la última. Los Excel de
    bronze tienen un archivo por versión, así que se listan directamente. Así el índice pesa poco y sirve
    igual para bronze, silver y gold.

    La sincronización guarda los datos en un commit y el índice en otro, en el mismo push: así el índice nombra el
    commit exacto de cada día, también el de hoy, y todo lo que se ve de una tabla (datos, descarga, cambios) sale de
    ese commit. El índice se rehace en cada corrida, pero con los mismos datos sale igual y no hay publicación; así
    recoge también lo que publicaron los flujos de los modelos y de la CASEN. Necesita el historial, por eso el
    checkout de `data-sync.yml` lo baja completo pero sin el contenido de los archivos (`blob:none`). Si falla,
    quedan los dos archivos anteriores, los datos se publican igual y la corrida siguiente lo intenta de nuevo.
  - `catalogo.json` (series e indicadores) y `fuentes.json` (último día en que se revisó cada fuente).

Piezas:

- **`config/`** (YAML, leído con `python/config.py`): todo lo que se ajusta sin tocar código. Direcciones,
  tiempos de espera y tolerancias de cada fuente (`fuentes.yaml`), series y sus textos del catálogo
  (`series/`), filas del Excel de la DIPRES (`dipres.yaml`) y umbrales del semáforo (`semaforo.yaml`).
  Las fórmulas no van ahí: están en `python/calculos.py`. `python/tests/test_config.py` valida cada archivo.
- **`python/bcch_shared.py`** arma el registro de series desde `config/series/bcch.yaml`: cada clave
  (`dolar`, `pib_reg_RM`, ...) apunta a un código del Banco Central. Las series regionales salen de
  plantillas que se repiten para cada región de la lista `regiones`.
- **`python/descargar_fuentes.py`** corre todos los importadores a la vez (cada uno es un sitio distinto y escribe
  en su carpeta). Solo si falla el Banco Central se detiene la sincronización.
- **`python/sync_bcch_data.py`** pregunta primero en el catálogo de la API (`SearchSeries`, 4 consultas) cuándo
  actualizó el Banco cada serie y baja solo las que cambiaron desde la última descarga (`bajadas`, en
  `data/silver/bcch/_estado.json`): en un día normal, unas 12 de ~450. Como resguardo, cada serie se vuelve a bajar
  al menos una vez por semana (`maximo_dias_sin_bajar`) y, si el catálogo no responde, se bajan todas. La API
  permite 5 consultas por segundo por cuenta: por eso las series no se piden en paralelo. Cada serie se pide
  con los mismos parámetros que `bcchapi` para guardar la respuesta exacta. Si una serie falla conserva la versión
  anterior; si fallan más del 20% no escribe nada y termina con error (así el sitio nunca publica datos
  incompletos). Si la API no responde en tres series seguidas, no pide las que faltan; si rechaza la clave, termina
  de inmediato.
- **`src/data/seriesKeys.js`** lista las mismas claves del lado del frontend. Una prueba
  (`dataContract.test.js`) verifica que todas existan en gold.
- **`python/import_dipres.py`** lee los Excel anuales de la DIPRES (hojas `Total` e `IngTrib`): el árbol
  de partidas (`tree`) y una serie mensual por partida, en millones de pesos. En cada sincronización descarga los dos
  más recientes (la DIPRES sigue corrigiendo el año cerrado); `--todos` descarga todos los años. Silver junta la última versión de cada año.
- **`python/import_mercados_eeuu.py`**: curva del Tesoro (1, 2, 3, 5 y 10 años) y real TIPS (5 y 10),
  tasa efectiva y rango meta de la Fed (NY Fed, desde marzo de 2016) y, vía FRED, el índice amplio del
  dólar y el VIX, desde 2015. Bronze guarda un archivo por año del Tesoro y la NY Fed; en cada sincronización se
  vuelven a bajar solo los dos últimos años.
- **`python/import_banco_mundial.py`** (issue #55): indicadores del Banco Mundial (World Development
  Indicators) para todos los países y agregados (regiones, niveles de ingreso, OCDE, mundo), todos los años,
  desde la API pública. Qué indicadores: `config/series/banco_mundial.yaml`. Bronze guarda la respuesta de cada
  indicador y la lista de países (en español); silver, una tabla larga por indicador (país, año, valor) y
  `paises.json`; gold, `mundo/<clave>.json` con los valores por país y año y la posición de Chile en el
  ranking de cada año (`calculos.posicion_en_ranking`, entre países, sin agregados).
- **Fecha de revisión**: `checked_at` (día en que se consultó la fuente con éxito) va en
  gold `fuentes.json`, junto con el último dato de cada serie (`ultimo_dato`). Si una fuente falla, queda la fecha
  anterior. La sección Fuentes lee solo ese archivo, muestra las dos fechas y marca la fuente como
  **atrasada** si lleva más de `maximo_dias_sin_revisar` días sin revisarse (3; lo lee de gold
  `fuentes.json`, que sale de `config/fuentes.yaml`).
- **Calidad de los datos** (`python/calidad.py`, umbrales en `config/calidad.yaml`): corre en cada
  sincronización, después de armar gold. Tres niveles:
  - *error*: gold mal formado (falta un archivo o una serie de un paquete, viene vacío, un NaN) o una serie de
    silver con fechas desordenadas o repetidas. El paso falla
    y no hay commit: el sitio sigue con los datos anteriores.
  - *alerta*: una serie cuyo último dato es más antiguo de lo normal para su frecuencia (diaria, mensual,
    trimestral o anual, con excepciones como la DIPRES o los bonos que no tienen tasa todos los días), una
    serie que perdió hoy más datos de los permitidos (`recortes.maximo_eliminados`, 3; cuenta fechas borradas y valores que pasaron a vacío,
    desde el registro de revisiones), una serie con un dato de fecha futura o a la que le falta un período en medio,
    un indicador que no se actualizó porque falta una de sus series o una fuente que no se pudo consultar en días.
  - *revisar*: la fuente cambió hoy gran parte de la historia de una serie, o un dato (el último y los que
    llegaron o cambiaron en los últimos `saltos.dias_recientes` días, 7) es muy anormal comparado con la historia de esa misma serie (`python/saltos.py`): su cambio está a más de 5
    desviaciones de lo habitual (6 en las diarias), descontando la estacionalidad cuando la hay. El método
    de cada serie y los avisos que habría dado desde 2016 están en `docs/calidad-saltos.md`
    (`npm run calidad:documento`, también lo regenera la sincronización).

  Los avisos quedan en `public/data/gold/calidad.json` (solo cambia cuando cambian los avisos; si hubo un
  *error* no se escribe, así que ahí sigue el informe anterior), en el resumen de la corrida de Actions
  y en el issue **"Avisos de datos"**, que se crea solo, se actualiza en
  cada corrida (con un comentario, que llega por correo, solo si aparece un aviso que antes no estaba) y se cierra cuando ya no quedan avisos. Además, `sync_bcch_data.py` descarta una respuesta
  que llega con menos de la mitad de la historia que ya había (se conserva la versión anterior).
- **Aviso de fuentes atrasadas** (`python/revisar_fuentes.py`): el último paso de la sincronización
  falla si una fuente lleva más de 3 días sin revisarse con éxito. La corrida queda en rojo y
  GitHub manda un correo. Va después del commit, así lo que sí se actualizó se publica igual.

### Formato de las series

```json
{ "desde": "2026-10-05", "paso": "1d", "valores": [975.1, 976.4, null, 977.25] }
```

Las fechas son regulares, así que basta la primera y el paso (`1d`, `1m`, `3m` o `12m`); un día sin dato es
`null`. Lo escribe `python/lago/gold.py` (`compactar`) y lo abre `src/data/gold/compacto.js` (`expandir`), que
devuelve `[{ date, value }]` sin los vacíos. Las fechas son texto `YYYY-MM-DD`; las series mensuales y
trimestrales van con día `01`.

## Frontend

| Carpeta | Contenido |
|---|---|
| `app/` | `App.jsx` (elige la vista según la URL), `routes.js`, `pageMeta.js` (título, descripción y canónica de cada página, para buscadores; `public/robots.txt` y `public/sitemap.xml` van a la par), hooks `useRoute` (ruta y `ir(href)` para navegar), `useTheme`, `useDocumentMeta` y el marco del sitio (`linea/`): encabezado con la curva (`Cielo`, `Linea`), barra de abajo (`Recorrido`) e índice de la portada |
| `features/datos/` | Secciones de Datos: `datosSections.js` (nombres y orden) y `sections.js` (código y datos de cada una, que se descargan al abrirla). La elegida queda en la URL (`/datos#proyecciones`) y solo esa se monta |
| `features/mercados/` | Tasas y mercados: Chile vs. EE.UU. en los mismos plazos. Pestañas Tasas (curvas del día, tasas de política, diferencial a 2, 5 o 10 años), Tasas reales e inflación (bonos en UF vs. TIPS, compensación inflacionaria) y Monedas y materias primas. Diferenciales, compensación inflacionaria y variaciones en 12 meses vienen de gold; `mercadosView.js` (funciones puras) arma las curvas del día y pasa las series a semanal; estado en `useMercadosView`. |
| `features/proyecciones/` | Proyecciones de crecimiento del PIB: Banco Central (EEE e IPoM) y FMI (WEO). `projectionsView.js` (funciones puras) arma las ediciones de cada fuente, el crecimiento efectivo y las dos vistas: `ProjectionsYearChart` (por año) y `ProjectionsRevisionChart` (cómo cambió lo proyectado para un año). Estado en `useProjectionsView` |
| `features/overview/` | Tarjetas de indicadores (`IndicatorCard`) y vista de detalle (`detail/`): gráfico principal, selector de fechas y un desglose por indicador (`detail/breakdowns/`) |
| `features/regional/` | Mapa y fichas regionales. `useRegionalView` concentra los cálculos; los componentes solo dibujan |
| `features/ied/` | Inversión extranjera directa. `IedFlowChart` dibuja globo, barra y mapa de Chile o lista de sectores (hacia Chile) o sectores, barra y globo (desde Chile); el globo va en un canvas (`GlobeCanvas`, más fluido que SVG al girar) y se gira con `useGlobeRotation`. `IedLinesChart` es la vista alternativa de líneas. `useIedView` carga las series por región y `ied_paises.json`, y maneja sentido, año y destacado. Geometría pura en `iedLayout.js`; países y su ubicación en `iedCountries.js` |
| `features/pib/` | Composición del PIB por el lado del gasto (`usePibComposition`) |
| `features/fiscal/` | Finanzas públicas: `useFiscalView` carga `finanzas_publicas.json` de gold, que ya trae el monto, el % del PIB y la variación real de cada partida por período; `fiscalView.js` arma el árbol, la historia y los textos; `TreeTable` (en `shared/components/`) es la tabla desplegable |
| `features/comercio/` | Comercio exterior de bienes: exportaciones, importaciones, balanza, peso del cobre y la historia de cada producto. `useComercioView` carga `comercio_resumen.json` y pide `comercio_exterior.json` recién al elegir un producto; `comercioView.js` (funciones puras) arma los árboles y las filas del gráfico |
| `features/fuentes/` | Fuentes: un botón por institución y una tabla con cada dato, la sección donde se usa, su frecuencia, el último dato y la fecha de revisión. `sourcesCatalog.js` es la lista fija; `sourcesView.js` (funciones puras) lee las fechas de `fuentes.json` |
| `features/biblioteca/` | Biblioteca: los documentos de `biblioteca.json` como libros en estanterías, una por institución. El grosor del lomo sale de las páginas del documento; si todos los de una estantería tratan primero el mismo tema, la trama del lomo sube con el dato de ese momento (`estanterias`, en `bibliotecaView.js`). `Libro.jsx` lo abre en un `<dialog>` (la animación es solo CSS) y guarda cuál en la URL |
| `features/lago/` | Lago de datos: catálogo de las tablas de las tres capas y ficha de cada una (fuente, de qué tablas sale y en cuáles se usa, filas, descarga del original y en CSV, versión de cada día y "Revisar cambios"). La tabla y la versión van en la URL (`useDestino`). `tablas.js` convierte JSON, CSV y XML en `{ columnas, filas, claves }` y compara dos versiones por sus claves; `mapa.js` arma el mapa de relaciones y los temas (`#lago/tema/inflacion`: todas las tablas de una materia y sus datos juntos, de cada capa); `esquema.js`, qué trae cada columna; `excel.js` lee los `.xlsx` con `fflate` y se descarga solo al abrir uno. Los datos se muestran como están en el archivo: aquí no se calcula nada |
| `shared/charts/` | Base propia de los gráficos, en SVG: `Plot` (tamaño, ejes, cursor, tooltip y teclado), `marks` (líneas, barras, puntos, rangos), `scales` (marcas de los ejes), `Mini` (minigráfico sin ejes) y `trama` (la trama de puntos bajo las líneas y dentro de las barras) |
| `features/blog*`, `contact/`, `development/` | Secciones de contenido |
| `shared/components/` | `TrendChart` (gráfico de líneas en el tiempo), `SeriesTable` (tablas de series de tiempo: agrupar por período, variaciones, ordenar, copiar), `DataTable` (tablas simples), `DataTableModal`, `controls`, `DataReveal` (efecto de carga `ascii-reveal`, copiado en `src/vendor/`, estilo dither, de todas las secciones de Datos: decodifica el contenido al llegar los datos y al cambiar de pestaña, período o región) |
| `shared/utils/` | Funciones puras con pruebas: fechas, formato, estadísticas, correlación, reducción de puntos |

El código y los datos de cada sección se descargan recién al abrirla (`features/datos/sections.js`), y React va en
un archivo propio para que el navegador lo guarde en caché. Las fuentes tipográficas salen del mismo sitio.

## Decisiones de cálculo

- **Variación en 12 meses** (gold `series/<clave>_var12m.json`, `calculos.var_12_meses`): se
  compara por fecha, no por posición. En series diarias, si el mismo día del año anterior no tuvo dato
  (fin de semana o feriado), se usa el último dato de hasta 7 días antes. El selector "Var. 12 meses"
  del detalle carga estos archivos.
- **Finanzas públicas** (`calculos.estadisticas_fiscales`): el monto de un período es la suma de sus
  meses; el % del PIB usa el PIB nominal de los mismos trimestres (si el período no son trimestres
  completos, no hay %); la variación real deflacta cada mes por su IPC y no se informa si el monto
  cambia de signo.
- **Rangos 1A/2A/5A** (`filterByRange`): se cuentan hacia atrás desde el último dato de cada serie.
- **Composición del PIB** (gold `inversion_total`, `gasto_gobierno`, `peso_pib_*`, `*_var12m`): la
  inversión suma FBKF y variación de existencias; el gasto de gobierno se completa como residuo
  (PIB − C − I − X + M) cuando falta en la serie oficial (`calculos.gasto_de_gobierno`). La
  inversión total exige FBKF **y** existencias del mismo trimestre (antes el navegador tomaba como cero
  la que faltara). Es una regla más estricta a propósito: un trimestre sin todos los componentes no
  muestra la composición (estado vacío "Faltan datos de este trimestre") en vez de un cero inventado.
- **Indicadores que no se pueden recalcular** (`construir_gold.construir_indicadores`): si falta una
  serie obligatoria en silver, se conserva el archivo anterior del indicador y su entrada del catálogo
  queda marcada con `"conservado": true` y `"faltan": [...]`. Así quien lo lea (el sitio o el chat)
  sabe que ese indicador puede estar atrasado respecto de los demás. Si nunca existió, no se publica.
  `gasto_gob_nominal` es opcional: sin ella, el gasto de gobierno se calcula como residuo.
- **PIB per cápita regional**: la serie anual (gold `series/pib_per_capita*.json`,
  `calculos.per_capita_anual`) suma los 4 trimestres de cada año; la ficha de Regiones usa el año
  móvil (gold `pib_per_capita.json`, `calculos.per_capita_movil`): los últimos 4 trimestres
  consecutivos de PIB regional (miles de millones, encadenado 2018) divididos por la población
  proyectada del INE para el año del último trimestre. El promedio regional es una razón: el PIB sumado de las
  regiones dividido por su población sumada. No es la suma de los per cápita regionales ni el PIB
  nacional (parte del PIB no se asigna a ninguna región).
- **IED por país** (`python/import_ied_paises.py`): sale del Excel público "IED por país, sector y
  región" del Banco Central, hoja *País (Activo y Pasivo)*. Se usa el principio activo/pasivo porque
  su total coincide exacto con el de la serie por región (el direccional da otro total). El país es
  el del inversionista inmediato. Desde Chile no hay desglose por región, así que en ese sentido el
  mapa es un solo bloque.
- **IED por sector** (`python/import_ied_paises.py`, hoja *Sector (Activo y Pasivo)*): stock por sector
  económico en ambos sentidos, mismo total que por país. El Banco Central no cruza sector con país, así que
  son dos desgloses del mismo total: en el gráfico no hay cintas entre la columna de sectores y la de
  países, y los "no asignados" de cada desglose no coinciden. La lista de sectores reemplaza al mapa
  (siempre desde Chile; hacia Chile con el botón Regiones | Sectores). Nombre corto e ícono de cada sector
  en `features/ied/iedSectors.js`.
- **IED por región** (`features/ied/`): stock a fin de año en millones de US$, desde 2012. El Banco
  Central agrupa algunas regiones (por ejemplo, Ñuble, Biobío y La Araucanía) y publica una parte
  "no asignada" a ninguna región, que va en la barra pero sin cinta hacia el mapa. Las partes suman
  el total nacional. Cada cinta llega al mapa con el mismo grosor que su segmento de la barra (el
  ancho representa el monto), sin pasarse de la franja de su región.
- **Proyecciones** (`features/proyecciones/`, `python/import_proyecciones.py`): tres fuentes.
  La Encuesta de Expectativas Económicas viene de la API (una serie por año proyectado, claves
  `eee_pib_<año>`; antes de 2019 el código BDE no lleva el año, ver `EEE_PIB_OLD_CODES`). El IPoM
  sale del Excel "Proyecciones IPoM 2010-20xx" que el Banco Central publica con cada informe (el
  enlace se busca en la página del IPoM); sus rangos se guardan como [mín, máx] y el gráfico muestra
  el punto medio con el rango. El FMI sale de la API SDMX (`api.imf.org`; imf.org bloquea a GitHub
  Actions); la API solo trae unas pocas ediciones del WEO, así que el importador conserva las que ya
  tiene y el historial crece con cada edición nueva. El crecimiento efectivo se calcula con la suma
  de los cuatro trimestres del PIB real, solo para años completos.
- **Desigualdad (CASEN)** (`python/casen/indicadores.py`, fórmulas `calculos.gini_ponderado` e
  `indices_por_decil`): la metodología del Ministerio de Desarrollo Social. La unidad es el hogar (la fila
  del jefe de hogar, `pco1 = 1`, con el factor `expr`), sin servicio doméstico puertas adentro
  (`nucleo = 0`). Los deciles son siempre los de ingreso autónomo per cápita del hogar (`dau`), también al
  medir el ingreso del trabajo o el monetario. El Gini se calcula entre los hogares con ingreso mayor que
  cero. Así se reproducen las 468 cifras oficiales 2006-2024 (Gini, 10/10, 20/20, 10/40 y participación
  por decil): el flujo `casen.yml` las compara antes de escribir y termina en rojo si una no calza.
- **Correlación cobre–dólar** (`shared/utils/correlation.js`): Pearson sobre variaciones semanales.
  Semanales porque el dólar observado de cada día se calcula con transacciones del día anterior,
  lo que hace que la comparación diaria subestime la relación.
- **Tablas** (`shared/utils/tableData.js`): las variaciones se calculan con la serie completa y luego
  se muestran solo las filas del rango elegido (así la primera fila también tiene su variación anual).
  Al agrupar se usa el promedio del período, salvo flujos como el PIB, que se suman. En tasas (IPC,
  desempleo) las variaciones van en puntos porcentuales. Solo se dibujan las filas visibles.
- **Finanzas públicas** (`features/fiscal/fiscalView.js`): los períodos son el año en curso acumulado
  y los años cerrados. El % del PIB usa el PIB nominal de los mismos trimestres. La variación real
  divide cada mes por su IPC y compara con los mismos meses del año anterior; no se informa cuando
  el monto cambia de signo (por ejemplo, un balance que pasa de déficit a superávit).
- **Gráficos largos** (`shared/utils/downsample.js`): con más de 600 puntos se dibujan con LTTB, que
  conserva peaks y caídas. Tablas, CSV y estadísticas usan siempre la serie completa.

## Chatbot

`api/chat.js` es una función de Vercel que responde preguntas con un modelo de OpenRouter y un menú de
herramientas que leen gold (`api/_lib/`). El código reúne los datos de cada pregunta y calcula; el modelo los explica, y
luego se revisa que sus cifras estén en esos datos. Cómo activarlo, costos y protecciones en `docs/chatbot.md`.

## Estilos

`src/styles/global.css` importa, en orden, lo que usan todas las páginas. Cada sección de Datos y cada artículo del
blog tiene su propia hoja, con sus ajustes para celular al final, y la importa su componente: así se descarga recién
al abrirla (`cargaPorSeccion.test.js` avisa si falta alguna).
Los colores y sombras son variables de `variables.css` con versión clara y oscura
(`[data-theme="light"]` / `[data-theme="dark"]` en `<html>`).
