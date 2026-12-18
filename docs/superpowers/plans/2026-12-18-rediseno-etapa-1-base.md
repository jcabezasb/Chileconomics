# Rediseño sobrio, etapa 1 (base): plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cambiar la base visual de todo el sitio a la dirección C (grises neutros y un solo neón
menta, Geist y Geist Mono, esquinas casi rectas): tokens, tipografía, controles compartidos, el marco
de Datos y la navegación, en oscuro, claro y móvil.

**Architecture:** Casi todo el sitio lee variables CSS de `src/styles/variables.css`. Se reescriben
esas variables con los tokens nuevos y se dejan los nombres antiguos como alias de los nuevos, para
que lo que aún no se migra (gráficos y secciones, etapas 2 y 3) siga funcionando con la paleta nueva.
Una prueba de Vitest lee los CSS y fija los tokens. También vigila que los archivos ya migrados no
tengan colores fijos ni píldoras; esa lista crece en cada etapa.

**Tech Stack:** CSS con variables, Vite, React, Vitest (prueba en Node que lee archivos), Playwright
(capturas).

**Spec:** `docs/superpowers/specs/2026-12-18-rediseno-sobrio-design.md`

## Global Constraints

- Tokens oscuro: fondo `#08090a`, superficie `#0e1011`, superficie activa `#1a1d1f`, línea
  `#1f2326`, línea fuerte `#33393d`, texto `#ececec`, texto secundario `#85898d`, acento `#3dffb0`,
  texto sobre acento `#06120d`, sube `#3dffb0`, baja `#ff6b6b`, semáforo `#3dffb0` / `#f2c14e` /
  `#ff6b6b`, series `#3dffb0`, `#e6e6e6`, `#7d8286`, `#4d5357`, `#2a2e31`.
- Tokens claro: fondo `#fafafa`, superficie `#ffffff`, superficie activa `#f0f0f0`, línea `#e6e6e6`,
  línea fuerte `#cfcfcf`, texto `#0a0a0a`, texto secundario `#6b6b6b`, acento `#00a86b`, texto de
  acento `#00875a`, texto sobre acento `#ffffff`, sube `#00875a`, baja `#d64545`, semáforo `#00875a`
  / `#b58100` / `#d64545`, series `#00a86b`, `#0a0a0a`, `#8c8c8c`, `#bdbdbd`, `#e0e0e0`.
- Fuentes: Geist (300, 400, 500, 600) y Geist Mono (400, 500) desde Google Fonts; sin Source Sans 3.
- Radios: `--radius-sm: 3px`, `--radius: 4px`, `--radius-lg: 6px`. Píldoras (999 px) solo en el
  interruptor de tema.
- Sin sombras en tarjetas ni controles; sin brillos (`--map-glow-filter`, `--map-hover-filter` y
  `drop-shadow` quedan en `none`).
- Cifras: `font-variant-numeric: tabular-nums`. Etiquetas chicas: Geist Mono, mayúsculas, 10 a 11 px,
  espaciado 0,08 a 0,1 em.
- Solo presentación: no cambian datos, rutas, textos ni comportamiento.
- Comentarios en español (AGENTS.md).

## Review Focus

1. Visitante sin tema guardado y con el sistema en oscuro: el primer pintado (antes de que React fije
   `data-theme`) debe ser el mismo oscuro nuevo. Lo fija la prueba "el bloque prefers-color-scheme
   repite el tema oscuro" (Task 1).
2. Componentes que todavía usan nombres antiguos (`--chart-neon`, `--map-fill-hover`, `--growth-pos`,
   `--trend-up-neon`…) deben tomar la paleta nueva y no quedar sin color. Lo fija la prueba "los
   alias antiguos existen y apuntan a tokens nuevos" (Task 1).
3. Modo claro: el texto en color de acento debe leerse sobre blanco (usa `--accent-text`, no
   `--accent`). Lo fijan la prueba de valores (Task 1) y la revisión de contraste (Task 4).
4. Navegación con teclado: el foco de pestañas, controles segmentados y botones debe verse con el
   acento. Se revisa en las capturas con foco (Task 4).
5. Móvil: el menú de Datos sigue desplazándose con su degradado de borde (`mask-image` con `#000`, que
   la prueba permite) y la barra inferior no tapa contenido. Se revisa en las capturas de iPhone
   (Task 4).

---

### Task 0: Issue del rediseño

