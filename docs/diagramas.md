# Diagramas

Los planos del sistema. Cada uno responde una pregunta y nombra los archivos reales. El detalle y las decisiones
están en [arquitectura.md](arquitectura.md); el asistente, en [chatbot.md](chatbot.md).

Convenciones: `──►` lleva datos, `╌╌►` da una orden o un aviso, `[n]` remite a la nota bajo el diagrama.

## 1. Contexto: qué corre dónde

```text
        FUENTES                      GITHUB                              VERCEL                 PERSONA
┌──────────────────────┐   ┌───────────────────────────┐   ┌───────────────────────────┐   ┌─────────────┐
│ Banco Central   API  │   │ Actions                   │   │ CDN                       │   │ Navegador   │
│ BCCh (IED)      xlsx │   │  data-sync   7 veces/día  │   │  dist/       React + CSS  │──►│  React 19   │
│ BCCh (IPoM)     xlsx │──►│  modelos     tras el sync │   │  data/gold/  JSON         │──►│  SVG propio │
│ FMI (WEO)       SDMX │   │  casen       a mano       │   │                           │   │             │
│ DIPRES          xlsx │   │  ci          PR y main    │   ├───────────────────────────┤   │             │
│ Tesoro, FRED    csv  │   ├───────────────────────────┤   │ Función                   │   │             │
│ NY Fed          API  │   │ Repositorio (main)        │──►│  api/chat.js              │◄─►│  asistente  │
│ Banco Mundial   API  │   │  código + lago de datos   │   │    │           │          │   │             │
└──────────────────────┘   └───────────────────────────┘   └────┼───────────┼──────────┘   └─────────────┘
                                                                ▼           ▼
                                                           OpenRouter     Redis
                                                            (modelo)   (cupo, registro)
```

No hay base de datos: el estado del sistema es el repositorio. Cada dato publicado corresponde a un commit, y volver
atrás es volver a un commit. Redis solo guarda el cupo diario y 30 días de registro del asistente.

## 2. Sincronización: qué pasa si algo falla

`.github/workflows/data-sync.yml`, de arriba hacia abajo. A la derecha, el efecto de una falla en cada paso.

```text
 PASO                                                        SI FALLA
 descargar_fuentes.py ── seis procesos en paralelo
 │
 ├─ sync_bcch_data.py          catálogo ► solo lo cambiado   se detiene todo; el sitio no cambia
 ├─ import_dipres.py ─────────┐
 ├─ import_ied_paises.py      │
 ├─ import_proyecciones.py    ├─ opcionales                  se conserva lo anterior de esa fuente + aviso
 ├─ import_mercados_eeuu.py   │
 ├─ import_banco_mundial.py ──┘
 ▼
 construir_gold.py             silver ► gold                 sin commit
 documentar_catalogo.py        docs/catalogo.md              sin commit
 ▼
 calidad.py ─┬─ error          gold mal formado              sin commit
             └─ avisos ╌╌► issue "Avisos de datos"           se publica igual
 ▼
 documentar_saltos.py          docs/calidad-saltos.md        queda el documento anterior
 ▼
 commit de los datos           si cambiaron
 publicar_lago.py              índice de /datos#lago         queda el índice anterior + aviso
 commit del índice             si cambió
 ▼
 git ────────┬─ sin cambios    fin, sin publicación
             └─ con cambios    rebase ► índice ► push        hasta 3 intentos
 ▼                                      ╌╌► Vercel publica
 revisar_fuentes.py            ¿alguna lleva > 3 días?       corrida en rojo ╌╌► correo de GitHub
 ▼
 modelos.yml                   ¿cambió la huella?            queda el pronóstico anterior
```

La regla de fondo: **un dato viejo es aceptable; un dato malo o a medias, no**. Por eso toda falla deja el sitio como
estaba, y el aviso llega por un canal aparte.

## 3. Lago de datos: qué garantiza cada capa

