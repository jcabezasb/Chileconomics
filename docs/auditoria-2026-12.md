# Auditoría del repositorio (diciembre 2026)

Revisión completa de la infraestructura, el lago de datos, el frontend, el asistente y la
documentación, con lo que se arregló y lo que queda pendiente. Cada hallazgo dice en qué PR se resolvió.

## Resumen

El repositorio está en buen estado: el lago de datos (bronze, silver, gold) es determinístico
(reconstruirlo desde bronze no cambia ni un byte), las fórmulas están en un solo lugar con pruebas,
el CI corre lint, pruebas de JS y Python y build, y la documentación es abundante. Los problemas
principales eran de **orden y operación**:

1. **Configuración repartida en el código.** Direcciones de fuentes, tiempos de espera, tolerancias,
   umbrales del semáforo, códigos de series y textos del catálogo estaban como constantes en diez
   archivos de Python, y cada serie del Banco Central se describía en dos lugares distintos.
2. **La sincronización corre tarde y una sola vez al día.** El cron `0 0 * * *` (medianoche UTC) arranca
   en la práctica entre 7 y 19 horas tarde (GitHub posterga los horarios "en punto"): en diciembre
   corrió a las 07:35, 10:51, 14:04 y 19:15 UTC. Un dato publicado en la mañana podía tardar más de un
   día en llegar al sitio.
3. **Faltaban avisos sobre los datos mismos.** Había un aviso si una fuente no se podía consultar,
   pero no si una serie dejaba de actualizarse (por ejemplo, una serie que el Banco Central descontinúa),
   si llegaba recortada, si un valor saltaba de forma imposible o si una revisión cambiaba media historia.
4. **SEO roto.** `/robots.txt` y `/sitemap.xml` no existen: el sitio responde con la página HTML
   (código 200), así que los buscadores reciben HTML donde esperan texto. Además todas las páginas
   tenían el mismo título y no había metadatos para compartir en redes.

## Hallazgos y PRs

### PR 1 — Configuración en YAML (`config/`)

| Hallazgo | Arreglo |
|---|---|
| URL, timeouts, reintentos y tolerancias como constantes en cada importador (con dos `User-Agent` distintos y `timeout=120` repetido seis veces) | `config/fuentes.yaml`, leído con `python/config.py` (valores comunes + los de cada fuente) |
| Cada serie del Banco Central se describía dos veces: código en `bcch_shared.py` y textos en `catalogo.py` (una prueba revisaba que calzaran) | `config/series/bcch.yaml`: código, frecuencia y textos en la misma entrada; regionales, IED y EEE con plantillas |
| Textos del catálogo de EE.UU. y de las tablas dentro del código | `config/series/mercados_eeuu.yaml` y `config/series/tablas.yaml` |
| Filas del Excel de la DIPRES en el código, con una excepción escondida (`"cobre bruto"` también acepta "codelco") | `config/dipres.yaml`, con la excepción como campo explícito (`tambien_si_contiene`) |
| Umbrales del semáforo, que son decisión de un economista, dentro de `semaforo.py` | `config/semaforo.yaml` |
| `.env.example` solo traía las variables del Banco Central; las del chat (OpenRouter, Redis, tope diario) estaban solo en un comentario de `api/chat.js` | `.env.example` con todas las variables, para qué sirve cada una y dónde se configuran en producción |
| Código muerto: `normalize_dataframe` y `parse_float` (de cuando se usaba `bcchapi`) | Eliminado |
| Un error al editar la configuración se descubriría recién en la sincronización | `python/tests/test_config.py` valida cada YAML en el CI (campos, frecuencias, códigos como texto, semáforo coherente) |

Verificación: después del cambio, rehacer silver desde bronze y gold desde silver da exactamente los
mismos archivos (sin diferencias en `git status`), y las constantes leídas del YAML son iguales a las
anteriores.

### PR 2 — Guardrails y avisos de datos

| Hallazgo | Arreglo |
|---|---|
| Solo se avisaba si una *fuente* no se podía consultar, no si una *serie* dejaba de traer datos nuevos | Revisión de frescura por serie según su frecuencia (diaria, mensual, trimestral, anual), con plazos en `config/calidad.yaml` |
| Una respuesta recortada (menos historia que antes) o con saltos imposibles se publicaba igual | Revisiones de recortes, saltos y revisiones masivas usando el registro de revisiones |
| Gold no se validaba antes del commit | Validación de forma de gold (fechas ordenadas y sin repetir, sin NaN) antes de publicar: si falla, no hay commit |
| Los avisos quedaban enterrados en el registro de Actions | `public/data/gold/calidad.json`, resumen en la página de la corrida y un *issue* "Avisos de datos" que se actualiza solo (y se cierra cuando todo está bien) |

### PR 3 — Infraestructura (workflows, CI y dependencias)

