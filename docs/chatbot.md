# Asistente de datos (chatbot)

Un chat en el sitio que responde preguntas sobre la economía chilena con los datos de Chileconomics.
El modelo de IA **no hace las cuentas ni recuerda cifras**: elige qué herramienta usar y con qué datos,
y nuestro código calcula con los archivos de gold. Así el chat dice lo mismo que los gráficos.

## Cómo funciona

```
navegador (src/features/chat)  ->  POST /api/chat  ->  modelo de Claude
                                        |                  | pide una herramienta
                                        |   <--------------+
                                        +-> api/_lib/herramientas.js lee public/data/gold y calcula
                                        |   devuelve el resultado al modelo; se repite (máx. 6 vueltas)
                                        +-> respuesta en texto + lista de datos consultados
```

- `api/chat.js`: la función de Vercel. Guarda la clave, limita preguntas por persona y maneja errores.
- `api/_lib/conversar.js`: el ciclo con el modelo (pregunta, herramientas, respuesta).
- `api/_lib/herramientas.js`: el menú de herramientas. Cada una tiene una descripción para el modelo y
  una función que calcula.
- `api/_lib/instrucciones.js`: las instrucciones fijas del modelo (cómo responder y qué no hacer).
- `api/_lib/datos.js`: lee gold. Solo acepta claves que están en el catálogo.
- `src/features/chat/`: el botón y la ventana. Solo aparecen si `GET /api/chat` dice `activo: true`.

Las pruebas (`api/_lib/chat.test.js`) usan datos de ejemplo y un modelo simulado: no gastan en la API.

### Herramientas

| Herramienta | Qué hace |
|---|---|
| `buscar_datos` | Busca en el catálogo (nombre, sinónimos, descripción) la clave que responde la pregunta |
| `ultimo_dato` | Último valor, su fecha y el dato anterior |
| `serie` | Valores entre dos fechas; si son muchos, promedios por mes, trimestre o año |
| `variacion` | Cambio entre dos fechas: % para niveles, diferencia en puntos para tasas (según el catálogo) |
| `estadisticas` | Promedio, mínimo, máximo y percentil del último dato |
| `semaforo` | Colores del semáforo con su regla y fundamento (`semaforo.json`) |
| `comparar_regiones` | Ranking de las 16 regiones en un tema (PIB per cápita, desempleo, crecimiento, etc.) |
| `finanzas_publicas` | Monto, % del PIB y variación real de una partida de la DIPRES |
| `proyecciones_crecimiento` | IPoM, FMI y Encuesta de Expectativas para un año |

Para agregar una herramienta: escribir su `definicion` y `ejecutar` en `herramientas.js`, sumarla a
`HERRAMIENTAS` y agregar su prueba. Si necesita un cálculo nuevo que también mostrará el sitio, el
cálculo va en gold (`python/calculos.py`), no aquí.

## Activarlo (una vez)

1. Crear una clave de la API en la consola de Claude (https://platform.claude.com), en *API keys*.
2. En la misma consola, fijar un **límite de gasto mensual** (*Limits*). Es el tope real de costo.
3. En Vercel: *Settings > Environment Variables*, agregar `ANTHROPIC_API_KEY` con esa clave para
   *Production* (y *Preview* si se quiere probar en las vistas previas). **Nunca** en el repositorio.
4. Volver a publicar (*Redeploy*). El botón "Pregúntale a los datos" aparece solo.

Sin la clave, el sitio funciona igual y el botón no aparece.

## Costo y modelo

Por defecto usa `claude-opus-5-5`, con esfuerzo bajo (responde más rápido y gasta menos). Cada pregunta
hace entre 2 y 5 llamadas al modelo. Se puede cambiar el modelo sin tocar código con la variable
`CHAT_MODELO` en Vercel; por ejemplo `claude-haiku-5-5`, mucho más barato, pero con respuestas algo
menos cuidadosas. Conviene revisar el gasto real en la consola después de los primeros días.

Precios por millón de tokens (a noviembre de 2026; revisar los vigentes en la consola):

| Modelo | Entrada | Salida |
|---|---|---|
| `claude-opus-5-5` | US$ 4 | US$ 20 |
| `claude-haiku-5-5` | US$ 0,10 | US$ 0,50 |

## Protecciones

- Hasta 15 preguntas cada 10 minutos por IP (en la memoria de cada instancia: es un freno básico; el
  tope real es el límite de gasto de la consola).
- Preguntas de hasta 1.000 caracteres y solo los últimos 10 mensajes de la conversación.
- Las herramientas solo leen gold, no escriben nada, y solo aceptan claves del catálogo.
- Si el modelo rechaza una pregunta por seguridad, la API la reintenta con otro modelo (*fallbacks*);
  si igual se rechaza, el chat responde con un aviso.
- El texto del modelo se muestra como texto (párrafos, listas y negritas), nunca como HTML.
