# Asistente de datos (chatbot)

Un chat en el sitio que responde preguntas sobre la economía chilena con los datos de Chileconomics.
El modelo de IA **no hace las cuentas ni recuerda cifras**: nuestro código reúne los datos de gold, ya calculados, y el
modelo los explica. Al final se revisa que cada cifra de la respuesta venga de esos datos.

## Cómo funciona

```
pregunta -> api/chat.js
              |  1. expediente.js reúne lo que la pregunta necesita (gold, sin modelo: milisegundos)
              |  2. el modelo escribe la respuesta (OpenRouter); si le falta un dato, pide una
              |     herramienta (herramientas.js) y vuelve a escribir (máx. 3 vueltas)
              |  3. verificar.js y biblioteca.js revisan cifras y citas
              +-> respuesta + gráficos + datos consultados
```

- `api/chat.js`: la función de Vercel. Guarda la clave, limita preguntas por persona y maneja errores.
- `api/_lib/conversar.js`: el ciclo con el modelo (pregunta, herramientas, respuesta).
- `api/_lib/expediente.js`: el expediente, los datos de cada pregunta antes de llamar al modelo (ver abajo).
- `api/_lib/periodo.js`: qué fechas pide la pregunta ("entre 2018 y 2019", "desde marzo de 2022", "los últimos 5 años").
- `api/_lib/verificar.js`: la revisión de las cifras de la respuesta (ver abajo).
- `api/_lib/openrouter.js`: la conexión con OpenRouter, la lista de modelos y la carrera entre ellos.
- `api/_lib/herramientas.js`: el menú de herramientas. Cada una tiene una descripción para el modelo y
  una función que calcula.
- `api/_lib/biblioteca.js`: los documentos que explican el porqué, y la revisión de cada cita.
- `api/_lib/instrucciones.js`: las instrucciones fijas del modelo (cómo responder y qué no hacer).
- `api/_lib/resumen.js`: el último dato de los indicadores principales, que va con cada pregunta.
- `api/_lib/cupoDiario.js`: el tope de preguntas al día para todo el sitio (contado en Redis).
- `api/_lib/limites.js`: el límite por persona (5 preguntas por hora).
- `api/_lib/registro.js`: el registro de cada pregunta (30 días en Redis), para revisar qué falla.
- `api/_lib/vercel.js`: pide a Vercel que espere aunque la persona se haya ido (ver "Protecciones").
- `api/_lib/datos.js`: lee gold. Solo acepta claves que están en el catálogo.
- `api/_lib/pasos.js`: el texto de cada paso que se muestra en vivo ("Revisando la historia: Inflación").
- `api/_lib/graficos.js`: los gráficos de la respuesta. El modelo también puede pedir uno sin gastar una consulta, con
  `[grafico: inflacion]` al final (la marca se saca del texto). Si no hay ninguno y buscó un tema en la biblioteca,
  va la serie de ese tema (`grafico_por_tema` en `config/biblioteca.yaml`). Por cada serie consultada, los puntos de gold en
  el mismo rango de fechas (sin pasar por el modelo: no gastan llamadas ni se pueden inventar).
- `src/features/chat/`: la interfaz. Solo aparece si `GET /api/chat` dice `activo: true`.
  - `ChatProvider.jsx`: un solo chat para todo el sitio, y el atajo Ctrl+K (⌘K en Mac) o "/".
  - `PanelAsistente.jsx`: el panel al centro de la pantalla, con los pasos en vivo y los gráficos.
  - `CampoPregunta.jsx`: el cuadro de preguntas de la portada.
  - `BotonExplicame.jsx`: "¿Por qué se mueve así?" en las tarjetas de Indicadores. También se pregunta arrastrando sobre la
    curva del encabezado (`src/app/linea/Cielo.jsx`).
  - `leerEventos.js`: lee la respuesta en vivo (una línea JSON por evento).

### El expediente: los datos antes que el modelo

Lo lento del chat no son las cuentas (leer gold y restar toma milisegundos), sino cada ida y vuelta con el modelo. Antes, el
modelo leía la pregunta, pedía un dato, lo leía, pedía otro y recién ahí escribía. Ahora el servidor reconoce el
indicador y las fechas y le entrega todo junto, así casi siempre basta **una** llamada:

- valor al inicio y al final del período, cambio, máximo y mínimo con su fecha, y resumen por año;
- **qué lo movió**: el aporte de cada parte al inicio y al final, ordenado por cuánto cambió;
- cómo se movieron otros indicadores en las mismas fechas (contexto, no causa);
- razones según los informes de la biblioteca publicados en esas fechas, con su cita. Si no hay, se le dice que no
  invente causas.

