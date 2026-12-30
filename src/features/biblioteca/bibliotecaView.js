// Estanterías y libros de la sección Biblioteca, desde biblioteca.json (lo escribe python/biblioteca.py con las fichas
// de biblioteca/). Funciones puras.
import { MONTHS_LONG, MONTHS_SHORT } from '../../shared/utils/dates';
import { formatNumber } from '../../shared/utils/format';
import { decodificarHash } from '../../shared/utils/hash';
import { INDICADORES_PORTADA, SERIE_DE_PAGINA } from '../../app/linea/series';

const MESES = MONTHS_LONG.join('|');
const PERIODO = new RegExp(`,?\\s+((?:(?:${MESES})(?:-(?:${MESES}))?|\\w+ (?:trimestre|semestre))) (\\d{4})$`, 'i');
const mesCorto = (texto) => texto.split('-').map((mes) => MONTHS_SHORT[MONTHS_LONG.indexOf(mes.toLowerCase())]).join('-');

// Lo que va escrito en el lomo: 'Boletín del IPC, noviembre 2026' -> { titulo: 'Boletín del IPC', periodo: 'nov', anio: '2026' }.
// Sin período en el nombre, va el mes de publicación.
export const lomoDe = ({ nombre_corto: nombre, fecha }) => {
    const calce = nombre.match(PERIODO);
    if (!calce) return { titulo: nombre, periodo: MONTHS_SHORT[Number(fecha.slice(5, 7)) - 1], anio: fecha.slice(0, 4) };
    const [entero, periodo, anio] = calce;
    return {
        titulo: nombre.slice(0, -entero.length).replace(/ \([^)]+\)$/, ''), // la sigla ya está en la placa de la estantería
        periodo: / /.test(periodo) ? periodo.replace(/ (trim|sem)estre$/i, ' $1.') : mesCorto(periodo),
        anio
    };
};

// El grosor del lomo crece con las páginas del documento, con un mínimo para que quepan el título y la fecha. En px.
const LETRAS_POR_LINEA = 20;
export const grosorDe = ({ paginas }, { titulo, periodo }) => Math.round(Math.max(
    36 + Math.min(paginas, 240) * 0.2,
    Math.ceil(titulo.length / LETRAS_POR_LINEA) * 15 + 6,
    periodo.length * 6 + 6
));