- [ ] **Step 1: Crear el issue** "Rediseño visual sobrio (monocromo con un neón)" en
  `jcabezasb/chileconomics` con `gh api repos/jcabezasb/chileconomics/issues -f title=... -f body=...`.
  El cuerpo lleva el porqué, un enlace al spec en la rama, las cuatro etapas del spec como lista de
  tareas y el pie de Claude Code. Anotar el número para los commits y el PR.

### Task 1: Tokens, alias y tipografía

**Files:**
- Modify: `src/styles/variables.css` (se reescribe completo)
- Modify: `index.html` (fuentes y `theme-color` `#08090a`)
- Modify: `src/styles/base.css` (cuerpo y títulos)
- Test: `src/styles/estilos.test.js` (nuevo)

**Interfaces:**
- Produces: los tokens `--bg-primary`, `--bg-card`, `--bg-chip`, `--border`, `--border-strong`,
  `--text-primary`, `--text-secondary`, `--accent`, `--accent-text`, `--text-on-accent`,
  `--trend-up`, `--trend-down`, `--semaforo-verde`, `--semaforo-amarillo`, `--semaforo-rojo`,
  `--serie-1` a `--serie-5` (por tema), y en `:root` `--font-sans`, `--font-mono`, `--radius-sm`,
  `--radius`, `--radius-lg`. También la prueba con la lista `MIGRADOS`, que las tareas siguientes
  amplían.
- Alias que deben quedar en `:root` (se resuelven con el tema activo): `--accent` es token propio;
  `--color-accent`, `--chart-neon`, `--map-fill-hover` y `--map-fill-selected` apuntan a
  `var(--accent)`; `--chart-neon-soft` a `color-mix(in srgb, var(--accent) 14%, transparent)`;
  `--growth-pos` a `var(--trend-up)`, `--growth-neg` a `var(--trend-down)` y sus `-soft` (35 %) y
  `-fade` (6 %) con `color-mix`; `--trend-up-neon` y `--trend-down-neon` a `--trend-up` y
  `--trend-down`; `--trend-neutral` y `--text-muted` a `var(--text-secondary)`; `--map-fill` a
  `var(--bg-chip)`; `--map-stroke` a `var(--bg-card)`; `--bg-hover` a
  `color-mix(in srgb, var(--text-primary) 5%, transparent)`; `--font-display` a `var(--font-sans)`;
  `--map-glow-filter`, `--map-hover-filter`, `--shadow-sm` y `--shadow-md` a `none`; `--shadow-lg` a
  una sombra suave solo para modales; `--chart-fill-opacity: 0.08`. Se mantienen `--spacing-*`.

- [ ] **Step 1: Escribir la prueba que falla** en `src/styles/estilos.test.js`. Lee los archivos con
  `readFileSync(new URL('./variables.css', import.meta.url))` y `new URL('../../index.html', ...)`.
  El helper `bloque(css, selector)` devuelve el texto entre la llave que sigue al selector y su llave
  de cierre, y `valor(bloque, nombre)` devuelve el valor recortado de `--nombre:`. Casos:
  - `define los tokens en cada tema`: para `[data-theme="dark"]` y `[data-theme="light"]`, cada token
    por tema de la lista Produces existe.
  - `usa los valores del spec`: oscuro `--accent` `#3dffb0`, `--bg-primary` `#08090a`; claro
    `--accent` `#00a86b`, `--accent-text` `#00875a`, `--bg-primary` `#fafafa`, `--serie-2` `#0a0a0a`.
  - `el bloque prefers-color-scheme repite el tema oscuro`: el `:root` dentro de
    `@media (prefers-color-scheme: dark)` tiene los mismos tokens y valores que `[data-theme="dark"]`.
  - `los alias antiguos existen y apuntan a tokens nuevos`: en `:root`, cada alias de la lista de
    Interfaces existe y su valor contiene `var(--` (o es `none`, o es un número, en el caso de
    `--chart-fill-opacity`).
  - `fuentes y radios`: `--font-sans` empieza con `'Geist'`, `--font-mono` con `'Geist Mono'`;
    `--radius-sm` `3px`, `--radius` `4px`, `--radius-lg` `6px`.
  - `index.html carga Geist y Geist Mono y no Source Sans`: contiene `family=Geist:` y
    `family=Geist+Mono:`, y no contiene `Source+Sans`.
  - `archivos migrados sin colores fijos ni píldoras`: para cada archivo de
    `const MIGRADOS = ['base.css']`, sin comentarios (`/* … */`) y sin líneas con `mask-image`, no hay
    coincidencias de `/#[0-9a-f]{3,8}\b|rgba?\(/i`; y toda línea con `999px` termina en el comentario
    `/* píldora permitida */`.