Qué indicadores tienen expediente, sus partes y su contexto se definen en `config/expedientes.yaml`; gold los publica en
`expedientes.json`. Para agregar uno se edita ese archivo, no el código. Las preguntas por el semáforo, el ranking de
regiones, la población o las proyecciones corren de inmediato la herramienta que corresponde. Si la pregunta no calza con
nada, el modelo usa las herramientas como siempre.

**Ante la duda, no hay expediente.** Un expediente equivocado es peor que ninguno, porque el modelo le cree. No se arma si la
pregunta nombra otro país (`otros_paises`; no vale para el cobre y el petróleo, que son `mundial`), si es por otra serie
que comparte la palabra (`no_si_dice`: "déficit comercial", "desempleo juvenil"), o si es por un tiempo que `periodo.js` no
entiende o del que aún no hay datos ("hasta 2019", "ayer", un día exacto). En esos casos el modelo busca con las herramientas.
Las preguntas reales, con lo que debe salir de cada una en tres fechas, están en `api/_lib/preguntas.test.js`: un caso que falle
en producción se agrega ahí.

**De dónde salen los aportes a la inflación.** El Banco Central publica índices de cinco partes que no se repiten y suman
el IPC: alimentos volátiles, energía, resto de volátiles, bienes sin volátiles y servicios sin volátiles. El peso de cada
una se despeja de los propios índices, por canasta (`pesos_canasta` en `python/calculos.py`), y el aporte es la parte de
la inflación anual que viene de ella (`aportes_inflacion`). Una prueba revisa que los aportes sumen la inflación. Son
cálculos nuestros, no una cifra publicada por el Banco Central, y parten en 2009.

### La revisión de cifras

Un modelo puede escribir un número que nadie le dio (pasó en las pruebas: inventó un desempleo de 12,3% para Aysén).
Antes de mostrar la respuesta, `verificar.js` busca cada cifra en los datos que el modelo recibió de gold. Lo que dice la
conversación no cuenta como dato; para las preguntas anteriores, el servidor vuelve a armar sus datos desde gold.
El error de una herramienta tampoco cuenta, porque puede repetir lo que escribió el modelo. Acepta redondeos,
miles o millones, y la diferencia o variación entre dos cifras de la misma línea. El signo
también cuenta: "+5%" o "subió 5%" no valen si el dato es -5%, ni "cayó 5%" si es +5%. Si alguna no aparece, se le pide al modelo
que corrija una vez, y ahí puede consultar el dato que le falte; si insiste, la frase con esa cifra se saca. **No** revisa que la frase interprete bien la cifra: eso
sigue dependiendo del modelo.

Sacar una cifra correcta es peor que dejar pasar una dudosa, así que hay cosas que no detecta: números escritos con letras
("cinco por ciento"), una cifra inventada que coincide con otra de los datos (cerca de un tercio de las de un decimal, y la mayoría de los
porcentajes enteros chicos), y la dirección cuando la frase es ambigua ("la caída se moderó", "el déficit subió", "el peso cayó").

### Respuesta en vivo

Con el encabezado `Accept: application/x-ndjson`, `/api/chat` envía una línea por evento mientras
trabaja: `{ tipo: 'paso', texto }` por cada cosa que hace, y al final
`{ tipo: 'fin', respuesta, consultas, graficos, documentos }` (o `{ tipo: 'error', error }`). Sin ese encabezado
responde todo junto al final, como antes.

Las pruebas (`api/_lib/chat.test.js`) usan datos de ejemplo y un modelo simulado: no gastan en la API.

### Ver la interfaz del chat en local

Con `npm run dev` o `npx vite preview` no existe `/api/chat` (es una función de Vercel), y el sitio
esconde el chat si esa dirección no responde. Para revisar la interfaz en un navegador sin gastar el
cupo, se simula la API con Playwright: `GET` dice que está activo y `POST` responde como el servidor
(una línea JSON por evento).

El proyecto ya trae `playwright-core`, que usa el Chrome instalado en el computador.

