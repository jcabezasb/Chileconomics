# Laboratorio de series de tiempo: diseño

Fecha: 31 de diciembre de 2026. Issue #56 (adelanta la etapa 5 y parte de la 3). Estado: aprobado el 31 de diciembre
de 2026, con la bitácora guardada solo en el navegador.

## Para qué

El dueño del sitio quiere aprender series de tiempo y pronóstico, y mejorar practicando. La sección es
principalmente para él. No busca mostrar un pronóstico a las visitas ni competir con los oficiales.

**Funciona si**, al terminar las lecciones de la inflación, puede tomar una serie que no conoce, elegir y estimar un
modelo en Python, revisar si está bien y decir cuánto confiar en su pronóstico, sin ayuda.

**Fracasa si** termina siendo una vitrina de gráficos que se miran una vez, aunque todo funcione.

## Qué se decidió

- **Del dueño:** laboratorio en el sitio **y** cuadernos de Python, uno por lección, con partes que completa él.
- **Del dueño:** la bitácora se guarda solo en el navegador, con botones para descargar y cargar una copia. Es privada
  y simple, pero no se comparte entre el teléfono y el computador, y se pierde si se borran los datos del navegador
  sin copia.
- **Propuesto y no objetado:** partir por la inflación; cada paso pregunta antes de mostrar la respuesta; página
  pública en el grupo "Más", fuera de la portada y rotulada como ejercicio académico.

## Lo que muestran los datos de hoy

Medido el 31 de diciembre de 2026 con la inflación hasta noviembre. Son la materia prima de las lecciones.

1. **Ninguno de los 49 modelos deja residuos limpios.** Todos fallan la prueba de Ljung-Box a 24 rezagos (p < 0,001,
   descontando los parámetros estimados), también el publicado, ARIMA(6,0,6). Queda información que el modelo no usó.
2. **La causa probable es la variable.** La inflación anual suma 12 meses: cada mes entra uno y sale el de hace un año.
   Eso crea una autocorrelación en el rezago 12 que un ARIMA de hasta 6 rezagos no puede capturar.
3. **Con la inflación mensual y estacionalidad mejora mucho, pero depende de cuál.** El SARIMA(1,0,1)(0,1,1) con
   período 12 pasa la prueba (p = 0,12) con 3 parámetros más la varianza, y sumado a 12 meses da 5,10% en diciembre.
   Un vecino, el (1,0,1)(1,0,1), no la pasa (p = 0,03). Falta evaluarlos fuera de muestra: residuos limpios no
   garantizan mejores pronósticos.
4. **El pronóstico depende mucho del modelo.** Entre los 49, diciembre va de 3,66% a 5,65%.
5. **El BIC no resuelve la duda.** Deja casi empatados al (4,3), que da 5,23%, y al (6,6), que da 5,45%.

El AIC del punto 3 no se compara con el de los 49: explican variables distintas.

## La página: `/laboratorio`

```
LABORATORIO · Inflación                       ejercicio académico
[1 Mirar] [2 Elegir] [3 Poner a prueba] [4 Estacionalidad] [Bitácora]

2 · Elegir el modelo
  ¿Cuántos meses hacia atrás crees que importan?   p [0..6]  q [0..6]
  +--------------------------+  +-----------------------------+
  | pronóstico y bandas      |  | autocorrelación de residuos |
  +--------------------------+  +-----------------------------+
  AIC 397,2   BIC 427,1   Ljung-Box: no pasa   Diciembre 4,68%
  Pregunta: ¿le creerías a este modelo?        [Ver respuesta]
  Cuaderno 2: estímalo tú                      [Abrir en Colab]
```

Cada paso tiene la misma forma: la idea en dos o tres frases, algo que mover, una pregunta, la respuesta (oculta
hasta pedirla) y su cuaderno. La dirección guarda el paso (`/laboratorio#inflacion/elegir`).

| Paso | Qué se hace | Qué se aprende |
|---|---|---|
| 1. Mirar | comparar la inflación anual y la mensual: serie, autocorrelación (ACF y PACF), promedio por mes, KPSS y ADF | estacionariedad, memoria, estacionalidad |
| 2. Elegir | mover p y q entre los 49 modelos y ver ajuste, residuos y pronóstico | AIC y BIC, sobreajuste, residuos limpios |
| 3. Poner a prueba | elegir un mes desde 2010, ver los datos solo hasta ahí, anotar un pronóstico a 1, 3, 6 o 12 meses y recién entonces ver el de cada modelo y lo que pasó | evaluación fuera de muestra, RMSE, referencias simples |
| 4. Estacionalidad | pasar de la inflación anual a la mensual y comparar residuos y errores del SARIMA con los del ARIMA | por qué importa la transformación |
| Bitácora | antes de cada IPC, anotar pronóstico y razón; al salir el dato, ver el error propio y el de los modelos | juicio, disciplina, sesgos propios |

