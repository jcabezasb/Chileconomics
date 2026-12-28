// Convierte cualquier archivo del lago en una tabla para mostrarla, compararla con otra versión y bajarla
// como CSV. Funciones puras: no piden nada a la red.
//
// Tabla: { columnas: ['date', 'value'], filas: [['2026-01-01', 3.4], ...], claves: ['date'] }
//   `claves` son las columnas que identifican una fila (la fecha, el país y el año...); el resto son sus
//   valores. Con ellas se sabe si entre dos versiones una fila es nueva, cambió o ya no está.
// Los nombres de las columnas son los del archivo: aquí se muestra el dato tal como está guardado.

import { expandir } from '../../data/gold/compacto';

const VALORES = new Set(['valor', 'minimo', 'maximo']); // las mismas de python/lago/revisiones.py

const esObjeto = (valor) => valor !== null && typeof valor === 'object' && !Array.isArray(valor);

// { country: { id: 'CL' } } -> { 'country.id': 'CL' }
const aplanar = (objeto, prefijo = '') => Object.entries(objeto).reduce((plano, [campo, valor]) => (
    esObjeto(valor)
        ? Object.assign(plano, aplanar(valor, `${prefijo}${campo}.`))
        : Object.assign(plano, { [`${prefijo}${campo}`]: Array.isArray(valor) ? JSON.stringify(valor) : valor })
), {});

const desdeObjetos = (objetos, claves, columnasFijas) => {
    const planos = objetos.map((objeto) => aplanar(objeto));
    const columnas = columnasFijas || [...new Set(planos.flatMap((plano) => Object.keys(plano)))];
    return {
        columnas,
        filas: planos.map((plano) => columnas.map((columna) => plano[columna] ?? null)),
        claves: claves.filter((clave) => columnas.includes(clave))
    };
};

// Para los JSON con varios niveles (por ejemplo, la inversión por continente y país): una fila por dato, con
// el camino para llegar a él ("inward.flows.total[3]").
const desdeArbol = (contenido) => {
    const filas = [];
    const recorrer = (valor, ruta) => {
        if (Array.isArray(valor)) valor.forEach((hijo, indice) => recorrer(hijo, `${ruta}[${indice}]`));
        else if (esObjeto(valor)) {
            Object.entries(valor).forEach(([campo, hijo]) => recorrer(hijo, ruta ? `${ruta}.${campo}` : campo));
        } else filas.push([ruta, valor]);
    };
    recorrer(contenido, '');
    return { columnas: ['ruta', 'valor'], filas, claves: ['ruta'] };
};

// Series de gold, que guardan la primera fecha, el paso y los valores: aquí vuelven a ser una fila por fecha.
const esCompacta = (valor) => esObjeto(valor) && Array.isArray(valor.valores) && typeof valor.paso === 'string';
const puntos = (serie) => (serie.desde ? expandir(serie) : []);

export const tablaDesdeJson = (contenido) => {
    if (esCompacta(contenido)) return desdeObjetos(puntos(contenido), ['date'], ['date', 'value']);
    // Paquetes de gold: las series de una sección, juntas.
    const paquete = esObjeto(contenido) ? Object.entries(contenido) : [];
    if (paquete.length && paquete.every(([, serie]) => esCompacta(serie))) {
        return {
            columnas: ['serie', 'date', 'value'],
            filas: paquete.flatMap(([clave, serie]) => puntos(serie).map(({ date, value }) => [clave, date, value])),
            claves: ['serie', 'date']
        };
    }
    // Series de silver.
    if (Array.isArray(contenido?.datos)) return desdeObjetos(contenido.datos, ['date'], ['date', 'value']);
    // Tablas de silver.
    if (Array.isArray(contenido?.registros) && Array.isArray(contenido.columnas)) {
        const { columnas, registros } = contenido;
        const dimensiones = columnas.filter((columna) => !VALORES.has(columna));
        // Sin columnas de valores es un listado: su primera columna es el identificador.
        const claves = dimensiones.length < columnas.length ? dimensiones : columnas.slice(0, 1);
        return desdeObjetos(registros, claves, columnas);
    }
    // Respuestas de las API: Banco Central, Fed de Nueva York y Banco Mundial.
    if (Array.isArray(contenido?.Series?.Obs)) return desdeObjetos(contenido.Series.Obs, ['indexDateString']);
    if (Array.isArray(contenido?.refRates)) return desdeObjetos(contenido.refRates, ['effectiveDate']);
    if (Array.isArray(contenido) && Array.isArray(contenido[1])) {
        const porAnio = contenido[1].some((fila) => 'date' in fila);
        return desdeObjetos(contenido[1], porAnio ? ['country.id', 'countryiso3code', 'date'] : ['id']);
    }
    // Gold del Banco Mundial: valores por país, alineados con los años.
    if (Array.isArray(contenido?.anios) && esObjeto(contenido.valores)) {
        return {
            columnas: ['pais', 'anio', 'valor'],
            filas: Object.entries(contenido.valores).flatMap(([pais, valores]) => (
                contenido.anios.map((anio, indice) => [pais, anio, valores[indice] ?? null])
            )),
            claves: ['pais', 'anio']
        };
    }
    return desdeArbol(contenido);
};

