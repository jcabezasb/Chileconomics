# Laboratorio, etapa 1 (Mirar y Elegir): plan

> **Para quien lo ejecute:** SUB-SKILL: superpowers:subagent-driven-development o superpowers:executing-plans, tarea
> por tarea. Los pasos usan casillas (`- [ ]`).

**Objetivo:** publicar `/laboratorio` con los pasos 1 (Mirar) y 2 (Elegir) sobre la inflación, y sus dos cuadernos.

**Arquitectura:** Python calcula todo y escribe `gold/modelos/laboratorio/inflacion.json` en la corrida de
`estimar_modelos.py`. La página solo lo lee. Los cuadernos leen los mismos archivos publicados y comparan con ellos.

**Herramientas:** Python y statsmodels 0.15.0; React y los gráficos de `src/shared/charts/`; Jupyter abierto en Colab.

**Diseño:** `docs/superpowers/specs/2026-12-31-laboratorio-series-de-tiempo-design.md`

## Reglas para todas las tareas

- Ningún cálculo de modelos en el navegador. Rezagos, pruebas y umbrales van en `config/modelos.yaml`.
- Página pública, en el grupo "Más", fuera del índice de la portada. La `nota` del archivo de gold, siempre visible.
- Nada inventado: si falta un dato o un modelo no convergió, se dice.
- Textos en español simple. Estilos con variables de tema y un ajuste para celular al final de la hoja.
- Ljung-Box a 24 rezagos con `model_df = p + q`, sobre los residuos sin los 12 primeros; pasa si p > 0,05.
- Prueba primero: cada tarea parte por una prueba que falla.

## Lo que más puede fallar

1. El modelo elegido no convergió: se dice en palabras; no queda un gráfico vacío. (Tarea 4)
2. Falta el archivo del laboratorio: estado vacío, y los enlaces a los cuadernos siguen. (Tarea 2)
3. La dirección trae un paso que no existe (`#inflacion/otro`): se abre el paso 1. (Tarea 2)
4. Al cambiar de paso con una respuesta abierta, la del paso nuevo parte oculta. (Tarea 4)
5. El laboratorio falla al estimar: el archivo anterior se conserva, `modelos/inflacion.json` se publica igual y la
   corrida queda en rojo. (Tarea 1)

## Archivos

| Archivo | Qué hace |
|---|---|
| `python/modelos/laboratorio.py` (nuevo) | arma el contenido del laboratorio de una variable |
| `config/modelos.yaml`, `python/modelos/__init__.py`, `python/estimar_modelos.py`, `python/calidad.py`, `config/lago.yaml` | configurarlo, escribirlo, revisarlo y describirlo |
| `src/features/laboratorio/LaboratorioSection.jsx` | marco: pasos, nota y paso elegido |
| `src/features/laboratorio/{PasoMirar,PasoElegir,Correlograma,Pregunta}.jsx` | cada paso y sus piezas |
| `src/features/laboratorio/laboratorioView.js` | funciones puras |
| `src/features/laboratorio/lecciones.js` | textos, preguntas, respuestas y cuaderno de cada paso |
| `src/styles/laboratorio.css` | estilos |
| `cuadernos/01-mirar.ipynb`, `cuadernos/02-elegir.ipynb`, `cuadernos/soluciones/` | cuadernos |
| `python/tests/test_laboratorio.py`, `python/tests/test_cuadernos.py` | pruebas |

---

### Tarea 1: el archivo de gold

**Entrega** `laboratorio.armar(variable, anual, mensual) -> dict`, donde `anual` y `mensual` son lo que devuelve
`leer_serie`. Escribe `modelos/laboratorio/<id>.json`:

