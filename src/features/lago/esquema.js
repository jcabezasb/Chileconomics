// Esquema de una tabla abierta (qué columnas tiene, de qué tipo son y qué contienen) y la unión de varias tablas de un tema en una
// sola. Funciones puras; la forma de una tabla está explicada en tablas.js.
import { coincide } from './lagoView';

const NUMERO = /^-?\d+(\.\d+)?$/;
const FECHAS = [/^\d{4}-\d{2}-\d{2}$/, /^\d{2}-\d{2}-\d{4}$/, /^\d{2}\/\d{2}\/\d{4}$/];
const SIN_DATO = new Set([null, undefined, '', '.', 'NaN']); // también como los escriben FRED y el Banco Central

// Qué es una columna, según `columnas` de config/lago.yaml: su nombre exacto o un patrón con *.
export const descripcionDe = (columna, columnas = {}) => (
    columnas[columna] || Object.entries(columnas).find(([patron]) => patron.includes('*') && coincide(columna, [patron]))?.[1]
);

const tipoDe = (valores) => {
    if (!valores.length) return 'vacía';
    if (valores.every((valor) => typeof valor === 'number')) return 'número';
    if (valores.every((valor) => typeof valor === 'boolean')) return 'sí o no';
    if (!valores.every((valor) => typeof valor === 'string')) return 'mixta';
    if (FECHAS.some((formato) => valores.every((valor) => formato.test(valor)))) return 'fecha';
    return valores.every((valor) => NUMERO.test(valor)) ? 'número guardado como texto' : 'texto';
};

const rangoDe = (valores) => valores.reduce(([menor, mayor], valor) => [valor < menor ? valor : menor, valor > mayor ? valor : mayor], [valores[0], valores[0]]);

// Una entrada por columna: { columna, descripcion, tipo, esClave, conDato, total, rango: [mín, máx] o null, distintos, ejemplo }.
// El rango va solo donde tiene sentido ordenar: números y fechas año-mes-día.
export const esquemaDe = ({ columnas, filas, claves }, descripciones) => columnas.map((columna, i) => {
    const valores = filas.map((fila) => fila[i]).filter((valor) => !SIN_DATO.has(valor));
    const tipo = tipoDe(valores);
    const ordenables = tipo.startsWith('número') ? valores.map(Number) : tipo === 'fecha' && FECHAS[0].test(valores[0]) ? valores : null;
    return {
        columna,
        descripcion: descripcionDe(columna, descripciones),
        tipo,
        esClave: claves.includes(columna),
        conDato: valores.length,
        total: filas.length,
        rango: ordenables && rangoDe(ordenables),
        distintos: new Set(valores).size,
        ejemplo: valores.at(-1) ?? null
    };
});

const claveDe = (id) => id.split('/').pop();
const esSerie = ({ columnas }) => columnas.length === 2 && columnas[0] === 'date' && columnas[1] === 'value';

// Junta varias tablas en una: [{ id, tabla }] -> { tabla, otras }.
//   - Las series quedan una al lado de la otra, con una fila por fecha y una columna por serie.
//   - Si ninguna es una serie (las respuestas originales de una fuente), quedan una bajo la otra y la columna `tabla` dice de cuál es
//     cada fila.
//   - `otras`: ids de las que no se pueden juntar, porque tienen otra forma.
export const unirTablas = (lista) => {
    const series = lista.filter(({ tabla }) => esSerie(tabla));
    if (series.length) {
        const columnas = ['date', ...series.map(({ id }) => claveDe(id))];
        const filas = new Map();
        series.forEach(({ tabla }, i) => tabla.filas.forEach(([fecha, valor]) => {
            if (!filas.has(fecha)) filas.set(fecha, [fecha, ...series.map(() => null)]);
            filas.get(fecha)[i + 1] = valor;
        }));
        return {
            tabla: { columnas, filas: [...filas.values()].sort((a, b) => (a[0] < b[0] ? -1 : 1)), claves: ['date'] },
            otras: lista.filter(({ tabla }) => !esSerie(tabla)).map(({ id }) => id)
        };
    }
    const propias = [...new Set(lista.flatMap(({ tabla }) => tabla.columnas))];
    return {
        tabla: {
            columnas: ['tabla', ...propias],
            filas: lista.flatMap(({ id, tabla }) => {
                const posiciones = propias.map((columna) => tabla.columnas.indexOf(columna));
                return tabla.filas.map((fila) => [claveDe(id), ...posiciones.map((posicion) => fila[posicion] ?? null)]);
            }),
            claves: ['tabla', ...new Set(lista.flatMap(({ tabla }) => tabla.claves))]
        },
        otras: []
    };
};