```js
// node chat-simulado.cjs  (con `npm run build && npx vite preview --port 4173` corriendo)
const { chromium } = require('playwright-core');
(async () => {
    const browser = await chromium.launch({ channel: 'chrome', headless: false });
    const page = await browser.newPage();
    await page.route('**/api/chat', (route) => {
        if (route.request().method() === 'GET') return route.fulfill({ json: { activo: true } });
        const eventos = [
            { tipo: 'paso', texto: 'Buscando datos: Inflación anual (IPC)' },
            { tipo: 'fin', respuesta: 'La inflación fue **4,8%** a noviembre.', consultas: [], graficos: [], documentos: [] }
        ];
        return route.fulfill({
            headers: { 'content-type': 'application/x-ndjson' },
            body: eventos.map((e) => JSON.stringify(e)).join('\n') + '\n'
        });
    });
    await page.goto('http://localhost:4173/');
})();
```

Para probar un gráfico, se agrega en `graficos` un objeto como los que arma `api/_lib/graficos.js`
(`clave`, `titulo`, `unidad`, `seccion`, `indicador`, `puntos`). Para probar "Detener", el `POST` no
responde (se omite el `route.fulfill`). Contra el modelo real, en cambio, se prueba en la vista
previa de Vercel o en producción, y cada pregunta gasta cupo.

### Herramientas

| Herramienta | Qué hace |
|---|---|
| `buscar_datos` | Busca en el catálogo (nombre, sinónimos, descripción) la clave que responde la pregunta. Las tablas (IED por país, CASEN, Banco Mundial) no las lee ninguna herramienta: solo dice que están en el sitio |
| `ultimo_dato` | Último valor, su fecha y el dato anterior |
| `serie` | Valores entre dos fechas; si son muchos, promedios por mes, trimestre o año |
| `variacion` | Cambio entre dos fechas: % para niveles, diferencia en puntos para tasas (según el catálogo) |
| `estadisticas` | Promedio, mínimo, máximo y percentil del último dato |
| `semaforo` | Colores del semáforo con su regla, fundamento y desde cuándo tiene cada color (`semaforo.json`) |
| `comparar_regiones` | Ranking de las 16 regiones en un tema (PIB per cápita, desempleo, crecimiento, etc.) |
| `finanzas_publicas` | Monto, % del PIB y variación real de una partida de la DIPRES |
| `proyecciones_crecimiento` | IPoM, FMI y Encuesta de Expectativas para un año |
| `buscar_contexto` | Razones según los informes de la biblioteca, por tema: los 5 más nuevos o, si se pide un período de varios años, 5 repartidos en él (`biblioteca.json`) |

### Citas de documentos

Para explicar **por qué** pasa algo, el modelo usa solo la biblioteca (`biblioteca/README.md`). `buscar_contexto` le
entrega cada idea con su cita lista, por ejemplo `[ipom-2026-12, p. 4]`, y el modelo la copia. Después,
`api/_lib/biblioteca.js` revisa cada cita: si el documento no existe, o el modelo no lo leyó
en esa conversación, la saca; si la página no está en la ficha, saca la página. (Lo leído en turnos anteriores se
sabe por el historial que manda el navegador: quien lo altere solo cambia lo que ve en su propia pantalla.) El modelo nunca escribe enlaces: los pone el sitio (`formatoRespuesta.js`), con los que vienen en
`documentos`. Eso asegura que el documento y la página existen, **no** que la frase diga lo mismo que el informe: por
eso cada cita se puede abrir. En la respuesta, la cita es un número con enlace, y bajo ella va la lista de fuentes.

Para agregar una herramienta: escribir su `definicion` y `ejecutar` en `herramientas.js`, sumarla a
`HERRAMIENTAS` y agregar su prueba. Si necesita un cálculo nuevo que también mostrará el sitio, el
cálculo va en gold (`python/calculos.py`), no aquí.

## Cuánto gasta

Cada vez que el sitio le habla al modelo es una **llamada** a OpenRouter, sea el modelo grande o chico.
Los modelos gratuitos tienen un cupo diario por **cuenta** (no por clave): unas 1.000 llamadas si se
compraron al menos US$10 de créditos. Para que el chat no se coma el cupo que se usa en otros proyectos:

- **Expediente y resumen de gold en cada pregunta**: la mayoría se responde en 1 llamada.
- **Máximo 3 vueltas por pregunta** (`MAX_VUELTAS`): se usan cuando falta un dato que no
  venía en el expediente. Si el modelo devuelve la respuesta sin texto,
  se le pide una vez más (una llamada extra, solo en ese caso). La revisión de cifras puede sumar otra.
