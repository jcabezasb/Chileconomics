# Rediseño visual: monocromo con un neón

Fecha: 2026-12-18 · Estado: propuesto, pendiente de aprobación del dueño.

## Por qué

El sitio ganó muchas funciones, pero el diseño se volvió muy colorido y poco serio. Cada parte trae
su propio color: pestañas cian, líneas moradas con brillo, un color por gráfico en Regiones, el PIB
con cinco colores saturados, botones de la portada con tintes distintos y el semáforo con bordes de
color. A eso se suman las formas (píldoras en todas partes y esquinas de 3 a 20 px sin regla) y una
sola tipografía (Source Sans 3) con mayúsculas espaciadas.

El dueño quiere que el sitio transmita **sobriedad, futuro, tecnología y estilo**. Le gusta el neón,
pero no como está ahora.

## Dirección elegida (C)

El dueño eligió la dirección C entre tres maquetas (A Grafito con IBM Plex, B Editorial con serif, C
Monocromo + un neón con Geist). La maqueta de referencia es `direcciones.html`, que se entregó en la
conversación.

- **Color:** todo en escala de grises neutros (sin el azul marino actual) y **un solo acento neón
  menta**. El acento aparece solo en lo que importa: la serie principal de un gráfico, la pestaña o
  el botón activo, la acción principal y lo que sube.
- **Tipografía:** Geist para textos y Geist Mono para etiquetas, fechas, ejes y cifras de tablas. Las
  cifras grandes van en Geist liviana (300).
- **Formas:** esquinas casi rectas, líneas finas de 1 px y nada de sombras ni brillos, salvo un
  brillo sutil en la línea principal en modo oscuro.

## Metas

1. Una sola fuente de verdad visual: variables en `src/styles/variables.css` para colores,
   tipografía, radios y paleta de gráficos. Ningún color fijo en componentes ni en CSS de secciones.
2. Todas las vistas con el mismo lenguaje: portada, semáforo, las 8 secciones de Datos, la ficha de
   detalle con sus desgloses, blog, artículo, videos, contacto, en desarrollo, chat, navegación y
   móvil.
3. Modo oscuro y modo claro igual de cuidados.
4. La legibilidad de los datos es igual o mejor que hoy: el contraste del texto cumple AA y las cifras
   usan números tabulares.

## Lo que no se hace

- No cambian datos, cálculos, rutas ni comportamiento. Es solo presentación (CSS, colores en JS y
  tipografía).
- No se rehace la estructura de las páginas ni se agregan funciones. Si una sección necesita
  reacomodo para verse bien, se anota como issue aparte.
- No se cambian el favicon ni las imágenes para redes sociales (pueden ir en un issue aparte).
- No se quita el efecto de carga `DataReveal` (ascii/dither), que calza con la dirección.

## Señales de fracaso, aunque técnicamente funcione

- Que vuelvan a aparecer más de un color "de marca" por pantalla.
- Que los gráficos con varias series no se puedan distinguir (por ejemplo, Chile vs EE.UU. o ingresos
  vs gastos) por quedar todo gris.
- Que el modo claro quede deslavado o el acento menta no se lea sobre blanco (en claro se usa un
  verde más oscuro).
- Que el semáforo pierda su significado: verde, amarillo y rojo deben seguir distinguiéndose.

## Decisiones de diseño

### Tokens (variables CSS)

| Token | Oscuro | Claro |
|---|---|---|
| fondo (`--bg-primary`) | `#08090a` | `#fafafa` |
| superficie (`--bg-card`) | `#0e1011` | `#ffffff` |
| superficie activa (`--bg-chip`) | `#1a1d1f` | `#f0f0f0` |
| línea (`--border`) | `#1f2326` | `#e6e6e6` |
| línea fuerte (`--border-strong`) | `#33393d` | `#cfcfcf` |
| texto (`--text-primary`) | `#ececec` | `#0a0a0a` |
| texto secundario (`--text-secondary`) | `#85898d` | `#6b6b6b` |
| acento (`--accent`) | `#3dffb0` | `#00a86b` |
| texto sobre acento (`--text-on-accent`) | `#06120d` | `#ffffff` |
| sube (`--trend-up`) | `#3dffb0` | `#007a52` |
| baja (`--trend-down`) | `#ff6b6b` | `#c93c3c` |
| semáforo verde / amarillo / rojo | `#3dffb0` / `#f2c14e` / `#ff6b6b` | `#007a52` / `#8f6600` / `#c93c3c` |