// CSV con comillas ("1 Yr") y separado por comas, como los que entregan el Tesoro y FRED.
export const tablaDesdeCsv = (texto) => {
    const lineas = texto.replace(/^\uFEFF/, '').split(/\r?\n/).filter((linea) => linea.trim());
    const celdas = (linea) => {
        const partes = linea.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map((parte) => parte.replace(/,$/, ''));
        // La expresión encuentra además un final vacío cuando la línea no termina en coma.
        if (!linea.endsWith(',')) partes.pop();
        return partes.map((parte) => (parte.startsWith('"') ? parte.slice(1, -1).replace(/""/g, '"') : parte));
    };
    const [columnas = [], ...filas] = lineas.map(celdas);
    return { columnas, filas: filas.map((fila) => columnas.map((_, i) => fila[i] ?? null)), claves: columnas.slice(0, 1) };
};

const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export const sinEntidades = (texto) => texto.replace(/&(#x?[0-9a-f]+|\w+);/gi, (original, codigo) => {
    if (codigo[0] !== '#') return ENTIDADES[codigo] ?? original;
    const numero = /^#x/i.test(codigo) ? parseInt(codigo.slice(2), 16) : Number(codigo.slice(1));
    return String.fromCodePoint(numero);
});

// XML del FMI (SDMX): una fila por observación, <Obs TIME_PERIOD="1980" OBS_VALUE="7.9"/>.
export const tablaDesdeXml = (texto) => {
    const objetos = [...texto.matchAll(/<(?:\w+:)?Obs\s([^>]*?)\/?>/g)].map(([, atributos]) => (
        Object.fromEntries([...atributos.matchAll(/([\w:.-]+)="([^"]*)"/g)].map(([, campo, valor]) => [campo, sinEntidades(valor)]))
    ));
    return desdeObjetos(objetos, ['TIME_PERIOD']);
};

// La API del Banco Central responde en Latin-1; el resto de los archivos es UTF-8 (igual que decodificar()
// en python/lago/bronze.py).
export const decodificar = (bytes) => {
    try {
        return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
        return new TextDecoder('latin1').decode(bytes);
    }
};

// Tabla de un archivo de texto (los Excel se leen en excel.js).
export const tablaDesdeTexto = (texto, formato) => {
    if (formato === 'csv') return tablaDesdeCsv(texto);
    if (formato === 'xml') return tablaDesdeXml(texto);
    return tablaDesdeJson(JSON.parse(texto));
};

// --- Comparar dos versiones --------------------------------------------------------------------------

const indexar = ({ columnas, filas, claves }) => {
    const posiciones = claves.map((clave) => columnas.indexOf(clave));
    const indice = new Map();
    const repetidas = new Map();
    filas.forEach((fila) => {
        const valores = posiciones.map((posicion) => fila[posicion]);
        const base = JSON.stringify(valores);
        // Si una clave se repite, se distinguen por su orden (la primera con la primera, y así).
        const veces = repetidas.get(base) || 0;
        repetidas.set(base, veces + 1);
        indice.set(`${base}#${veces}`, { valores, fila });
    });
    return indice;
};

// Qué cambió entre dos versiones de una tabla, un cambio por dato:
//   { claves, cambios: [{ tipo: 'nuevo' | 'revisado' | 'eliminado', clave: [...], campo, antes, despues }], cuenta }
// Las filas nuevas o eliminadas traen un cambio por cada columna de valores. `cuenta` es de filas.
export const compararTablas = (antes, despues) => {
    const { claves } = despues;
    const campos = [...new Set([...antes.columnas, ...despues.columnas])].filter((columna) => !claves.includes(columna));
    const valor = (tabla, fila, campo) => (fila ? fila[tabla.columnas.indexOf(campo)] ?? null : null);
    const viejas = indexar({ ...antes, claves });
    const actuales = indexar(despues);
    const cambios = [];
    const cuenta = { nuevo: 0, revisado: 0, eliminado: 0 };

    const anotar = (tipo, clave, vieja, actual) => {
        const distintos = campos.filter((campo) => valor(antes, vieja, campo) !== valor(despues, actual, campo));
        if (tipo === 'revisado' && !distintos.length) return;
        cuenta[tipo] += 1;
        // Una fila nueva sin ningún valor (un feriado sin dato) igual se anota, con el campo vacío.
        const mostrar = distintos.length ? distintos : campos.slice(0, 1);
        (mostrar.length ? mostrar : ['']).forEach((campo) => cambios.push({
            tipo, clave, campo, antes: valor(antes, vieja, campo), despues: valor(despues, actual, campo)
        }));
    };

    actuales.forEach(({ valores, fila }, id) => {
        const vieja = viejas.get(id)?.fila;
        anotar(vieja ? 'revisado' : 'nuevo', valores, vieja, fila);
    });
    viejas.forEach(({ valores, fila }, id) => {
        if (!actuales.has(id)) anotar('eliminado', valores, fila, null);
    });
    return { claves, cambios, cuenta };
};

export const TIPOS_CAMBIO = { nuevo: 'Nuevo', revisado: 'Revisado', eliminado: 'Eliminado' };

// Los cambios como tabla, para mostrarlos y bajarlos igual que los datos.
export const tablaDeCambios = ({ claves, cambios }) => ({
    columnas: ['cambio', ...claves, 'campo', 'antes', 'después'],
    filas: cambios.map(({ tipo, clave, campo, antes, despues }) => [TIPOS_CAMBIO[tipo], ...clave, campo, antes, despues]),
    claves: ['cambio', ...claves, 'campo']
});

// --- CSV ---------------------------------------------------------------------------------------------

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

const celdaCsv = (valor, esDecimal) => {
    if (valor === null || valor === undefined) return '';
    if (typeof valor === 'number') return String(valor).replace('.', ',');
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