- **Modelos saturados o lentos**: si uno falla o tarda más de 2,5 segundos se le pregunta al siguiente, y ese intento
  también puede contar para el cupo de OpenRouter. El tope es de 12 intentos por pregunta (`MAX_INTENTOS`); después, cada
  llamada que falte prueba un solo modelo. Un modelo sin cupo se deja para el final por 30 segundos.
- **Razonamiento acotado**: varios modelos gratuitos "piensan" antes de escribir y eso cuenta dentro
  del límite de tokens de la respuesta. Se pide no pensar, o pensar poco si el modelo no permite apagarlo, y se deja
  un tope de 3000 tokens; con 1500, un modelo que pensaba de más se quedaba sin espacio y el chat
  respondía "No alcancé a armar una respuesta" (pasó el 21 de diciembre de 2026 con la pregunta del
  cobre, en 29 segundos: no era falta de tiempo).
- **50 preguntas al día para todo el sitio** (`CHAT_PREGUNTAS_DIARIAS` lo cambia): lo normal es
  gastar entre 50 y 150 llamadas diarias, más los intentos en modelos saturados. El informe de los miércoles dice cuántas se usan.
- **5 preguntas por hora por persona**, para que nadie gaste solo el cupo del día. Una petición mal formada no cuenta.
- Si ningún modelo alcanzó a responder, la pregunta vuelve al cupo del día (no al de la persona).

El tope diario necesita un contador compartido, porque Vercel corre varias copias de la función y cada
una olvida todo al apagarse. Ese contador vive en una base Redis gratuita (`REDIS_URL`; también sirve
Upstash con `KV_REST_API_URL` y `KV_REST_API_TOKEN`). Sin ella, el chat cuenta en memoria: sirve para probar, pero el tope es aproximado.

## Activarlo (una vez)

