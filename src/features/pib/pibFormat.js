import { formatNumber } from '../../shared/utils/format';

// Etiquetas del eje Y del gráfico de composición del PIB (miles de millones de pesos), con el
// formato chileno del sitio: "120.000" y "-40.000". Antes eran "120.0k" y, como el eje era angosto,
// el signo menos se cortaba (issue #83).
export const formatPibAxis = (value) => formatNumber(value, 0);

// Ancho del eje Y según la etiqueta más larga (≈7 px por carácter a 11 px, más margen por si la escala redondea hacia arriba), para que
// ninguna cifra se corte por la izquierda.
export const pibAxisWidth = (values) => {
    const longest = values.reduce((max, value) => Math.max(max, formatPibAxis(value).length), 1);
    return Math.max(40, longest * 7 + 16);
};
