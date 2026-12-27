# La línea: nueva navegación y estilo del sitio

El dueño vio tres direcciones con el sitio completo (los prototipos quedaron en el historial de git) y eligió la A,
"La línea", para todo el sitio.

## Qué resuelve

El sitio se sentía plano y su navegación, un menú de tablero: portada → Datos → pestañas. Se busca impacto visual y
que nada quede escondido, sin cambiar los colores, la tipografía ni las formas rectas que ya gustan.

## La idea

Una sola curva acompaña toda la visita. En la portada cruza el nombre del sitio; al ir a otra página se
transforma en la serie de esa página y queda de encabezado.

- **Recorrido:** una barra fija abajo con las 13 paradas del sitio (inicio, las 8 secciones de Datos, blog, videos,
  contacto y en desarrollo), todas al mismo nivel. Reemplaza al menú flotante, al menú de Datos y a los accesos de la
  portada. Son enlaces normales: se pueden abrir en otra pestaña.
- **Portada:** abre con el nombre del sitio de borde a borde, cruzado por la curva del dólar: las letras cambian de color
  bajo la línea. Al bajar, la misma curva pasa a ser el fondo de las cifras (6 indicadores para elegir). Después, el cuadro de preguntas, el semáforo y un índice con todas las
  páginas y su último dato.
- **Preguntar desde el dato:** arrastrar sobre la curva elige un período, muestra el valor inicial y el final, y ofrece
  "¿Qué pasó con la inflación entre…?". "Explícame esto" con estrellas pasa a "¿Por qué se mueve así?". El ícono de
  estrellas desaparece de todo el sitio.
- **Al final de cada página:** "Sigue la línea" y el nombre de la siguiente.
- **Piel:** sin cajas; líneas finas, cifras grandes y livianas, contenido alineado a la izquierda a todo el ancho.

## Qué no cambia

Las direcciones (`/datos#mercados`, `/datos#ipc`, `/blog/...`), los datos y cálculos, los gráficos de cada sección, las
fichas, el asistente y su aviso de privacidad.

## Alternativas descartadas

- **B, Franjas:** todo el sitio en un acordeón. Muestra todo a la vez, pero deja poco ancho para los gráficos.
- **C, El tiempo:** una sola página con una fecha que mueve todo. La más cara de construir y de mantener.

## Decisiones técnicas

- La curva se dibuja en un `<canvas>` (la trama de puntos son miles de marcas; en SVG sería lenta). Los cálculos van en
  `lineaView.js`, sin React y con pruebas.
- Los gráficos de las secciones llevan la misma trama, en SVG: son chicos y cada trama es un solo trazo (`shared/charts/trama.js`).
  La línea une los datos con rectas: suavizarla dibujaría valores que no existen.
- Sus series viajan en un paquete propio de gold (`linea`): un punto por mes desde 2012.
- Páginas sin serie (Fuentes, Blog, Videos, Contacto, En desarrollo) muestran la línea plana: no se inventa una serie.
- Con "reducir movimiento" activado, la curva cambia sin animación.
- Si el asistente no está activo, arrastrar sigue mostrando los valores del período, sin el botón de pregunta.