- [ ] **Step 2: Correr y ver que falla:** `npx vitest run src/styles/estilos.test.js`. Esperado:
  FAIL en tokens, valores, fuentes e index.html.
- [ ] **Step 3: Reescribir `variables.css`** con este orden: `:root` (fuentes, radios, espaciado,
  alias y tema claro por defecto), `@media (prefers-color-scheme: dark) { :root { …oscuro… } }`,
  `[data-theme="dark"]` y `[data-theme="light"]`. Los valores son los de Global Constraints. Agregar
  `--font-mono` y la clase utilitaria no va aquí: el estilo de números va en `base.css`.
- [ ] **Step 4: `index.html`:** reemplazar la hoja de Source Sans por
  `https://fonts.googleapis.com/css2?family=Geist:wght@300;400;500;600&family=Geist+Mono:wght@400;500&display=swap`
  y poner `theme-color` en `#08090a`.
- [ ] **Step 5: `base.css`:** el cuerpo con `font-family: var(--font-sans)`, `font-feature-settings`
  sin cambios y `letter-spacing: -0.005em`; títulos `h1` a `h6` en peso 500 con `letter-spacing:
  -0.015em`; `table, .num` con `font-variant-numeric: tabular-nums`; `::selection` con el acento al
  25 %; `:focus-visible` global con `outline: 2px solid var(--accent); outline-offset: 2px`.
- [ ] **Step 6: Correr y ver que pasa:** `npx vitest run src/styles/estilos.test.js`. Esperado: PASS.
- [ ] **Step 7: Commit:** `git add src/styles/variables.css src/styles/base.css src/styles/estilos.test.js index.html`
  y el commit "Rediseño etapa 1: tokens, alias y tipografía Geist (#N)".

### Task 2: Controles compartidos

**Files:**
- Modify: `src/styles/controls.css`, `src/styles/common.css`
- Test: `src/styles/estilos.test.js` (agregar `'controls.css'` y `'common.css'` a `MIGRADOS`)

**Interfaces:**
- Consumes: tokens y radios de la Task 1.
- Produces: el aspecto de `.detail-segmented` / `.detail-segment` (control segmentado),
  `.detail-icon-btn` y `.period-select`, que usan Mercados, Proyecciones, IED, Fiscal, Fuentes, la
  ficha y las tablas.

- [ ] **Step 1: Ampliar `MIGRADOS`** con los dos archivos. Correr la prueba y ver que falla en
  `controls.css` (rgba del hover y píldoras).
- [ ] **Step 2: `controls.css`:** el grupo segmentado rectangular (`border-radius: var(--radius-sm)`,
  `padding: 0`, `gap: 0`, `background: transparent`) y cada segmento separado por
  `border-right: 1px solid var(--border)` (el último sin él), con `border-radius: 0` y fuente
  `500 0.72rem var(--font-mono)`. El activo con `background: var(--bg-chip)`, texto principal y sin
  sombra. En `.detail-icon-btn`, `border-radius: var(--radius-sm)` y hover solo con
  `border-color: var(--border-strong)` y el texto principal. El foco usa `var(--accent)`. En móvil se
  quita el `border-radius: 20px`.
- [ ] **Step 3: `common.css`:** `.period-select` con `border-radius: var(--radius-sm)`, la fuente
  mono y el foco con el acento.
- [ ] **Step 4: Correr la prueba y ver que pasa:** `npx vitest run src/styles/estilos.test.js`.
- [ ] **Step 5: Commit** "Rediseño etapa 1: controles segmentados y botones (#N)".

### Task 3: Marco de Datos, navegación e interruptor de tema

**Files:**
- Modify: `src/styles/shell.css`, `src/styles/shell-responsive.css` y, en `src/styles/responsive.css`,
  solo las reglas de navegación (`.top-nav*`) y del menú de Datos
- Test: `src/styles/estilos.test.js` (agregar `'shell.css'` y `'shell-responsive.css'` a `MIGRADOS`)

**Interfaces:**
- Consumes: tokens de la Task 1.
- Produces: el encabezado de Datos, el menú de secciones, el panel, la navegación (barra flotante en
  escritorio, barra inferior en móvil) y el interruptor de tema.