```text
           BRONZE                        SILVER                          GOLD
           data/bronze                   data/silver                     public/data/gold
         ┌─────────────────────┐       ┌─────────────────────┐        ┌──────────────────────────────┐
 fuente  │ respuesta exacta,   │       │ serie               │        │ series/<clave>.json      [1] │
 ──────► │ byte por byte       │──────►│ {clave, datos}      │───────►│ paquetes/<sección>.json  [2] │──► sitio
         │                     │       │                     │        │ tablas: fiscal, IED,         │
         │ registro.jsonl:     │       │ tabla larga         │        │   proyecciones, semáforo ... │──► asistente
         │ qué cambió y cuándo │       │ {clave, columnas,   │        │ catalogo.json, fuentes.json  │
         └─────────────────────┘       │  registros}         │        └──────┬───────────────▲───────┘
                                       └──────────┬──────────┘               │               │
                                                  │                          ▼               │
                                                  ▼                   ┌──────────────────────┴───────┐
                                       ┌─────────────────────┐        │ estimar_modelos.py           │
                                       │ data/revisiones     │        │ modelos/<variable>.json      │
                                       │ cada dato corregido │        └──────────────────────────────┘
                                       └─────────────────────┘

 escribe   lago/bronze.py                lago/silver.py                  construir_gold.py
 garantiza se puede repetir todo         una sola forma de leer          el sitio no calcula nada
 cálculo   ninguno                       limpieza                        calculos.py, semaforo.py
```

- **[1]** La serie completa, en formato compacto. La usan el asistente, los modelos y los desgloses del detalle.
- **[2]** Las series que muestra una sección, recortadas a lo que muestra. Se definen en `config/paquetes.yaml`.

## 4. Configuración: qué archivo gobierna qué

```text
 config/                        LO LEE                                 GOBIERNA
 ├─ fuentes.yaml             ►  importadores, revisar_fuentes.py       direcciones, esperas, tolerancias
 ├─ series/bcch.yaml         ►  bcch_shared.py, catalogo.py            ~450 series: código, frecuencia, textos
 ├─ series/mercados_eeuu.yaml►  import_mercados_eeuu.py, catalogo.py   curva del Tesoro, Fed, FRED
 ├─ series/banco_mundial.yaml►  import_banco_mundial.py, catalogo.py   indicadores de todos los países
 ├─ series/tablas.yaml       ►  catalogo.py                            textos de las tablas (IED, proyecciones)
 ├─ dipres.yaml              ►  import_dipres.py                       filas y árbol del Excel fiscal
 ├─ paquetes.yaml            ►  construir_gold.py                      qué descarga cada sección
 ├─ expedientes.yaml         ►  construir_gold.py                      datos que el asistente reúne por indicador
 ├─ lago.yaml                ►  publicar_lago.py                       fuente, origen, tema y textos de cada tabla
 ├─ semaforo.yaml            ►  semaforo.py                            umbrales de cada color
 ├─ calidad.yaml             ►  calidad.py, semaforo.py                atraso, recortes y saltos tolerados
 ├─ modelos.yaml             ►  modelos/                               modelos que compiten y su muestra
 ├─ casen.yaml               ►  casen/                                 variables y cifras oficiales de control
 └─ biblioteca.yaml          ►  biblioteca.py                          temas y tipos de documento
```

`python/tests/test_config.py` valida los archivos: un código repetido o un campo que falta se detecta en el CI, no en
la sincronización.

## 5. Navegador: qué se descarga y cuándo

```text
 index.html
 └─ main.jsx ► App.jsx ── routes.js: URL ► vista
    │
    ├─ todas          Cielo (curva), Recorrido ────────────────► paquetes/linea
    ├─ /              Portada: semáforo e índice ──────────────► gold/semaforo.json
    ├─ /blog/<slug>   artículo (código y estilos propios)
    └─ /datos#<sección>
       └─ sections.js ── al abrir una sección pide, a la vez:
                         ├─ su código   import()
                         ├─ su CSS      lo importa el componente
                         └─ sus datos   loadGold.js

 SECCIÓN         CÁLCULO DE LA VISTA         DATOS (public/data/gold)
 indicadores     overview/indicators.js      paquetes/indicadores      + series/<clave> al abrir una ficha
 mercados        mercadosView.js             paquetes/mercados
 proyecciones    projectionsView.js          paquetes/proyecciones     + proyecciones.json
 regiones        useRegionalView.js          paquetes/regiones         + region_<id>, pib_per_capita.json
 ied             iedLayout.js                paquetes/ied              + ied_paises.json
 pib             usePibComposition.js        paquetes/pib
 comercio        comercioView.js             comercio_resumen.json     + comercio_exterior.json al elegir un producto
 fiscal          fiscalView.js               finanzas_publicas.json
 fuentes         sourcesView.js              fuentes.json
 biblioteca      bibliotecaView.js           biblioteca.json, paquetes/linea
 lago            lagoView.js, mapa.js        lago.json, lago_versiones.json + cada tabla, desde GitHub al abrirla

 loadGold.js     un pedido por archivo, compartido entre secciones
                 falla ► null ► estado vacío (nunca un dato de relleno) ► se reintenta al volver
 compacto.js     {desde, paso, valores} ► [{date, value}]     lo comparten el sitio y api/chat.js
```