const sinTildes = (texto) => String(texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const palabrasDe = (busqueda) => sinTildes(busqueda).split(/\s+/).filter(Boolean);

// Ideas de un documento que contienen todas las palabras buscadas: [{ tema, texto, paginas }].
export const ideasCon = (documento, busqueda, tema = '') => {
    const palabras = palabrasDe(busqueda);
    return Object.entries(documento.temas)
        .filter(([id]) => !tema || id === tema)
        .flatMap(([id, ideas]) => ideas.map((idea) => ({ ...idea, tema: id })))
        .filter(({ texto }) => palabras.every((palabra) => sinTildes(texto).includes(palabra)));
};

// Un documento pasa el filtro si habla del tema y lo buscado está en su nombre o en alguna de sus ideas.
export const pasaFiltro = (documento, { busqueda = '', tema = '' }) => {
    if (tema && !documento.temas[tema]) return false;
    const nombre = sinTildes(`${documento.titulo} ${documento.nombre_corto} ${documento.institucion}`);
    return palabrasDe(busqueda).every((palabra) => nombre.includes(palabra)) || ideasCon(documento, busqueda, tema).length > 0;
};

// El dato que ilustra un documento: la serie de su primer tema, hasta el mes anterior a su publicación.
const DESCRIPCIONES = Object.fromEntries([...INDICADORES_PORTADA, ...Object.values(SERIE_DE_PAGINA)].map((serie) => [serie.clave, serie]));
const MAXIMO_PUNTOS = 60;

export const curvaDe = (documento, graficoPorTema, series) => {
    const descripcion = DESCRIPCIONES[graficoPorTema[Object.keys(documento.temas)[0]]];
    const puntos = (series?.[descripcion?.clave] || [])
        .filter(({ date, value }) => Number.isFinite(value) && date.slice(0, 7) < documento.fecha.slice(0, 7));
    return puntos.length > 1 ? { ...descripcion, puntos: puntos.slice(-MAXIMO_PUNTOS) } : null;
};

export const textoDelDato = ({ puntos, antes = '', despues = '', decimales, frecuencia }) => {
    const { date, value } = puntos.at(-1);
    const [anio, mes] = date.split('-');
    const cuando = frecuencia === 'A' ? anio : `${MONTHS_LONG[Number(mes) - 1]} de ${anio}`;
    return { valor: `${antes}${formatNumber(value, decimales)}${despues}`, cuando };
};

const MINIMO_PARA_NIVELES = 6;

// Una estantería por institución, la que tiene más documentos primero; dentro, los libros del más antiguo al más nuevo.
// Si todos sus documentos se ilustran con la misma serie (los IPoM, con la inflación), la trama de cada lomo sube con ese
// dato: `nivel` (0 a 1) por libro y `maximo`, el libro del valor más alto.
export const estanterias = ({ documentos, grafico_por_tema: graficoPorTema }, series) => {
    const porInstitucion = new Map();
    [...documentos].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.id.localeCompare(b.id)).forEach((documento) => {
        const libros = porInstitucion.get(documento.institucion) || [];
        const lomo = lomoDe(documento);
        porInstitucion.set(documento.institucion, [...libros, {
            documento, lomo, grosor: grosorDe(documento, lomo), curva: curvaDe(documento, graficoPorTema, series)
        }]);
    });
    return [...porInstitucion].map(([institucion, libros]) => {
        const anios = libros.map(({ documento }) => documento.fecha.slice(0, 4));
        const estante = { institucion, libros, desde: anios[0], hasta: anios.at(-1) };
        const claves = new Set(libros.map(({ curva }) => curva?.clave));
        const valores = libros.map(({ curva }) => curva?.puntos.at(-1).value);
        if (libros.length < MINIMO_PARA_NIVELES || claves.size > 1 || !valores.every((valor) => valor >= 0)) return estante;
        const maximo = Math.max(...valores);
        return {
            ...estante,
            libros: libros.map((libro, i) => ({ ...libro, nivel: maximo ? valores[i] / maximo : 0 })),
            maximo: libros[valores.indexOf(maximo)]
        };
    }).sort((a, b) => b.libros.length - a.libros.length || a.institucion.localeCompare(b.institucion, 'es'));
};

// [4, 31, 32, 33] -> [{ texto: '4', pagina: 4 }, { texto: '31-33', pagina: 31 }]
export const tramosDePaginas = (paginas) => paginas.reduce((tramos, pagina) => {
    const ultimo = tramos.at(-1);
    if (ultimo && pagina === ultimo.hasta + 1) ultimo.hasta = pagina;
    else tramos.push({ pagina, hasta: pagina });
    return tramos;
}, []).map(({ pagina, hasta }) => ({ pagina, texto: hasta > pagina ? `${pagina}-${hasta}` : String(pagina) }));

// Enlace a una página del PDF oficial (su número no siempre es el impreso); null si no hay un PDF que se abra directo.
export const enlaceAPagina = ({ enlace_pdf: pdf, desfase_pdf: desfase }, pagina) => (pdf ? `${pdf}#page=${pagina + desfase}` : null);

// Resumen de un documento: la primera idea de cada tema.
export const resumenDe = ({ temas }) => Object.entries(temas).map(([tema, [idea]]) => ({ ...idea, tema }));

// '#biblioteca/ipom-2026-12' -> 'ipom-2026-12'
export const libroDesdeHash = (hash) => decodificarHash(hash).match(/^#biblioteca\/([a-z0-9-]+)$/i)?.[1] || '';
export const hashDeLibro = (id = '') => `#biblioteca${id ? `/${id}` : ''}`;