- [ ] **Step 1: Ampliar `MIGRADOS`** y ver que la prueba falla en `shell.css`.
- [ ] **Step 2: Encabezado de Datos (`.data-header`, `.data-title`):** se quita el título gigante
  espaciado. Queda en Geist 500, alrededor de 1,75 rem, con `letter-spacing: -0.02em` y en
  mayúscula/minúscula según el texto actual (no se cambia el texto, solo su `text-transform` a
  `none`), alineado a la izquierda con el ancho del panel.
- [ ] **Step 3: Menú de Datos (`.datos-menu*`):** pestañas de texto sin borde ni fondo, con una línea
  de 1 px `var(--border)` de ancho completo bajo la pista. El activo va con texto principal y
  `box-shadow: inset 0 -2px 0 var(--accent)` (no `border`, para no mover el alto), y los íconos con
  el color del texto. Se mantiene el `mask-image` del desplazamiento en móvil.
- [ ] **Step 4: Panel (`.datos-panel`):** `border-radius: var(--radius)`, borde `var(--border)`, sin
  sombra.
- [ ] **Step 5: Navegación (`.top-nav*`):** barra con `border-radius: var(--radius)`, fondo
  `var(--bg-card)` al 85 % con `backdrop-filter`, enlaces en Geist 500 sin píldora, y el activo con
  el texto principal y una línea de acento abajo. En móvil, la barra inferior usa el mismo lenguaje:
  el ícono activo va con `var(--accent-text)` en claro y `var(--accent)` en oscuro. Para eso, el CSS
  usa `--accent-text`, que en oscuro se define igual al acento: agregar `--accent-text: #3dffb0` al
  tema oscuro en `variables.css` y su caso a la prueba de valores.
- [ ] **Step 6: Interruptor de tema (`.theme-toggle*`):** pista y perilla con
  `var(--border-strong)`, perilla activa `var(--accent)`, y las dos líneas `999px` marcadas con
  `/* píldora permitida */`.
- [ ] **Step 7: Portada en `shell.css`** (`.hero-*`, `.landing-ribbon*`): solo lo necesario para pasar
  la prueba, sin rediseñarla (eso es la etapa 4). El `#0b1220` del degradado pasa a
  `var(--bg-primary)`, y las sombras `rgba` se quitan.
- [ ] **Step 8: Correr la prueba y ver que pasa:** `npx vitest run src/styles/estilos.test.js`.
- [ ] **Step 9: Commit** "Rediseño etapa 1: marco de Datos y navegación (#N)".

### Task 4: Verificación y PR

**Files:**
- Ninguno del sitio. Las capturas van a la carpeta temporal de la sesión.

- [ ] **Step 1: Chequeos:** `npm run lint`, `npm test` y `npm run build`. Esperado: sin avisos, todas
  las pruebas en verde y la build lista.
- [ ] **Step 2: Capturas después:** `npx vite preview` y el mismo guion de Playwright del recorrido
  inicial (15 vistas en oscuro y claro, más la portada desplazada e iPhone 13 en Indicadores y
  Regiones). Además, una captura con foco de teclado: Tab hasta el menú de Datos y hasta un control
  segmentado de Mercados.
- [ ] **Step 3: Revisar a ojo contra el antes**, vista por vista: que no haya texto ilegible, controles
  sin borde visible ni elementos que hayan perdido su color por una variable sin alias. Hay que
  revisar en especial: la ficha de IPC, los gráficos de Mercados (usan `--mk-*`, aún sin migrar), el
  mapa de Regiones, el globo de IED y el semáforo. Lo que se vea roto por un alias faltante se
  corrige aquí. Lo que solo se vea "viejo" (colores propios de gráficos o secciones) queda anotado
  para las etapas 2 y 3.
- [ ] **Step 4: Contraste:** calcular con un guion corto (fórmula WCAG) el contraste de
  `--text-primary` y `--text-secondary` sobre `--bg-primary` y `--bg-card`, y de `--accent-text`
  sobre `--bg-card`, en ambos temas. Esperado: 4,5:1 o más en todos los casos.
- [ ] **Step 5: Push y PR** de `claude/epic-ramanujan-vczf7a` hacia `main` con
  `gh api repos/jcabezasb/chileconomics/pulls`. El PR lleva la plantilla del repositorio si existe,
  "Etapa 1 de #N", las capturas antes y después más relevantes descritas en texto, lo que queda para
  las etapas 2 a 4 y el pie de Claude Code. Después, revisar la vista previa de Vercel y los
  comentarios de CodeRabbit, y preguntarle al dueño si se vigila el PR.