```
{ id, nombre, nota, muestra, huella_datos, significancia,
  series: { anual | mensual: { unidad, datos: [{date, value}], acf: [r1..r24], pacf: [r1..r24], banda,
                               kpss: {estadistico, p_valor, estacionaria}, adf: {...}, por_mes: [enero..diciembre] } },
  candidatos: [ { orden: [p,d,q], convergio: false } |
                { orden, convergio: true, parametros, aic, bic, acf: [r1..r24], banda,
                  ljung_box: {rezagos, p_valor, pasa},
                  pronostico: [{date, horizonte, value, bandas}] } ],
  elegidos: { aic: [p,d,q], bic: [p,d,q] } }
```

`banda` es 1,96/√n; `por_mes`, el promedio de cada mes del año. En `config/modelos.yaml`, dentro de la inflación:

```yaml
  laboratorio:
    serie_mensual: inflacion_mensual
    modelo: arima_automatico      # de aquí salen la grilla, el criterio y la prueba
    rezagos: 24
    residuos_iniciales: 12        # el filtro parte sin historia: sus primeros errores no se revisan
    significancia: 0.05
```

- [ ] Pruebas en `test_laboratorio.py`, con grilla de 2×2 y series simuladas: hay 9 candidatos; las autocorrelaciones
  tienen 24 valores y no incluyen el rezago 0; un AR(1) simulado pasa Ljung-Box con orden (1,0,0) y falla con (0,0,0);
  `elegidos.aic` coincide con el orden que elige `arima.especificar`; con `max_iteraciones: 1` queda al menos un
  `convergio: false` sin pronóstico; una serie con efecto en diciembre lo muestra en `por_mes[11]`.
- [ ] Pruebas en `test_modelos.py`: `main()` escribe los dos archivos; si se borra el del laboratorio,
  `--pendientes` nombra la variable; si `laboratorio.armar` lanza `ValueError`, `main()` devuelve 1, conserva el
  archivo anterior del laboratorio y publica `inflacion.json`; una variable sin bloque `laboratorio` no escribe nada; se
  borra el archivo de laboratorio de una variable retirada.
- [ ] Prueba en `test_calidad.py`: `revisar_modelos` acepta un laboratorio bien formado y avisa si un candidato que
  convergió tiene menos pronósticos que el horizonte mayor.
- [ ] Correrlas y ver que fallan; implementar; correrlas y ver que pasan.
- [ ] Describir `gold/modelos/laboratorio/inflacion` en `config/lago.yaml` (tabla, tema `inflacion` y columnas).
- [ ] Generar el archivo con `python python/estimar_modelos.py` y comprobar: 49 candidatos, todos convergen,
  ninguno pasa Ljung-Box, `elegidos.aic` = [6,0,6], `elegidos.bic` = [4,0,3] o [6,0,6], y menos de 60 kB comprimido.
- [ ] `ruff check python`, `python -m pytest python/tests`, commit.

### Tarea 2: la página

**Entrega** `pasoDesdeHash(hash) -> 'mirar' | 'elegir'` en `laboratorioView.js`, `LECCIONES[paso]` con
`{ nombre, idea, pregunta, respuesta, cuaderno }` y `<Pregunta pregunta respuesta />`, con la respuesta oculta.

- [ ] Pruebas: `pasoDesdeHash('#inflacion/elegir')` es `'elegir'`; con `''`, `'#inflacion'` y `'#inflacion/otro'` es
  `'mirar'`. En `routes.test.js`, `/laboratorio` está en "Más" y no en la portada.
- [ ] Agregar la ruta en `routes.js`, `pageMeta.js`, `sitemap.xml`, `App.jsx` (carga diferida) y `series.js`
  (`laboratorio: INFLACION`). El paso cambia con `cambiarEnUrl`.
- [ ] Sin archivo: `SinDatos` y los enlaces a los cuadernos.
- [ ] `npm run lint`, `npm test`, commit.

### Tarea 3: paso 1, Mirar

**Entrega** `<Correlograma valores banda label />`, barras por rezago con la banda de ±`banda` y los rezagos 12 y 24
rotulados.