| Hallazgo | Arreglo |
|---|---|
| Sincronización una vez al día, en un horario que GitHub posterga horas | Varias corridas al día en minutos "no redondos" (el repositorio es público: los minutos de Actions son gratis) |
| Workflows sin `timeout-minutes` (un paso colgado consume hasta 6 horas) | Límite de tiempo en cada job |
| Sin lint de Python | `ruff` en el CI, configurado en `pyproject.toml` (junto con pytest) |
| Dependencias sin actualizaciones automáticas; `npm audit` con avisos en dependencias de producción (lodash, d3-color) | Dependabot (npm, pip, Actions) agrupado por semana; `npm audit fix` sin cambios mayores y override de `d3-color`: 0 avisos en producción. Quedan 11 en herramientas de desarrollo (Vite, Vitest, ESLint), que no llegan al sitio publicado y requieren cambios mayores (ver pendientes) |
| `bcchapi`, `pandas` y `numpy` instalados en cada corrida solo para `check_connection.py`, que repite lo que hace `buscar_series.py` | Eliminados: instalaciones más rápidas |
| Versión de Python distinta en README (3.10+) y CI (3.12) | `.python-version` y README alineados |

### PR 4 — Frontend y documentación

| Hallazgo | Arreglo |
|---|---|
| Siete copias de la misma lógica "descargar un JSON de gold una vez y guardarlo", cada una con su manejo de errores | Un solo cargador, `src/data/gold/loadGold.js`, con pruebas |
| El umbral de "fuente atrasada" (3 días) estaba copiado en Python y en JavaScript | El sitio lo lee de `fuentes.json` de gold, que sale de `config/fuentes.yaml` |
| Nombres de los meses repetidos en diez archivos | `MONTHS_SHORT` y `MONTHS_LONG` en `shared/utils/dates.js` |
| `docs/arquitectura.md` dice que el chat usa "un modelo de Claude" (usa OpenRouter); README sin los comandos de los importadores | Documentación al día |

### PR 5 — SEO

| Hallazgo | Arreglo |
|---|---|
| `/robots.txt` y `/sitemap.xml` devuelven la página HTML (el rewrite de `vercel.json` manda todo a `index.html`): Google lee un robots.txt inválido y Search Console marca el sitemap con error | `public/robots.txt` y `public/sitemap.xml` (Vercel sirve los archivos de `public/` antes de aplicar los rewrites); una prueba revisa que el sitemap calce con las páginas del sitio |
| Todas las páginas con el mismo título y descripción | Título, descripción y dirección canónica propios por página (`src/app/pageMeta.js` y `useDocumentMeta`) |
| Cualquier dirección inventada (`/xyz`) muestra la portada con código 200: el buscador la puede indexar como copia | Esas direcciones llevan `noindex` y canónica a la portada |
| Sin `canonical`, Open Graph ni tarjeta para redes sociales en `index.html`: al compartir el link no sale imagen ni descripción | Título, descripción, Open Graph e imagen `public/og-image.png` (captura de la portada, 1200×630) en `index.html`; la canónica la pone cada página, porque el mismo `index.html` se entrega en todas las rutas |

## Lo que se dejó como está, a propósito

- **Indicadores de gold en `construir_gold.py`, no en YAML.** Cada indicador es una fórmula (código con
  pruebas); moverlo a YAML separaría el texto de su cálculo.
- **Constantes de la interfaz en el frontend** (alturas, rangos de fechas, colores): están con nombre
  propio junto al componente que las usa, que es la práctica recomendada en React. YAML es para lo
  operativo (fuentes, series, umbrales).
- **Límites del chat** (preguntas por hora, largo de los mensajes): constantes con nombre en
  `api/_lib/`; el tope diario y los modelos ya se cambian por variables de entorno.

## Actualización de librerías (después de la auditoría)

Se revisaron y aplicaron todos los PRs de Dependabot, uno por uno, comparando el sitio antes y
después (capturas pixel a pixel, tooltips, mapa, detalle de indicadores, chat):

- Python: requests, PyYAML, python-dotenv, openpyxl, pytest y ruff a sus versiones actuales.
- GitHub Actions: checkout, setup-python, setup-node y artifacts a sus versiones actuales.
- Herramientas: Vite 8, Vitest 5, plugin de React 6 y ESLint 9 (configuración en `eslint.config.js`).
  ESLint 10 queda fuera hasta que `eslint-plugin-react` lo admita (regla en `.github/dependabot.yml`).
- Sitio: React 19, Recharts 3, react-simple-maps 5 (con `MapRegion.jsx` para los estilos al pasar el
  mouse), lucide-react 1 (seis íconos con nombre nuevo), métricas de Vercel 2 y redis 6 (cupo del chat).

## Pendientes sugeridos (no incluidos)

- Mostrar los avisos de `calidad.json` en la sección Fuentes del sitio.
- Fijar versiones exactas de Python (`requirements.lock` con `pip-compile`) si alguna actualización
  llega a romper la sincronización.
- Prerenderizar las páginas principales para que los buscadores vean contenido sin ejecutar JavaScript.
