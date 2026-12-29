# Biblioteca

Fichas de documentos que explican **por qué** se mueve la economía. Los datos del sitio dicen qué pasó;
estas fichas dicen qué razones da cada informe, y en qué página. Plan completo en el issue #54.

## Reglas

- **No se guardan los PDF ni su texto completo**: solo el enlace oficial y un resumen propio.
- **Cada idea lleva su página.** Sin página no entra (lo revisa una prueba).
- **Nada sin fuente**: la ficha resume lo que dice el documento, sin opiniones ni explicaciones agregadas.
- **Las cifras son las de ese momento.** El dato vigente sale siempre de los datos del sitio, no de la ficha.
- Las fichas las prepara la IA leyendo el documento y **las aprueba el dueño en un PR**.

## En el sitio

La sección Biblioteca (`/datos#biblioteca`) muestra cada ficha como un libro, en la estantería de su `institucion`. Una
ficha nueva aparece sola; una institución que no estaba agrega su estantería (escribirla siempre igual). El resumen del
libro es la **primera idea de cada tema**: conviene que sea la más importante.

## Formato

Un archivo Markdown por documento, con nombre `<documento>-<año>-<mes>.md` (parte con una letra; solo
minúsculas sin tilde, números y guiones: es el código con que lo cita el chat). Arriba, los datos del documento:

| Campo | Qué es |
|---|---|
| `titulo`, `institucion` | Como aparecen en el documento |
| `nombre_corto` | Cómo se cita en el chat ("IPoM diciembre 2026") |
| `fecha` | Día de publicación (`AAAA-MM-DD`) |
| `cierre` | Opcional: hasta qué día llegan los datos que usó el documento. Si tiene varios cierres, no se pone |
| `enlace` | Página oficial del documento |
| `enlace_pdf` | Opcional: PDF oficial, sin `#` (el sitio y el chat le agregan la página), solo si se abre en el navegador. Si el sitio obliga a descargarlo (como el del CFA), no se pone y las citas llevan a `enlace` |
| `copia_leida` | Opcional: si no se pudo leer el PDF oficial, de dónde salió la copia con que se hizo la ficha |
| `tipo` | Uno de los de `config/biblioteca.yaml` |
| `paginas` | Cuántas páginas tiene el PDF |
| `desfase_pdf` | Cuánto se suma a la página impresa para llegar a la página del PDF |
| `series` | Claves del catálogo (`docs/catalogo.md`) que el documento ayuda a explicar |

Después, una sección por tema (`## Inflación`; los temas están en `config/biblioteca.yaml`) con una idea por
punto. Cada punto termina con la **página impresa**: `(p. 4)`, `(p. 4, 18)` o `(p. 45-46)`.

Las fichas las lee y las revisa `python/biblioteca.py`; las pruebas, en `python/tests/test_biblioteca.py`.
`python/construir_gold.py` las publica en `public/data/gold/biblioteca.json`, que es lo que leen el chat y la sección Biblioteca del sitio: después de
cambiar una ficha, correr `npm run construir-gold`.
