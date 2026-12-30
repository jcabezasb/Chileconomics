# Chileconomics

Dashboard macroeconómico de Chile con datos oficiales del Banco Central: actividad (IMACEC),
precios (IPC), tipo de cambio, cobre, empleo, composición del PIB y análisis regional.

Sitio: https://chileconomics.cl

## Cómo funciona (en una frase)

Scripts de Python descargan todos los días las series del Banco Central, el informe de la DIPRES
(finanzas públicas), la IED por país, las proyecciones del IPoM y del FMI y los mercados de EE.UU., y
los pasan por un lago de datos de tres capas: **bronze** (copia exacta de cada fuente, con versiones),
**silver** (datos limpios y catálogo) y **gold** (`public/data/gold/`, lo que lee el sitio). El sitio
(React) lee gold y dibuja todo en el navegador. No hay base de datos; lo único que corre en un
servidor es el asistente de datos (`api/chat.js`, una función de Vercel que responde preguntas con
los datos de gold; ver `docs/chatbot.md`). La sección *Fuentes* de la página Datos dice de dónde viene
cada dato y cuándo se revisó.

## Instalación

Requisitos: Node 24 (ver `.nvmrc`) y Python 3.12 (ver `.python-version`).

```bash
npm install
python -m venv .venv
source .venv/bin/activate   # en cada terminal nueva; en Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
cp .env.example .env   # y completar BCCH_USER / BCCH_PASSWORD (el resto es opcional)
```

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Sitio local en http://localhost:5173 (se actualiza al guardar) |
| `npm run build` | Build de producción en `dist/` |
| `npm run preview` | Sirve el build de producción localmente |
| `npm run lint` | Revisa el código (estilo y errores comunes) |
| `npm test` | Pruebas del frontend (Vitest) |
| `npm run test:navegador` | Abre cada página del build en Chrome y revisa que se vea bien (requiere `npm run build` y Chrome instalado) |
| `npm run sync-data` | Descarga todas las fuentes a la vez (requiere `.env` y el entorno de Python activo) |
| `npm run import-dipres` | Descarga e importa el informe más reciente de la DIPRES (también corre solo en cada sincronización) |
| `npm run import-ied-paises` | Importa la IED por país y sector (Excel del Banco Central) |
| `npm run import-proyecciones` | Importa las proyecciones del IPoM y del FMI |
| `npm run import-mercados-eeuu` | Importa tasas y mercados de EE.UU. (Tesoro, NY Fed y FRED) |
| `npm run import-banco-mundial` | Importa los indicadores del Banco Mundial para todos los países |
| `npm run construir-gold` | Arma `public/data/gold/` (lo que lee el sitio) desde silver |
| `npm run calidad` | Avisos de calidad: series atrasadas, datos perdidos, saltos raros y gold mal formado |
| `npm run calidad:documento` | Regenera `docs/calidad-saltos.md` (cómo se revisa cada serie en busca de saltos) |
| `npm run modelos` | Estima los modelos de series de tiempo con datos nuevos (requiere `pip install -r requirements-modelos.txt`) |
| `npm run lago:publicar` | Rehace el índice de la sección *Lago de datos*: catálogo de tablas y días en que cambió cada una |
| `npm run lago:cambios -- dipres` | Muestra qué cambió en cada versión guardada de una fuente (bronze) |
| `npm run lago:revisiones -- bcch pib_total` | Cada dato revisado de una serie; con `--al YYYY-MM-DD`, la serie como estaba ese día |
| `npm run catalogo:documento` | Regenera `docs/catalogo.md` (el catálogo en tablas, para revisarlo) |
| `python -m pytest python/tests` | Pruebas de Python (con el entorno activado) |
| `ruff check python` | Lint de Python |

## Estructura

```
src/
  app/          Shell del sitio: rutas, tema, navegación
  data/         Claves de las series y carga de gold (lo único que lee el sitio)
  features/     Una carpeta por sección (overview, regional, pib, blog, ...)
  shared/       Gráficos, componentes y funciones reutilizables
  vendor/       Código de terceros copiado tal cual, con su licencia (el efecto de carga)
  styles/       CSS: global.css (todas las páginas) y una hoja por sección
config/         Configuración en YAML: fuentes, series, partidas de la DIPRES y semáforo (ver config/README.md)
python/         Sincronización e importadores de cada fuente, catálogo y construcción de gold
data/           Lago de datos: bronze (copias exactas) y silver (limpieza y catálogo); no se publica
public/data/gold/  Lo que lee el sitio, generado por python/construir_gold.py (no editar a mano)
e2e/            Prueba que abre cada página en un navegador
docs/           Diagramas, arquitectura y flujo de trabajo
```

## Documentación

- [docs/diagramas.md](docs/diagramas.md): los planos del sistema: qué corre dónde, qué pasa si algo falla y qué descarga cada sección.
- [docs/arquitectura.md](docs/arquitectura.md): cómo está armado el código y por qué.
- [docs/flujo-de-trabajo.md](docs/flujo-de-trabajo.md): ramas, CI/CD, vistas previas y cómo publicar.
- [AGENTS.md](AGENTS.md): reglas y mapa del código para agentes de IA (Claude, Codex, Cursor, Copilot, Gemini).

## Licencia

Chileconomics es libre y abierto:

- **Código:** [GNU AGPL-3.0](LICENSE). Puedes usarlo, modificarlo y redistribuirlo. Si publicas una versión
  modificada (incluso como sitio web), debes liberar su código con la misma licencia.
- **Contenido** (indicadores calculados, registro de revisiones, textos y documentación):
  [CC BY 4.0](LICENSE-CONTENIDO.md). Puedes reutilizarlo citando a Chileconomics.
- **Datos originales:** pertenecen a sus fuentes (Banco Central de Chile, DIPRES, FMI y otras) y se rigen por sus
  propios términos.
- **El nombre "Chileconomics"** no se licencia: un proyecto derivado debe usar otro nombre.