- En modo claro, `#00a86b` sobre blanco no alcanza el contraste AA (4,5:1) para texto chico. Se usa en
  líneas, rellenos y botones; el texto en color de acento usa `#007a52` (5,15:1), y los textos de baja
  y de semáforo ámbar y rojo se oscurecieron por la misma razón (`#c93c3c`, `#8f6600`).
- **Paleta de gráficos** `--serie-1` a `--serie-5`: acento, texto casi blanco o negro, y tres grises
  escalonados. Oscuro: `#3dffb0`, `#e6e6e6`, `#7d8286`, `#4d5357`, `#2a2e31`. Claro: `#00a86b`,
  `#0a0a0a`, `#8c8c8c`, `#bdbdbd`, `#e0e0e0`.
- **Regla para comparar dos series** (Chile vs EE.UU., ingresos vs gastos, EEE vs IPoM): serie 1
  (acento) contra serie 2 (neutra fuerte). Lo "efectivo" o histórico va en gris (serie 3).
- **Regiones:** todos los gráficos de la ficha regional con el acento, no un color por gráfico. El
  mapa usa grises, y la región seleccionada o en hover va con el acento.
- **Hombres y mujeres** (población): serie 1 y serie 2, no azul y rosado.
- **IED (globo y flujos):** grises, con el acento para lo seleccionado. Las barras "no asignados"
  mantienen el rayado, en gris.
- Las variables actuales que ya usan los componentes (`--chart-neon`, `--map-*`, `--mk-*`,
  `--proj-*`, `--ied-series-*`, `--growth-*`, `--semaforo-amarillo`) se mantienen como **alias** de
  los tokens nuevos durante la migración y se eliminan al final, cuando nada las use. Así cada etapa
  queda publicable sola.

### Tipografía

- Se cargan Geist (300, 400, 500, 600) y Geist Mono (400, 500) desde Google Fonts, en
  `index.html`, en lugar de Source Sans 3.
- `--font-sans: 'Geist'`, `--font-mono: 'Geist Mono'`, con `font-variant-numeric: tabular-nums` en
  tablas y cifras.
- Etiquetas pequeñas y encabezados de tabla: Geist Mono, mayúsculas, 10 a 11 px, espaciado 0,08 a
  0,1 em.
- Marca "CHILECONOMICS": Geist Mono 500 con espaciado amplio. Los títulos de página ("DATOS") dejan de
  ser letras gigantes espaciadas y pasan a una línea de marca más un título en Geist.
- Las cifras destacadas (tarjetas, semáforo, ficha) van en Geist 300, grandes y con letra apretada
  (−0,02 em).

### Formas

- Radios: `--radius-sm: 3px` (botones, controles), `--radius: 4px` (tarjetas), `--radius-lg: 6px`
  (modales). Se acaban las píldoras de 999 px, salvo el interruptor de tema y los puntos de leyenda.
- Pestañas de sección (menú de Datos y subpestañas): texto con una línea de 2 px del acento debajo
  del activo, sobre una línea fina del ancho completo.
- Rangos de fecha (1A, 2A, 5A, Todo) y opciones (Tasas, Tasas reales…): control segmentado
  rectangular, con el activo sobre la superficie activa y sin borde de color.
- Botones: secundario con borde fino y primario relleno con el acento. Un solo primario por vista
  como máximo.
- Sin sombras en tarjetas (se usan líneas de 1 px). Los modales mantienen una sombra suave solo para
  separarse del fondo.
- Brillo: solo en la línea principal de los gráficos en modo oscuro (`drop-shadow` sutil). Se quitan
  los demás brillos (mapa, barras, textos).

### Semáforo

