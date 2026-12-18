// Color del texto que acompaña a una serie de un gráfico (la etiqueta del promedio, por ejemplo).
// El acento verde (--chart-neon, que es --accent) está pensado para líneas y rellenos: como texto
// chico sobre una tarjeta blanca tiene un contraste de 3,08:1, bajo el 4,5:1 que pide el diseño.
// Por eso el texto usa --accent-text, el mismo verde más oscuro en tema claro (en tema oscuro son
// iguales). Los demás colores se dejan como vienen.
const ACENTOS = new Set(['var(--chart-neon)', 'var(--accent)']);

export const colorDeTexto = (color) => (ACENTOS.has(color) ? 'var(--accent-text)' : color);