## 6. Gráficos: una sola base

```text
 TrendChart   MercadosCharts   PibComparison   FiscalHistory   IedLines   Projections (año, revisión)
     │              │                │               │             │                │
     └──────────────┴────────────────┴───────┬───────┴─────────────┴────────────────┘
                                             ▼
                      ┌────────────────────────────────────────────┐
                      │ Plot.jsx                                   │
                      │   mide el espacio     ResizeObserver       │
                      │   ejes y grilla    ◄─ scales.js            │
                      │   cursor y tooltip    mouse, dedo, teclado │
                      │   children(area)   ◄─ marks.jsx            │
                      └────────────────────────────────────────────┘
                        area = { x(), y(), unit, width, height }

 Aparte, con geometría propia: IedFlowChart (cintas), GlobeCanvas (canvas) y MacroMap (mapa).
```

Un gráfico nuevo define sus dominios y dibuja sus marcas; la medición, los ejes y la accesibilidad ya vienen.

## 7. Asistente: el código reúne y calcula, el modelo explica

```text
 Navegador            api/chat.js              conversar.js            herramientas.js      OpenRouter
     │  POST mensajes      │                        │                        │                  │
     ├────────────────────►│ IP: 5 por hora         │                        │                  │
     │                     │ formato y largo        │                        │                  │
     │                     │ cupo: 50 al día [1]    │                        │                  │
     │                     │ expediente [2]         │                        │                  │
     │                     ├───────────────────────►│  mensajes + expediente + herramientas     │
     │                     │                        ├──────────────────────────────────────────►│
     │                     │                        │◄──────────────────────────────────────────┤
     │  {tipo: paso}       │                        │  si falta un dato: "usa variacion(dolar)" │
     │◄────────────────────┼────────────────────────┤                        │                  │
     │                     │                        ├───────────────────────►│ lee gold         │
     │                     │                        │◄───────────────────────┤ y responde       │
     │                     │                        │                        │                  │
     │                     │                        │  ... hasta 3 vueltas; la última, sin herramientas
     │                     │                        │                        │                  │
     │                     │◄───────────────────────┤ revisa cifras y citas, arma gráficos      │
     │  {tipo: fin}        │                        │                        │                  │
     │◄────────────────────┤                        │                        │                  │
     │                     ├──► Redis: registro, 30 días                     │                  │
```

- **[1]** El cupo se descuenta al final de las revisiones, para no gastarlo en pedidos que igual se rechazan. Si Redis no
  responde, el asistente no atiende: prefiere no contestar a gastar sin control.
- **[2]** Los datos que la pregunta necesita, ya calculados (`expediente.js`, gold `expedientes.json`). Con eso, casi
  siempre basta una llamada al modelo.

## 8. Entrega: del cambio a producción

```text
 rama ──► Pull Request ─┬─ CI: frontend    lint ► Vitest ► build ► e2e en Chrome ─┐
                        ├─ CI: datos       gold ► calidad ► ruff ► pytest         ├─► aprueba el dueño ─► main
                        ├─ Vercel          vista previa                           │                        │
                        └─ CodeRabbit      revisión                             ──┘                        │
                                                                                                           ▼
 data-sync, modelos, casen ── commit de datos (sin PR; calidad.py antes, CI diario) ────────────► chileconomics.cl
```

| Red de seguridad | Qué atrapa | Dónde |
|---|---|---|
| Contrato de datos | una clave que el sitio usa y gold no tiene | `src/data/dataContract.test.js` |
| Estilos por sección | un componente sin la hoja que necesita | `src/styles/cargaPorSeccion.test.js` |
| Navegador | gráficos en blanco, desbordes, saltos, errores de consola | `e2e/secciones.test.js` |
| Navegación | "atrás", foco y teclado en lo que se abre encima de la página | `e2e/historial.test.js` |
| Configuración | códigos repetidos, textos o frecuencias que faltan | `python/tests/test_config.py` |
| Flujos | un flujo que nombra una ruta que ya no existe | `python/tests/test_flujos.py` |
| Calidad | gold mal formado, series atrasadas, recortes, saltos | `python/calidad.py` |
