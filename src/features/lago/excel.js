// Lee los Excel de bronze (DIPRES, IED e IPoM) en el navegador. Un .xlsx es un zip con archivos XML:
// xl/workbook.xml lista las hojas, xl/sharedStrings.xml guarda los textos y cada hoja, sus celdas.
// Se lee solo lo necesario para mostrar los valores (sin formatos, gráficos ni fórmulas).
import { strFromU8, unzipSync } from 'fflate';
import { sinEntidades } from './tablas';

const atributo = (etiqueta, nombre) => {
    const encontrado = etiqueta.match(new RegExp(`(?:^|\\s)${nombre}="([^"]*)"`));
    return encontrado ? sinEntidades(encontrado[1]) : null;
};

const textoDe = (xml) => [...xml.replace(/<rPh[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)]
    .map(([, texto]) => sinEntidades(texto)).join('');

// 'AB' -> 27 (la primera columna es 0)
export const numeroDeColumna = (letras) => [...letras].reduce((n, letra) => n * 26 + letra.charCodeAt(0) - 64, 0) - 1;

// 0 -> 'A', 27 -> 'AB'
export const letraDeColumna = (numero) => (
    numero < 26 ? String.fromCharCode(65 + numero) : letraDeColumna(Math.floor(numero / 26) - 1) + letraDeColumna(numero % 26)
);

const MS_POR_DIA = 86400000;
// Excel guarda las fechas como días desde el 30 de diciembre de 1899. Con hora si no es medianoche.
const fechaExcel = (dias) => {
    const iso = new Date(Date.UTC(1899, 11, 30) + Math.round(dias * MS_POR_DIA)).toISOString();
    return iso.endsWith('T00:00:00.000Z') ? iso.slice(0, 10) : iso.slice(0, 19).replace('T', ' ');
};

// Formatos de celda que son fechas: los propios de Excel (14 a 22) y los definidos en el archivo con d, m o a.
const estilosDeFecha = (xml) => {
    const propios = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22]);
    [...xml.matchAll(/<numFmt\s([^>]*)\/?>/g)].forEach(([, etiqueta]) => {
        const formato = (atributo(etiqueta, 'formatCode') || '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, '');
        if (/[dmyh]/i.test(formato)) propios.add(Number(atributo(etiqueta, 'numFmtId')));
    });
    const celdas = (xml.match(/<cellXfs[\s\S]*?<\/cellXfs>/) || [''])[0];
    return [...celdas.matchAll(/<xf\s([^>]*)>/g)].map(([, etiqueta]) => propios.has(Number(atributo(etiqueta, 'numFmtId'))));
};

// { hojas: ['Total', ...], celdas: (hoja) => [{ celda, fila, columna, valor }] }
export const abrirExcel = (bytes) => {
    const archivos = unzipSync(bytes, { filter: ({ name }) => /^xl\/(workbook|sharedStrings|styles|_rels\/|worksheets\/[^/]+\.xml)/.test(name) });
    const leer = (nombre) => (archivos[nombre] ? strFromU8(archivos[nombre]).replace(/\r\n/g, '\n') : '');
    const textos = [...leer('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)].map(([, xml]) => textoDe(xml || ''));
    const esFecha = estilosDeFecha(leer('xl/styles.xml'));
    const rutas = Object.fromEntries([...leer('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\s([^>]*)>/g)]
        .map(([, etiqueta]) => [atributo(etiqueta, 'Id'), atributo(etiqueta, 'Target')]));
    const hojas = [...leer('xl/workbook.xml').matchAll(/<sheet\s([^>]*)>/g)]
        .map(([, etiqueta]) => ({ nombre: atributo(etiqueta, 'name'), ruta: rutas[atributo(etiqueta, 'r:id')] }))
        .filter(({ ruta }) => ruta?.includes('worksheets/'));

    const valorDe = (etiqueta, contenido) => {
        const tipo = atributo(etiqueta, 't');
        if (tipo === 'inlineStr') return textoDe(contenido);
        const guardado = contenido.match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/)?.[1];
        if (guardado === undefined) return null;
        if (tipo === 's') return textos[Number(guardado)] ?? null;
        if (tipo === 'b') return guardado === '1';
        if (tipo === 'str' || tipo === 'e' || tipo === 'd') return sinEntidades(guardado);
        if (!guardado.trim()) return null; // Number('') es 0: mostraría un dato que no está
        return esFecha[Number(atributo(etiqueta, 's') || 0)] ? fechaExcel(Number(guardado)) : Number(guardado);
    };

    const celdas = (nombre) => {
        const { ruta } = hojas.find((hoja) => hoja.nombre === nombre);
        const xml = leer(ruta.startsWith('/') ? ruta.slice(1) : `xl/${ruta}`);
        return [...xml.matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].flatMap(([, etiqueta, contenido]) => {
            const valor = contenido ? valorDe(etiqueta, contenido) : null;
            if (valor === null || valor === '') return [];
            const celda = atributo(etiqueta, 'r');
            const [, letras, fila] = celda.match(/^([A-Z]+)(\d+)$/);
            return [{ celda, fila: Number(fila), columna: numeroDeColumna(letras), valor }];
        });
    };
    return { hojas: hojas.map(({ nombre }) => nombre), celdas };
};

// Una hoja como se ve en Excel: columnas A, B, C... y el número de cada fila.
export const tablaDeHoja = (libro, hoja) => {
    const porFila = new Map();
    let ancho = 0;
    libro.celdas(hoja).forEach(({ fila, columna, valor }) => {
        if (!porFila.has(fila)) porFila.set(fila, new Map());
        porFila.get(fila).set(columna, valor);
        ancho = Math.max(ancho, columna + 1);
    });
    const letras = Array.from({ length: ancho }, (_, columna) => letraDeColumna(columna));
    return {
        columnas: ['fila', ...letras],
        filas: [...porFila].map(([fila, valores]) => [fila, ...letras.map((_, columna) => valores.get(columna) ?? null)]),
        claves: ['fila'],
        planilla: true // las celdas vacías se dejan en blanco, como en Excel
    };
};

// Todo el libro, una fila por celda con dato: sirve para comparar dos versiones.
export const tablaDeCeldas = (libro) => ({
    columnas: ['hoja', 'celda', 'valor'],
    filas: libro.hojas.flatMap((hoja) => libro.celdas(hoja).map(({ celda, valor }) => [hoja, celda, valor])),
    claves: ['hoja', 'celda']
});
