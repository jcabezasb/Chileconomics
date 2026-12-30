// El único formato CSV del sitio. tabla: { columnas: [nombre], filas: [[valor]] } con los valores completos (sin
// redondear como en pantalla); `claves` y `planilla`, solo en las tablas del lago (features/lago/tablas.js).

const NUMERO = /^-?\d+(\.\d+)?$/;
const SIN_DATO = new Set(['', '.', 'NaN']); // como los escriben FRED y el Banco Central

// Columnas con números guardados como texto (los CSV, el XML y la API del Banco Central traen "0.85"). Solo si
// toda la columna son números y alguno tiene decimales; las claves (fechas, códigos) no se tocan, ni las hojas
// de Excel, donde "1.10" puede ser el número de un ítem.
const columnasDecimales = ({ columnas, filas, claves = [], planilla }) => columnas.map((columna, i) => {
    if (planilla || claves.includes(columna)) return false;
    const textos = filas.map((fila) => fila[i]).filter((valor) => typeof valor === 'string' && !SIN_DATO.has(valor));
    return textos.some((texto) => texto.includes('.')) && textos.every((texto) => NUMERO.test(texto));
});

// Un número completo, sin redondear, con coma decimal y sin separador de miles.
export const numeroCompleto = (valor) => (Number.isFinite(valor) ? String(valor).replace('.', ',') : '');

const celdaCsv = (valor, esDecimal) => {
    if (valor === null || valor === undefined) return '';
    if (typeof valor === 'number') return numeroCompleto(valor);
    let texto = String(valor);
    if (esDecimal && NUMERO.test(texto)) texto = texto.replace('.', ',');
    // Excel ejecuta como fórmula un texto que empieza así; con un apóstrofo delante lo deja como texto.
    else if (/^[=+\-@\t\r]/.test(texto) && texto !== '-' && !NUMERO.test(texto)) texto = `'${texto}`;
    return /[";\r\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
};

// CSV con ';' y coma decimal, y la marca UTF-8 al inicio: así Excel en español lo abre con sus tildes.
export const aCsv = (tabla) => {
    const decimales = columnasDecimales(tabla);
    const lineas = [
        tabla.columnas.map((columna) => celdaCsv(columna)),
        ...tabla.filas.map((fila) => fila.map((valor, i) => celdaCsv(valor, decimales[i])))
    ];
    return `\uFEFF${lineas.map((linea) => linea.join(';')).join('\r\n')}\r\n`;
};
