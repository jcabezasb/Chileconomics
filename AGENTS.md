# AGENTS.md

Guía para cualquier agente de IA (Claude, Codex, Cursor, Copilot, Gemini u otro) que trabaje en este
repositorio. Es el único archivo de instrucciones: `CLAUDE.md` y `GEMINI.md` solo apuntan aquí, así
que los cambios se hacen en este archivo. Planos del sistema en
`docs/diagramas.md`; detalles en `docs/arquitectura.md` y `docs/flujo-de-trabajo.md`.

## Contexto

Chileconomics (https://chileconomics.cl) es un dashboard macroeconómico de Chile con datos del Banco
Central. El dueño es economista y está aprendiendo desarrollo: explicar conceptos con claridad y en
español, y preferir soluciones simples y legibles.

## Cómo trabajamos

- **Lo pendiente vive en issues de GitHub.** Antes de empezar algo grande, revisar si hay un issue
  (cada uno trae el plan por etapas y lo que falta decidir). Si no lo hay, proponerlo primero. Un PR
  por etapa.
- **Nunca trabajar directo en `main`.** Rama nueva → PR. Antes del merge tienen que estar en verde el
  CI, la vista previa de Vercel y la revisión de CodeRabbit (`.coderabbit.yaml`): leer cada comentario,
  corregir lo que sea real y explicar lo que no.
- **La revisión de CodeRabbit se pide a mano** en cada PR, con el comentario `@coderabbitai review` (el repositorio
  tiene menos de 10 estrellas y no siempre revisa solo). Un check que dice "skipped" no es una revisión. Es gratis, pero
  con pocas revisiones por hora: juntar los arreglos en un solo push antes de pedir otra.
- **Cada PR lleva menos de 100 archivos**, el límite de CodeRabbit: sobre eso no revisa nada. No cuentan los que excluye
  `.coderabbit.yaml` (`data/`, `public/data/`, `package-lock.json`). Si un cambio es más grande, dividirlo en varios PR.
- **El merge a `main` lo aprueba el dueño** (publica en producción). Después del merge, revisar en
  chileconomics.cl que el cambio funcione.
- **Verificar de verdad, no solo con pruebas:** si el cambio se ve en el sitio, abrirlo en un
  navegador (`npm run build` y `npx vite preview`) y revisar el caso que se cambió y los vecinos. Si
  algo no se pudo verificar, decirlo. En local el chat no aparece (`/api/chat` es una función de
  Vercel): para revisar su interfaz, simular la API como explica `docs/chatbot.md` ("Ver la
  interfaz del chat en local").
- **Primero la causa, después el arreglo:** ante un error, reproducirlo y entender por qué pasa antes
  de cambiar código; agregar una prueba que falle sin el arreglo.
- El asistente de producción tiene un cupo de preguntas al día para todo el sitio: probarlo en
  producción solo cuando haga falta, y con el chat simulado en local para lo demás.

## Reglas importantes

- `main` es producción (Vercel publica cada push). Trabajar en ramas; la vista previa de Vercel y el
  CI (`.github/workflows/ci.yml`) validan antes del merge.
- Lago de datos: los importadores de `python/` escriben `data/bronze` (copia exacta de cada fuente,
  con versiones) y `data/silver` (limpieza y catálogo); `python/construir_gold.py` arma
  `public/data/gold/` (lo único que lee el sitio). Nada de eso se edita a mano. Detalle en
  `docs/arquitectura.md`.
- Nada de constantes de configuración en el código: direcciones de fuentes, tolerancias, series y
  umbrales van en `config/*.yaml` (leídos con `python/config.py`; detalle en `config/README.md`). Las
  credenciales van en `.env` (plantilla en `.env.example`) o en los secretos de GitHub/Vercel.
- Una serie nueva del Banco Central se describe en `config/series/bcch.yaml` (código, frecuencia y
  textos del catálogo en la misma entrada; `test_config.py` lo exige) y se regenera `docs/catalogo.md`
  (`npm run catalogo:documento`). Los cálculos que el sitio muestra
  (inflación, variaciones, % del PIB, diferenciales) van en gold: la fórmula en `python/calculos.py`
  y el indicador en `construir_gold.py`, no en el navegador.
- Silver tiene solo dos formas (`python/lago/silver.py`): serie (`{"clave", "datos"}`) o tabla larga
  (`{"clave", "columnas", "registros"}`).
- Las series se referencian por **clave** (`dolar`, `pib_reg_RM`), definidas en
  `config/series/bcch.yaml` y `src/data/seriesKeys.js`. Nunca por el código del Banco Central
  dentro del frontend.
- Nada de datos inventados o de relleno en la interfaz: si falta un dato, mostrar estado vacío.
- Antes de terminar: `npm run lint`, `npm test`, `npm run build`, `npm run test:navegador` y, si se tocó Python,
  `ruff check python` y `python -m pytest python/tests`.

## Comandos

```bash
npm run dev          # http://localhost:5173
npm run lint         # ESLint (.js y .jsx, sin avisos permitidos)
npm test             # Vitest
npm run test:navegador  # abre cada página del build en Chrome (e2e/): errores, gráficos en blanco, desbordes, saltos
npm run build
npm run sync-data    # todas las fuentes a la vez; requiere .env con BCCH_USER/BCCH_PASSWORD y el venv de Python activo
npm run import-dipres                   # finanzas públicas (también corre solo en la sincronización)
npm run import-ied-paises               # IED por país (también corre solo en la sincronización)
npm run import-proyecciones             # IPoM y FMI (también corre solo en la sincronización)
npm run import-mercados-eeuu            # tasas y mercados de EE.UU. (también corre solo)
npm run import-banco-mundial            # indicadores del Banco Mundial para todos los países (también corre solo)
npm run construir-gold                  # arma public/data/gold desde silver (también corre solo)
npm run calidad                         # avisos de calidad: series atrasadas, recortes, saltos (también corre solo)
npm run calidad:documento               # regenera docs/calidad-saltos.md: método de cada serie y avisos desde 2016 (también corre solo)
npm run modelos                         # estima los modelos con datos nuevos desde gold (--todas: todos; corre solo, en su propio flujo)
npm run catalogo:documento              # regenera docs/catalogo.md (también corre solo)
npm run lago:publicar                   # índice de la sección Lago de datos (también corre solo; necesita el historial de git)
npm run lago:cambios -- dipres          # qué cambió en cada versión guardada de una fuente
npm run lago:revisiones -- bcch pib_total # cada dato revisado; con --al YYYY-MM-DD, la serie como estaba ese día
ruff check python                       # lint de Python (configurado en pyproject.toml)
python -m pytest python/tests
```

## Mapa del código

- `src/app/`: `App.jsx` elige la vista según la URL (`routes.js`); hooks de ruta, tema y animaciones.
  Título, descripción y canónica de cada página en `pageMeta.js` (`useDocumentMeta`); una página nueva
  va también en `public/sitemap.xml` (la prueba `pageMeta.test.js` lo exige). `PARADAS` (en `routes.js`) es el orden
  del recorrido: de ahí salen el índice de la portada, "Sigue la línea" y los grupos de la barra de abajo (`GRUPOS`: Datos, Respaldo y Más).
- `src/app/linea/`: el marco del sitio. `Cielo.jsx` es el encabezado de todas las páginas (título, última cifra y la
  curva de su serie) y queda montado al navegar, para que la curva se transforme de una página a otra; `Linea.jsx` la dibuja
  en canvas; cálculos en `lineaView.js`; qué serie lleva cada página, en `series.js` (paquete `linea` de gold);
  `Recorrido.jsx`, la barra de abajo (cada grupo abre sus páginas); `Indice.jsx`, el índice de la portada (`PARADAS_DE_PORTADA`: sin el lago); `Enlace.jsx`, todo enlace interno.
- `src/data/gold/loadGold.js`: único cargador de `public/data/gold` (cada archivo una vez, en caché;
  null si falla): `loadPaquete` (las series de una sección en un solo archivo), `loadSeries` (una serie por
  archivo) y `loadGoldJson` (lo demás). Las series viajan compactas y las abre `compacto.js`, que también usa el chat.
  Qué trae cada paquete se define en `config/paquetes.yaml`.
- `src/features/overview/`: `indicators.js` (tarjetas y series de detalle), `IndicatorCard` y la vista de detalle en `detail/` (desgloses por
  indicador en `detail/breakdowns/`). Rango de fechas y variación en 12 meses (leída de gold) en
  `useIndicatorSeries`. Una ficha se abre también desde la URL (`/datos#ipc`, `useIndicadorEnUrl`):
  así la abre "Ver en el sitio" del asistente.
- `src/features/regional/`: `useRegionalView` (arma la vista con datos de gold: crecimiento, per cápita
  y ranking en `pib_per_capita.json`, empleo del país) + componentes de cada ficha.
- `src/features/datos/`: secciones de Datos (`datosSections.js`; la elegida va en la URL: `/datos#ied`). `sections.js` descarga el código y los datos de cada sección recién al abrirla; por eso
  cada componente importa la hoja de estilos que usa (lo revisa `cargaPorSeccion.test.js`).
- `src/features/mercados/`: tasas y mercados de Chile y EE.UU. (tasas, tasas reales e inflación,
  monedas y materias primas). Diferenciales y variaciones vienen de gold; curvas y paso a semanal en
  `mercadosView.js`.
- `src/features/proyecciones/`: proyecciones de crecimiento (EEE, IPoM y FMI). Cálculos en
  `projectionsView.js`; vistas "Por año" y "Revisiones".
- `src/features/ied/`: inversión extranjera directa: globo, barra y mapa de Chile o lista de sectores
  (`IedFlowChart`), hacia Chile o desde Chile. Datos y estado en `useIedView`; geometría pura en
  `iedLayout.js`; sectores (nombre corto e ícono) en `iedSectors.js`.
- `src/features/pib/`: composición del PIB (`usePibComposition`; inversión total, gasto de gobierno,
  pesos y variaciones vienen de gold).
- `src/features/fiscal/`: finanzas públicas (DIPRES). Monto, % del PIB y variación real vienen de
  gold; `fiscalView.js` arma árbol e historia; textos de cada partida en `fiscalNotes.js`.
- `src/features/comercio/`: comercio exterior de bienes. Lee `comercio_resumen.json` (fichas, árbol y totales) y pide
  `comercio_exterior.json`, más pesado, recién al elegir un producto. Todo viene calculado de gold; textos y filas en `comercioView.js`.
- `src/features/fuentes/`: sección Fuentes. Qué es cada fuente en `sourcesCatalog.js`; las fechas
  (último dato y `checked_at`, día en que se revisó la fuente) se leen de los JSON en `sourcesView.js`,
  que marca como atrasada una fuente con más de `maximo_dias_sin_revisar` días sin revisarse (de gold `fuentes.json`).
- `src/features/biblioteca/`: sección Biblioteca (`/datos#biblioteca`): una estantería por institución y un libro por
  documento, que se abre con su ficha, resumen y enlace (`#biblioteca/ipom-2026-12`). Lee `biblioteca.json`: una ficha nueva en
  `biblioteca/` aparece sola, y una institución nueva agrega su estantería. Cálculos en `bibliotecaView.js`.
- `src/features/lago/`: sección Lago de datos (`/datos#lago`): catálogo de las tablas bronze, silver y gold, con su
  fuente, descarga, versión de cada día y comparación entre versiones. Cada tabla y versión tiene su enlace
  (`#lago/silver/bcch/dolar@2026-12-15`). Lee `lago.json` y `lago_versiones.json` de gold (`python/publicar_lago.py`,
  textos en `config/lago.yaml`); los archivos de bronze y silver y las versiones pasadas se piden a GitHub.
  Al entrar, el mapa de temas (`LagoTemas`): un bloque por tema y un cuadrito por tabla; el elegido se abre en su lugar. El color dice la capa
  (`.capa-bronze`, `.capa-silver` y `.capa-gold` definen `--capa`; tonos en `variables.css`).
  Por tema (`#lago/tema/inflacion`, `LagoTema`): mapa de cómo se arma, todos los datos de cada capa juntos y qué es cada tabla.
  Temas, nombres de los grupos y descripción de cada columna en `config/lago.yaml`; relaciones y mapa en `mapa.js`; esquema en `esquema.js`.
  `tablas.js` convierte cada formato en tabla y compara; `excel.js` lee los Excel; `lagoView.js`, catálogo y enlaces.
  Una tabla nueva necesita fuente, nombre, descripción y tema (`test_publicar_lago.py` lo exige), y sus columnas, descripción (`esquema.test.js`).
- `src/features/semaforo/`: bloque "¿Cómo está la economía?" de la portada. Lee `semaforo.json` de gold
  (color, valor, regla, fundamento, plazo de atraso e historia) y le da formato en `semaforoView.js`;
  la franja de colores de la historia en `HistoriaFranja.jsx`.
- `src/features/laboratorio/`: laboratorio de series de tiempo (`/laboratorio#inflacion/elegir`, issue #56), para aprender. Un paso por
  componente (`PasoMirar`, `PasoElegir`), con textos en `lecciones.js` y cálculos en `laboratorioView.js`. Los modelos vienen estimados de gold
  `modelos/laboratorio/inflacion.json` (`python/modelos/laboratorio.py`): el navegador no calcula nada de eso.
- `cuadernos/`: los mismos pasos en Python, para abrir en Colab, con partes `# COMPLETAR`; las respuestas, en `cuadernos/soluciones/`.
  Cuaderno y solución son iguales salvo esas celdas, y `test_cuadernos.py` los corre: un cambio va en los dos.
- `src/features/chat/`: asistente de datos (aparece solo si `/api/chat` está activo): panel central con
  pasos en vivo y gráficos, cuadro en la portada, preguntas desde la curva, "¿Por qué se mueve así?" en las tarjetas y atajo Ctrl+K.
- `api/chat.js`: función de Vercel del chatbot; herramientas, instrucciones y ciclo con el modelo en
  `api/_lib/` (detalle en `docs/chatbot.md`). Usa OpenRouter (modelos gratuitos); la clave `OPENROUTER_API_KEY` va solo en Vercel. Las
  herramientas leen gold y no calculan nada que el sitio muestre: eso va en gold. `expediente.js` reúne los datos de la pregunta
  antes de llamar al modelo (indicadores, partes y contexto en `config/expedientes.yaml`, gold `expedientes.json`);
  `verificar.js` revisa que cada cifra de la respuesta esté en los datos.
- `src/shared/charts/`: base propia de todos los gráficos, en SVG. `Plot.jsx` mide el espacio y pone ejes, cursor,
  tooltip y teclado; `marks.jsx`, líneas, barras, puntos y rangos; `scales.js`, las marcas de los ejes; `Mini.jsx`, el minigráfico
  sin ejes; `trama.js`, la trama de puntos del sitio (también la usa la curva del encabezado). Estilo de todo gráfico: línea fina
  y recta entre datos, trama bajo la serie principal, sin degradados ni brillos; en mapas y franjas, la variable `--trama`.
- `src/shared/components/TrendChart.jsx`: gráfico de líneas en el tiempo (`detailed` agrega ejes).
- `src/shared/components/TreeTable.jsx`: tabla desplegable de un total y sus partes (finanzas públicas y comercio exterior).
- `src/shared/components/DataReveal.jsx`: efecto de carga de todas las secciones de Datos (`ascii-reveal`,
  estilo dither, copiado en `src/vendor/ascii-reveal/`; no se edita: ver su `ORIGEN.md`). Recibe `loading` y `replayOn` (lo que,
  al cambiar, vuelve a decodificar el contenido); `data-ascii="skip"` deja quietas las barras de botones.
- `e2e/`: pruebas con Chrome sobre el build: `secciones.test.js` abre cada página en escritorio y teléfono (una nueva entra sola desde `routes.js`)
  e `interaccion.test.js` usa los controles (chat simulado, mapa, períodos, CSV, tema).
- `src/styles/movimiento.css` y `src/shared/hooks/useSalida.js`: cómo se abre y se cierra todo (clases `aparece`, `desplegable`,
  `cuadro-flotante`; `useSalida` y `useCierre` dejan ver la salida antes de quitar algo). Toda ventana usa
  `src/shared/components/Ventana.jsx`. Algo nuevo que se abra usa esto, no una animación propia.
- `src/shared/hooks/useCapa.js`: lo que se abre encima de la página (ventanas, fichas, libros, asistente): "atrás" y Escape cierran solo
  lo de más arriba, el teclado no llega a lo de atrás y el foco vuelve. `Ventana.jsx` ya lo usa; lo que tiene su propia dirección
  (`#ipc`, `#biblioteca/...`) se abre y se cierra con `abrirEnUrl` y `cerrarEnUrl`.
- `src/shared/utils/`: funciones puras con pruebas (`*.test.js`).
- `src/styles/`: `global.css` importa lo que usan todas las páginas; cada sección y cada artículo del blog importa su hoja en
  su componente, con sus ajustes para celular al final. Variables de tema en `variables.css`.
- `python/lago/`: núcleo del lago (`bronze.py`: versiones y registro de cambios; `silver.py`; `revisiones.py`: registro de cada dato
  revisado en `data/revisiones/` y reconstrucción de versiones pasadas; rutas).
  `python/config.py` (lee `config/*.yaml`), `python/catalogo.py` (catálogo de series),
  `python/construir_gold.py`, `python/calculos.py` (todas las fórmulas de gold), `python/semaforo.py`
  (semáforo; umbrales en `config/semaforo.yaml`),
  `python/modelos/` (modelos de series de tiempo, ejercicio académico: por variable, modelos que
  compiten y se vuelven a especificar solos cada vez que corren, como el ARIMA automático, frente a
  referencias simples (`referencias.py`), con evaluación fuera de muestra (`evaluacion.py`);
  configuración en `config/modelos.yaml`; los estima `python/estimar_modelos.py` en su propio flujo,
  `modelos.yml`, aparte de la sincronización y solo si cambiaron los datos de la variable; salida en
  gold `modelos/<variable>.json`),
  `python/revisar_fuentes.py` (aviso de fuentes atrasadas), `python/calidad.py` (guardrails: gold bien
  formado, series atrasadas, recortes y saltos; issue "Avisos de datos"; umbrales en `config/calidad.yaml`),
  `python/saltos.py` (dato anormal: cada serie contra su propia historia; método por serie en
  `docs/calidad-saltos.md`, que escribe `python/documentar_saltos.py`), `python/documentar_catalogo.py`,
  `python/lago_cambios.py`, `python/lago_revisiones.py`, `python/publicar_lago.py` (índice de la sección Lago de datos).
- `python/`: `descargar_fuentes.py` (corre a la vez todos los importadores), `bcch_shared.py` (registro de series, desde
  `config/series/bcch.yaml`), `sync_bcch_data.py` (baja solo las series que el catálogo de la API marca como cambiadas), `import_dipres.py`,
  `import_ied_paises.py` (Excel de IED por país y sector), `import_proyecciones.py` (IPoM y FMI), `import_mercados_eeuu.py` (Tesoro, NY Fed y FRED), `import_banco_mundial.py` (indicadores de todos los países; cuáles, en `config/series/banco_mundial.yaml`; gold `mundo/`), `buscar_series.py` (busca códigos en el catálogo
  de la API), pruebas en `python/tests/`.
- `biblioteca/`: fichas de documentos (IPoM, DIPRES, CFA, INE): enlace y resumen por tema, con la página de cada idea; nunca el PDF.
  Formato y reglas en `biblioteca/README.md`; las lee y valida `python/biblioteca.py`. Gold:
  `biblioteca.json`; el chat las cita con `buscar_contexto` (`api/_lib/biblioteca.js`). Issue #54.
- `python/casen/`: microdatos de la CASEN (issue #79), fuera de la sincronización diaria. `extraer.py` (se corre
  a mano en un PC: recorta cada base a parquet; los parquet van al release `casen-data`, su manifiesto a
  `data/bronze/casen/`) e `indicadores.py` (Gini, índices 10/10, 20/20 y 10/40 y participación por decil a
  silver `casen/desigualdad.json`, validados contra las cifras oficiales de `config/casen.yaml`; lo corre el
  flujo `casen.yml`). Gold: `desigualdad.json`.

## Convenciones

- Componentes funcionales con hooks; lógica de datos en hooks o funciones puras, no en el JSX.
- Fechas como texto `YYYY-MM-DD` (`shared/utils/dates.js`); números con `formatNumber` (formato es-CL).
- Estilos en archivos CSS con variables de tema; evitar estilos en línea salvo valores dinámicos.
- Comentarios y textos de la interfaz en español.