Tarjetas neutras: un punto cuadrado pequeño del color y la palabra de estado en mono del mismo color.
Se quita el borde superior de color y el fondo teñido de la etiqueta.

### Portada

Fondo liso y marca centrada en el nuevo estilo. Los botones de sección quedan iguales entre sí, con
borde fino y sin tintes; el hover se marca con el acento. `LandingRibbons` pasa al acento o a gris.

## Enfoques considerados

1. **Por etapas, primero los tokens (elegido).** Primero las variables, la tipografía y las formas
   base: como casi todo el sitio lee variables, cambia de golpe y de forma coherente. Después se
   corrigen los colores fijos de los gráficos en JS y, al final, se pule sección por sección. Cada
   etapa es un PR publicable y el sitio nunca queda a medio camino feo por mucho tiempo.
2. **Un solo PR grande.** Es más rápido de describir, pero imposible de revisar bien (unas 7.700
   líneas de CSS) y va contra la regla de un PR por etapa.
3. **Reescribir los estilos desde cero.** Es lo más limpio a largo plazo, pero arriesga romper
   vistas que hoy funcionan, por un beneficio que no pidió el dueño.

## Etapas (un PR cada una, bajo un issue nuevo "Rediseño visual sobrio")

1. **Base:** tokens nuevos en `variables.css` con alias de los antiguos, fuentes Geist, radios, el
   cuerpo y la tipografía general, botones, controles segmentados y pestañas (`controls.css`,
   `common.css`, `base.css`, `shell.css`). Navegación inferior y móvil.
2. **Gráficos:** `TrendChart` (línea principal con el acento y su brillo), la paleta `--serie-*`, y
   reemplazar los colores fijos en JS (`pibColors.js`, desgloses de la ficha, regiones, población,
   fiscal, blog) por variables. Mapa e IED.
3. **Secciones de Datos:** pasada visual por Indicadores y ficha, Mercados, Proyecciones, Regiones,
   IED, PIB, Fiscal y Fuentes.
4. **Portada, semáforo, blog, artículo, videos, contacto, en desarrollo y chat;** limpieza de alias y
   variables sin uso.

## Verificación de cada etapa

- `npm run lint`, `npm test` y `npm run build`.
- Capturas con Playwright de todas las vistas tocadas en oscuro, claro y móvil (iPhone), antes y
  después, revisadas a ojo, más la vista previa de Vercel.
- Contraste AA de texto principal y secundario sobre fondo y superficie en ambos temas.
- Una búsqueda de colores fijos (`#xxxxxx` y `rgb(`) fuera de `variables.css` que baje etapa a etapa y
  llegue a cero en los componentes.

## Lo que queda a criterio de quien lo construya

- Los valores exactos de espaciado y tamaños de letra por componente, siguiendo la maqueta.
- Cómo se ve el hover y el foco de cada control (siempre visible con teclado, con el acento).
- Si un gráfico con más de cinco series necesita más tonos: grises intermedios, nunca un segundo
  color de marca.
- Llamadas del agente (no las decidió el dueño): mantener los nombres de variables antiguos como
  alias; el brillo solo en modo oscuro; el amarillo del semáforo como único color fuera de la escala
  verde, gris y rojo.
- Llamadas del agente en la etapa 2 (gráficos):
  - Un gráfico con una sola serie usa el acento, aunque antes tuviera un color propio (cada moneda,
    cada actividad del PIB regional, una partida fiscal sola).
  - Las líneas de la IED (hasta seis) usan solo tres tonos (acento, neutro fuerte y gris medio) y
    repiten esos tonos en trazo discontinuo de la cuarta a la sexta: los grises más claros no se ven
    sobre la tarjeta oscura.
  - El quinto componente del PIB (importaciones) va en un gris intermedio entre la serie 2 y la 3,
    por la misma razón.
  - El texto que nombra una serie (promedio, tooltip) usa `colorDeTexto`: el acento pasa a
    `--accent-text` y los grises claros a `--text-secondary`, para cumplir 4,5:1.
  - El brillo de la línea queda solo en la primera serie de cada gráfico (antes estaba en todas).