Reglas:

- El paso 3 no muestra nada posterior al mes elegido hasta que hay un pronóstico anotado.
- En la bitácora no se puede anotar ni cambiar el pronóstico de un mes cuyo dato ya salió. Cada entrada guarda su
  fecha y el pronóstico que tenían los modelos ese día.
- Si falta un dato o un modelo no convergió, se dice; no se rellena.
- La advertencia de ejercicio académico está siempre visible.

## Los cuadernos: `cuadernos/`

- Uno por paso (1 a 4), en Jupyter. Se abren en Google Colab con un enlace, sin instalar nada (requiere una cuenta de
  Google), o en el computador. El trabajo propio queda en su copia, no en el repositorio.
- Leen los datos publicados en chileconomics.cl e instalan la misma versión de `statsmodels` que usa el sitio.
- Estructura: explicación corta, código ya hecho para lo repetitivo, partes por completar y una celda que compara el
  resultado con el del sitio y dice si coincide.
- Las soluciones van aparte, en `cuadernos/soluciones/`. El CI corre las soluciones completas, para que un cambio en
  los datos o en las librerías no deje un cuaderno roto.
- Cada uno termina con un ejercicio abierto sobre otra serie del sitio.

## Cómo se arma

- **Todo se calcula en Python** y se publica en gold, en un archivo nuevo del laboratorio, aparte de
  `modelos/inflacion.json`. Lo escribe `estimar_modelos.py` en la misma corrida, con la misma configuración.
  Trae las autocorrelaciones, las pruebas, los 49 candidatos con su pronóstico y la autocorrelación de sus residuos, y el pronóstico de cada modelo
  en cada origen de la evaluación.
- **Peso y tiempo medidos:** los 49 candidatos ocupan unos 27 kB comprimidos y tardan menos de un minuto. El archivo se
  descarga solo al abrir la página.
- **Excepción a "nada se calcula en el navegador":** el error del pronóstico propio (una resta y su promedio), porque
  ese número solo existe en el navegador de quien lo escribe.
- **El SARIMA** entra a la competencia de la inflación como un modelo más de `config/modelos.yaml`, evaluado en los
  mismos orígenes. Se estima sobre la inflación mensual y se evalúa sobre la anual, para comparar con los demás.
- Rezagos, períodos y pruebas van en `config/modelos.yaml`. Los gráficos usan `src/shared/charts/`.

## Caminos que se consideraron

| Camino | A favor | En contra |
|---|---|---|
| Solo laboratorio en el sitio | rápido de usar | se aprende a leer modelos, no a construirlos |
| **Laboratorio y cuadernos (elegido)** | se termina sabiendo estimar por cuenta propia | más trabajo y dos cosas que mantener al día |
| Solo cuadernos | lo más simple de construir | sin práctica diaria en el sitio ni bitácora a mano |

Estimar en vivo dentro del navegador se descartó: agrega una descarga pesada y rompe la regla de calcular en Python.

## Etapas (un PR cada una)

1. **Mirar y elegir:** archivo de gold, página con los pasos 1 y 2, cuadernos 1 y 2.
2. **Poner a prueba y bitácora:** pasos 3 y bitácora, cuaderno 3.
3. **Estacionalidad:** SARIMA en la competencia, paso 4, cuaderno 4.

Cada etapa sirve por sí sola. Antes de seguir con la otra se ajusta según lo que resultó útil al usarla.

## Fuera de este diseño

ETS, VAR y otras variables (cada uno con su propio diseño), cuentas de usuario, comparación entre visitantes y
evaluación en tiempo real con las versiones del lago, que aún tienen poca historia.

## Decisiones mías, para revisar

- El SARIMA parte con el orden (1,0,1)(0,1,1) con período 12, fijo. La versión inicial de este diseño proponía
  (1,0,1)(1,0,1), con la prueba mal hecha (sin descontar los parámetros). Una búsqueda automática vendría después.
- Los nombres "Laboratorio", "Mirar", "Elegir", "Poner a prueba" y "Bitácora".

## Queda a criterio de quien construya

La forma exacta del archivo de gold, los textos de las lecciones, la disposición en teléfono y los componentes. Se
siguen las reglas de `AGENTS.md`: página en `routes.js`, `pageMeta.js` y `sitemap.xml`, tabla descrita en
`config/lago.yaml`, pruebas de cálculo y del navegador.