- [ ] Prueba de `fueraDeBanda(valores, banda) -> number[]`: con `[0.5, 0.05, -0.3]` y `0.1` da `[1, 3]`.
- [ ] Botones "Anual" y "Mensual" que cambian juntos la serie, la ACF, la PACF, el promedio por mes y las pruebas KPSS y
  ADF, estas últimas con su resultado en palabras y qué supone cada una.
- [ ] Pregunta: "¿Por qué la autocorrelación de la inflación anual baja tan lento?". Respuesta: dos meses seguidos
  comparten 11 de los 12 meses que suman.
- [ ] `npm run lint`, `npm test`, commit.

### Tarea 4: paso 2, Elegir

**Entrega** `candidato(datos, p, q)` y `comparacion(datos, p, q)`, que devuelve la posición del modelo por AIC y por BIC
entre los que convergieron.

- [ ] Pruebas: `candidato` devuelve el de esos rezagos; `comparacion` pone primero al de menor AIC, y da `null` si el
  modelo no convergió.
- [ ] Dos controles, p y q de 0 a 6, que parten en (1,0) para que el modelo publicado sea un hallazgo. Botones "El de
  menor AIC" y "El de menor BIC".
- [ ] Mostrar el pronóstico con sus bandas junto a los últimos 36 meses, el correlograma de los residuos, AIC, BIC, número de
  parámetros y si pasa Ljung-Box. Sin convergencia, la frase "Este modelo no se pudo estimar" en lugar de los gráficos.
- [ ] Pregunta: "¿Le creerías al modelo de menor AIC?". Respuesta: ajusta mejor que los demás, pero sus residuos aún
  tienen autocorrelación; ningún par (p, q) la elimina, lo que apunta a la variable y no a los rezagos.
- [ ] En `e2e/interaccion.test.js`: cambiar p y q cambia el pronóstico; la respuesta parte oculta, se abre y vuelve a estar
  oculta al cambiar de paso; un candidato con `convergio: false` simulado muestra la frase. A 360 px nada se desborda.
- [ ] `npm run lint`, `npm test`, `npm run build`, `npm run test:navegador`, commit.

### Tarea 5: los cuadernos

- [ ] `01-mirar.ipynb`: cargar la serie, graficarla, calcular ACF, PACF, KPSS y ADF, y promediar por mes. Ejercicio abierto con
  el desempleo.
- [ ] `02-elegir.ipynb`: estimar un ARIMA, armar la grilla con un ciclo, elegir por AIC y BIC, revisar residuos y pronosticar.
  Ejercicio abierto con el IMACEC.
- [ ] Cada uno: primera celda con `%pip install -q statsmodels==0.15.0`, datos desde
  `https://chileconomics.cl/data/gold/` (o la carpeta de `CHILECONOMICS_DATOS`), partes marcadas `# COMPLETAR` y, tras
  cada una, una comparación con el laboratorio (tolerancia 0,01) que dice "Coincide" o en qué difiere.
- [ ] `test_cuadernos.py`: corre las celdas de cada solución, sin las que parten con `%`, con los datos del repositorio, y
  exige que ninguna comparación falle; revisa que cada cuaderno y su solución tengan las mismas celdas salvo las de
  `# COMPLETAR`, y que `statsmodels` tenga la versión de `requirements-modelos.txt`. Agregar `matplotlib` a
  `requirements-dev.txt`.
- [ ] Enlaces desde cada paso: `https://colab.research.google.com/github/jcabezasb/Chileconomics/blob/main/cuadernos/...`.
- [ ] Agregar la sección a `AGENTS.md` y el archivo a `docs/arquitectura.md`. Todas las comprobaciones, commit y PR.
- [ ] Revisar en el navegador ambos pasos, en escritorio y a 360 px, en claro y oscuro. Colab no se puede probar desde
  aquí: el dueño abre un cuaderno después del merge.
