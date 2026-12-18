// Color del texto que acompaña a una serie de un gráfico (la etiqueta del promedio, el nombre en un
// tooltip). Los colores de la paleta de gráficos están pensados para líneas y rellenos, no para texto
// chico: el acento verde sobre una tarjeta blanca tiene un contraste de 3,08:1 y los grises claros de
// la paleta (series 3 a 5) quedan aún más bajos, cuando el diseño pide 4,5:1 para el texto.
// Por eso el acento se escribe con --accent-text (un verde más oscuro en tema claro; en oscuro es el
// mismo) y los grises con --text-secondary. Los demás colores se dejan como vienen.
const ACENTOS = new Set(['var(--chart-neon)', 'var(--accent)', 'var(--serie-1)']);
const GRISES = new Set(['var(--serie-3)', 'var(--serie-4)', 'var(--serie-5)']);

export const colorDeTexto = (color) => {
    if (ACENTOS.has(color)) return 'var(--accent-text)';
    if (GRISES.has(color)) return 'var(--text-secondary)';
    return color;
};