El chat usa [OpenRouter](https://openrouter.ai), un servicio que da acceso a muchos modelos de IA con
una sola clave, entre ellos modelos **gratuitos** (los que terminan en `:free`).

1. En OpenRouter: *Settings > API Keys*, crear una clave (se le puede poner un límite de gasto; con
   modelos gratuitos puede quedar en 0).
2. En OpenRouter: *Settings > Privacy*. Los proveedores de modelos gratuitos pueden guardar las
   preguntas o usarlas para entrenar; si la configuración no lo permite, OpenRouter no encuentra
   modelos gratuitos y el chat responde con error. Revisar esa opción. El chat avisa esto a los
   visitantes bajo el cuadro de texto.
3. En Vercel: *Settings > Environment Variables*, agregar `OPENROUTER_API_KEY` con esa clave para
   *Production* (y *Preview* si se quiere probar en las vistas previas). **Nunca** en el repositorio.
4. En Vercel: *Storage* > *Redis* > plan *Free* > conectarla al proyecto solo en *Production*.
   Vercel agrega solo `REDIS_URL`. Esa base guarda las preguntas de las personas (ver "Registro de
   preguntas"): si también se conecta a *Preview*, cualquier vista previa puede leerlas. Para probar el chat
   en las vistas previas conviene otra base, conectada solo a *Preview*; cada base cuenta su propio tope
   diario, pero el cupo de OpenRouter es uno solo si comparten la clave.
5. Volver a publicar (*Redeploy*). El botón "Pregúntale a los datos" aparece solo.

Sin la clave, el sitio funciona igual y el botón no aparece.

## Modelos y cupo

La lista está en `MODELOS_POR_DEFECTO` (`api/_lib/openrouter.js`): son todos gratuitos y de distintos proveedores, porque
los gratuitos se saturan seguido. Se parte por el primero; si falla, o si no contesta en 2,5 segundos, se le pregunta
también al siguiente y gana el primero que responda. Medidos el 27 y 28 de diciembre de 2026 (pocas llamadas a cada uno: sirve
para ordenarlos, no como promedio):

| Modelo | Demora por llamada | Notas |
|---|---|---|
| `prime-intellect/intellect-4:free` | 1 a 4 s | La mejor redacción; a veces sin cupo |
| `z-ai/glm-5.3:free` | sin medir | Sin cupo en todas las pruebas; falla al instante, no demora |
| `nvidia/nemotron-3.5-super-vl:free` | 1 a 6 s | Buen respaldo |
| `google/gemma-4-31b-it:free` | sin medir | Sin cupo en todas las pruebas |
| `nvidia/nemotron-3.5-lightning:free` | 0,6 a 1,5 s | El más rápido y el que más se equivoca |
| `openrouter/free` | muy variable | Uno al azar, a veces de más de un minuto: último recurso |

Los registros de Vercel y el informe de los miércoles dicen qué modelo respondió y cuánto tardó cada uno. Sirven para
reordenar la lista: los modelos gratuitos aparecen y desaparecen.

Los modelos gratuitos no cobran, pero tienen cupo (a diciembre de 2026; revisar en la documentación
de OpenRouter):

| Cuenta | Cupo |
|---|---|
| Sin compras de créditos | 20 llamadas por minuto, 50 al día |
| Con al menos US$ 10 comprados alguna vez | 20 por minuto, 1.000 al día |

Con 1 a 3 llamadas por pregunta, 50 llamadas alcanzan para unas 15 a 50
preguntas al día **en todo el sitio**. Al agotarse, el chat avisa "alcanzó su límite de uso" hasta el
día siguiente. Comprar US$ 10 de créditos una vez sube el cupo y los modelos gratuitos siguen sin cobrar.

Para cambiar los modelos sin tocar código, usar la variable `CHAT_MODELOS` en Vercel, separados por
coma (por ejemplo `google/gemma-4-31b-it:free,openrouter/free`). Los modelos gratuitos son menos
cuidadosos que los pagados: pueden equivocarse al elegir herramienta o redactar peor. Con la misma clave
se puede pasar a un modelo pagado (por ejemplo `anthropic/claude-haiku-5.5`; ver nombres y
precios en openrouter.ai/models). **Ojo:** si la lista mezcla un modelo `:free` con uno pagado y el
gratuito falla, la pregunta se cobra al precio del pagado. Un modelo pagado se llama solo si los anteriores fallaron, no
cuando el gratuito simplemente tarda.

## Registro de preguntas

Para saber qué falla y arreglarlo, cada pregunta que pasa los filtros (formato y límite por persona)
queda guardada en la misma base Redis del tope diario (`api/_lib/registro.js`):

- **Qué se guarda:** fecha, ambiente (`production` o `preview`), la pregunta y la conversación previa
  (las respuestas anteriores acortadas a 500 caracteres), la respuesta (hasta 4.000), cuánto tardó (`duracion_ms`),
  cada llamada a un modelo con su demora y cómo terminó (`intentos`), cuántas cifras corrigió o sacó la revisión (`revision`; solo la cantidad),
  el modelo que respondió, las herramientas que pidió y, si falló, el tipo y el mensaje del error. No
  se guarda la IP ni ningún otro dato de quien pregunta, y antes de guardar se borra de sus
  preguntas lo que parezca correo, RUT o teléfono. Un nombre o una dirección no se detectan (por eso el aviso
  pide no escribirlos). De las respuestas se borra solo lo que tiene forma clara de correo, RUT con guion o teléfono,
  para no borrar montos.
- **Cómo terminó** (`resultado`): `respondio`, `sin_respuesta` (el modelo no armó texto), `no_puede`
  (el proveedor filtró la pregunta), `detenida` (la persona la detuvo o cerró la página),
  `tiempo_agotado`, `limite_modelos` (OpenRouter sin cupo o sin saldo), `error_modelo`, `error`,
  `cupo_agotado` (ya se usó el tope del día) o `cupo_no_disponible` (Redis no respondió).
- **Dónde:** una lista por día (UTC), `chat:registro:AAAA-MM-DD`, con un JSON por pregunta. Las que
  rechazó el tope diario (`cupo_agotado`) o que no se pudieron contar (`cupo_no_disponible`) van aparte, en
  `chat:registro:rechazadas:AAAA-MM-DD`. Las de las vistas previas tienen sus propias listas (`chat:registro:preview:...`).
- **Cuánto tiempo:** cada lista se borra sola 30 días después del inicio de su día (el día en que llegó
  la pregunta), así una entrada no dura más de 30 días. Si una conversación sigue otro día, la entrada
  nueva copia los mensajes anteriores: esa copia dura hasta 30 días desde la última pregunta.
- **Si falla el vencimiento:** se intenta borrar la entrada y queda en el log. Si tampoco se puede borrar,
  puede quedar sin vencimiento: el log dice "revisar la lista..." y hay que borrarla a mano (la siguiente
  pregunta de ese día también le vuelve a poner el vencimiento a la lista).
- **Cuánto ocupa:** con unas 50 preguntas al día, unos pocos MB. Las preguntas que llegan con el tope
  del día agotado o sin poder contarlo también se guardan, pero sin la conversación previa. Para que no
  llenen la base, que es la misma que cuenta el tope, cada día se guardan como máximo 200 preguntas
  (`MAX_ENTRADAS_DIA`) y 100 rechazadas (`MAX_RECHAZADAS_DIA`); cuando una copia de la
  función detecta que una lista está llena, lo dice en el log y no vuelve a escribir en ella hasta el día
  siguiente (UTC). Otra copia puede hacer una escritura más antes de notarlo, pero la lista no crece.
- Si no hay Redis, no se guarda nada (lo dice el log). Si guardar falla o tarda más de 1,5 segundos,
  el log dice que no se confirmó (si venció el plazo, pudo alcanzar a guardarse) y el chat responde
  igual. En la respuesta en vivo, que es la que usa el sitio, el registro se guarda después de enviar la
  respuesta y no la demora. Quien pide la respuesta en un solo JSON (sin NDJSON) sí espera el registro,
  como máximo esos 1,5 segundos.
- **Cifrado:** si `REDIS_URL` empieza con `rediss://` (con dos eses), las preguntas viajan cifradas entre
  Vercel y la base; si empieza con `redis://`, no.
- El aviso bajo el cuadro de texto dice que las preguntas se guardan hasta 30 días después de la última
  de la conversación y que algunas aparecen en la revisión pública de los miércoles.

Para leerlo a mano: en Vercel, *Storage* > la base Redis > abrir el explorador de datos y buscar
`chat:registro:*`.

### Revisión de los miércoles

`.github/workflows/revision-chat.yml` corre cada miércoles a las 10:00 UTC (07:00 en Chile con horario
de verano) y también a mano (*Actions* > *Revisión del chat* > *Run workflow*). Con
`scripts/revision-chat.js` lee el registro de los 7 días anteriores (de miércoles a martes) y abre un
issue nuevo, **"Revisión del chat: semana del 16 al 22 de diciembre de 2026"**, con el total de
preguntas, la tasa de éxito, los tiempos (también por modelo), las cifras corregidas, los datos más consultados, los modelos y las fallas agrupadas por causa (con el error y
ejemplos). Se abre aunque no haya habido conversaciones, y si no pudo leer Redis lo dice en el issue.
Las preguntas de las vistas previas no se cuentan.

- **Secreto necesario:** `CHAT_REDIS_URL` (*Settings > Secrets and variables > Actions*), con el mismo
  valor que `REDIS_URL` en Vercel.
- **Preguntas en el issue:** el issue es público y muestra hasta 3 preguntas de ejemplo por causa de
  falla, recortadas a 200 caracteres y sin lo que parezca correo, teléfono o RUT (el chat no pide
  datos personales, pero alguien podría escribirlos). Van como código, para que una mención (`@alguien`) o
  un enlace escritos en la pregunta no queden activos. Sin recortar siguen solo en Redis, hasta 30 días.
- Para probarlo sin tocar GitHub: `CHAT_REDIS_URL=... SOLO_MOSTRAR=1 node scripts/revision-chat.js`.

## Protecciones

- Hasta 5 preguntas por hora por IP (en la memoria de cada instancia: es un freno básico; el
  tope real es el cupo de OpenRouter).
- Preguntas de hasta 1.000 caracteres y solo los últimos 10 mensajes de la conversación.
- Las herramientas solo leen gold, no escriben nada, y solo aceptan claves del catálogo.
- Si el modelo escribe mal los datos de una herramienta, recibe un error y puede corregirse; si el
  proveedor filtra la pregunta, el chat responde con un aviso.
- Cada pregunta tiene hasta 60 segundos (`PLAZO_MS`; Vercel corta la función a los 90, `maxDuration` en
  `vercel.json`); si se pasa, el chat avisa que tardó demasiado. Lo normal son unos segundos: el resto es margen para
  cuando varios modelos fallan seguido. Mientras espera, la
  persona puede detener la respuesta (el botón de enviar pasa a ser ■) o empezar una conversación
  nueva; en ambos casos la función deja de esperar al modelo. En Vercel eso necesita `supportsCancellation` en `vercel.json`;
  como al cancelar Vercel puede terminar la función de inmediato, `api/_lib/vercel.js` le pide esperar a que se guarde el registro
  (`detenida`). Esto solo se puede comprobar en una vista previa: detener una pregunta y ver que aparezca en
  `chat:registro:preview:...` (hace falta una base conectada a *Preview*).
- Si una respuesta llega cortada por largo se prueba otro modelo; si ninguno contesta completo, se muestra hasta la última
  frase completa.
- El texto del modelo se muestra como texto (párrafos, listas y negritas), nunca como HTML.
