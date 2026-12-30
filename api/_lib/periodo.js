// Entiende el período de una pregunta: "entre may 2020 y ago 2022", "en 2021", "desde 2019", "el año pasado".
// Devuelve { desde, hasta, explicito } en AAAA-MM-DD, según hasta dónde llegan los datos de la serie; o null si la
// pregunta nombra un tiempo que no entiende ("ayer", "desde la pandemia") o del que aún no hay datos. Es mejor que el
// modelo busque el dato con las herramientas que entregarle el de otras fechas.
import { sinTildes } from './texto.js';

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MES = '(ene(?:ro)?|feb(?:rero)?|mar(?:zo)?|abr(?:il)?|may(?:o)?|jun(?:io)?|jul(?:io)?|ago(?:sto)?|sep(?:t|tiembre)?|oct(?:ubre)?|nov(?:iembre)?|dic(?:iembre)?)';
const ANIO = '((?:19|20)\\d{2})';
const ORDINALES = ['primer', 'segundo', 'tercer', 'cuarto'];
const TRIMESTRE = '(?:t([1-4])|(primer|segundo|tercer|cuarto)\\s+trimestre)\\s+(?:del?\\s+)?(?:ano\\s+)?';
const SEMESTRE = '(?:(primer|segundo)\\s+semestre)\\s+(?:del?\\s+)?(?:ano\\s+)?';
// "2000 pesos" o "$2000" es un monto, no un año.
const NO_ES_MONTO = '(?!\\s*(?:%|pesos|dolares|euros|millones|mil\\b|puntos|uf\\b))';
const FECHAS = new RegExp(`(?:\\b${MES}\\.?\\s+(?:del?\\s+)?|\\b${TRIMESTRE}|\\b${SEMESTRE})?(?<!\\$\\s?)\\b${ANIO}\\b${NO_ES_MONTO}`, 'g');
const NUMEROS = {
    un: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12,
    quince: 15, dieciocho: 18, veinte: 20, veinticuatro: 24, treinta: 30
};
const RELATIVO = new RegExp(`\\bultim[oa]s?\\s+(?:(\\d{1,2}|${Object.keys(NUMEROS).join('|')})\\s+)?(anos?|mes(?:es)?|trimestres?|semestres?|decadas?)\\b`);
const HACE = new RegExp(`\\bhace\\s+(?:(?:como|unos|unas|casi|mas de)\\s+)?(\\d{1,2}|${Object.keys(NUMEROS).join('|')})\\s+(anos?|mes(?:es)?|trimestres?|semestres?|decadas?)\\b`);
const MESES_POR_UNIDAD = { mes: 1, tri: 3, sem: 6, ano: 12, dec: 120 };

const dos = (n) => String(n).padStart(2, '0');
const finDeMes = (anio, mes) => `${anio}-${dos(mes)}-31`;

export const sumarMeses = (fecha, meses) => {
    const total = Number(fecha.slice(0, 4)) * 12 + Number(fecha.slice(5, 7)) - 1 + meses;
    return `${Math.floor(total / 12)}-${dos((total % 12) + 1)}${fecha.slice(7)}`;
};

// Día en que termina el período de un dato: el PIB de julio de 2026 es el del tercer trimestre.
const cierreDe = (fecha, frecuencia) => {
    if (frecuencia === 'D') return fecha;
    if (frecuencia === 'A') return `${fecha.slice(0, 4)}-12-31`;
    return `${(frecuencia === 'T' ? sumarMeses(fecha, 2) : fecha).slice(0, 7)}-31`;
};

const MES_COMPLETO = 'enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre';
const TIENE_ANIO = new RegExp(`(?<!\\$\\s?)\\b${ANIO}\\b${NO_ES_MONTO}`);
const COMPARA_CON = '(?:respecto (?:de|a)l?|comparad[oa]s? con|en comparacion (?:con|a)l?|frente a|frente al|contra|versus|vs\\.?)';
// "Más alta que el año pasado", "respecto del año pasado": compara con hace 12 meses, que es lo que se mira sin período.
const FRENTE_AL_ANIO_PASADO = new RegExp(`(?:\\b${COMPARA_CON}|\\b(?:mas|menos|mayor|menor|mejor|peor|igual)\\b[^.?,;]*\\bque)\\s+(?:en )?(?:el |del )?ano (?:pasado|anterior)\\b`, 'g');

// Escribe con todas sus letras lo que depende de hoy ("el año pasado" -> "2025", "en marzo" -> "marzo 2026") y las otras
// formas de nombrar un trimestre o semestre ("1T 2023", "2023-T1", "1er trimestre", "S1 2023").
const normalizar = (pregunta, hoy) => {
    const [anioHoy, mesHoy] = hoy.split('-').map(Number);
    let texto = sinTildes(pregunta)
        .replace(/\b([1-4])\s?[tq]\s?[-/]?\s?((?:19|20)\d{2})\b/g, 't$1 $2')
        .replace(/\b((?:19|20)\d{2})\s?[-/]?\s?[tq]([1-4])\b/g, 't$2 $1')
        .replace(/\b[tq]([1-4])\s?[-/]?\s?((?:19|20)\d{2})\b/g, 't$1 $2')
        .replace(/\b(?:([12])\s?s|s([12]))\s?[-/]?\s?((?:19|20)\d{2})\b/g, (_, a, b, anio) => `${ORDINALES[(a || b) - 1]} semestre ${anio}`)
        .replace(/\b([1-4])(?:er|do|ro|to|°|º)?\s+(trimestre|semestre)\b/g, (_, n, que) => `${ORDINALES[n - 1]} ${que}`)
        .replace(/\b(primera|segunda) mitad\b/g, (_, cual) => `${cual.slice(0, -1)}${cual === 'segunda' ? 'o' : ''} semestre`)
        .replace(new RegExp(`\\bultimo (trimestre|semestre)(?=\\s+(?:del?\\s+)?(?:ano\\s+)?${ANIO})`, 'g'), (_, que) => `${que === 'semestre' ? 'segundo' : 'cuarto'} ${que}`)
        .replace(FRENTE_AL_ANIO_PASADO, ' ')
        .replace(/\bano antepasado\b/g, String(anioHoy - 2))
        .replace(/\bano pasado\b/g, String(anioHoy - 1))
        .replace(new RegExp(`\\b(${MES_COMPLETO}|trimestre|semestre) de este ano\\b`, 'g'), `$1 de ${anioHoy}`)
        .replace(/\b(?:el )?mes pasado\b/g, () => {
            const [anio, mes] = sumarMeses(hoy, -1).split('-');
            return `${MESES[Number(mes) - 1]} ${anio}`;
        });
    if (!TIENE_ANIO.test(texto)) {
        texto = texto.replace(/\bano anterior\b/g, String(anioHoy - 1));
    }
    if (TIENE_ANIO.test(texto)) return texto;
    // Un mes sin año es el más reciente que ya empezó. "Entre octubre y marzo": octubre es del año anterior a ese marzo.
    const mesesSueltos = [...texto.matchAll(new RegExp(`\\b(?:${MES_COMPLETO})\\b`, 'g'))].map(([mes]) => MESES.indexOf(mes.slice(0, 3)) + 1);
    let siguiente = null;
    const anios = mesesSueltos.reverse().map((mes) => {
        const reciente = mes <= mesHoy ? anioHoy : anioHoy - 1;
        const anio = siguiente && (reciente > siguiente.anio || (reciente === siguiente.anio && mes > siguiente.mes)) ? reciente - 1 : reciente;
        siguiente = { anio, mes };
        return anio;
    }).reverse();
    return texto.replace(new RegExp(`\\b(${MES_COMPLETO})\\b(?: pasado)?`, 'g'), (_, mes) => `${mes} ${anios.shift()}`);
};

// Tiempos que no se traducen a fechas: ahí no hay período.
const DIA_EXACTO = new RegExp(`\\b(?:\\d{1,2}|primero)\\s+de\\s+${MES}\\b|\\b\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?\\b|\\b\\d{1,2}-\\d{1,2}-\\d{2,4}\\b|\\b\\d{1,2}[/-](?:19|20)\\d{2}\\b|\\b(?:19|20)\\d{2}[/-]\\d{1,2}(?!\\d)`);
const HASTA_UNA_FECHA = new RegExp(`\\b(?:hasta|antes del?|previ[oa]s? al?)\\s+(?:el\\s+|fines de\\s+)?(?:ano\\s+)?(?:${MES}\\s+(?:del?\\s+)?|${TRIMESTRE}|${SEMESTRE})?${ANIO}\\b`);
const PARTE_DE_UN_ANIO = new RegExp(`\\b(?:principios|comienzos|inicios|mediados|(?:primer|ultim)[oa]s\\s+(?:\\w+\\s+)?(?:dias|semanas|meses|trimestres))\\s+del?\\s+(?:ano\\s+)?${ANIO}\\b`);
const NO_SE_ENTIENDE = [
    /\b(?:ayer|anteayer|antier|semanas?|dias|quincena|manana|futuro|largo plazo)\b/,
    /\b(?:est[ea]|est[oa]s) (?:mes|meses|trimestre|semestre|decada|siglo|anos)\b|\ba?\s?(?:principios|comienzos|inicios|mediados) de(?:l| este)? ano\b/,
    /\b(?:mes|trimestre|semestre|decada|siglo|ano) (?:pasad[oa]|anterior)\b/,
    /\bhace\s+(?:como |unos |unas |mas de |casi |un |una )?(?:\d+|poc[oa]s?|vari[oa]s|algun[oa]s|much[oa]s?|cuant[oa]s?|tiempo|rato|dias?|semanas?|siglos?)\b/,
    /\b(?:cuando|historia|historic[oa]s?|record|siglo|entonces|esa fecha|es[ea] (?:ano|mes|trimestre))\b/,
    /\b(?:pandemia|covid|estallido|guerra|dictadura|gobierno de|crisis|desde que|terremoto)\b/,
    /\bultim[oa]s\s+(?:\S+\s+)?(?:anos|trimestres|semestres|decadas)\b/,
    /\b(?:primer|segundo|tercer|cuarto) (?:trimestre|semestre)\b/,
    /\b(?:los|anos) (?:\d0s?|cincuenta|sesenta|setenta|ochenta|noventa)\b|\bdecada\b/,
    /\b(?:subio|bajo|cayo|salto|(?<!tipo de )cambio|vario)\b[^.?]*\bhoy\b/
];
const FUTURO = /\b(?:proxim[oa]s?|subsiguientes?|siguientes?) (?:mes|meses|trimestres?|semestres?|decada|siglo|anos?)\b|\b(?:mes|trimestre|semestre|decada|ano) (?:proximo|siguiente|subsiguiente|que viene|entrante)\b/;
// "Entre 2019 y hoy", "¿es más alto que en 2021?... hoy". "Ahora" solo si va con la fecha: "ahora dime la de 2021" es otra cosa.
const HASTA_HOY = /\b(?:hoy|actualidad|actualmente|a la fecha|el presente|este ano)\b|(?:\d y|\d a|\bcon|\bque|\bhasta) ahora\b/;

// "La década de 2010", "los años 90": sus diez años.
const DECADA = /\b(?:decada del?(?: los)?(?: anos)?|(?:los )?anos)\s+((?:19|20)\d0|[2-9]0)s?\b(?!\s*(?:y|a|,|-)\s*(?:19|20)\d{2})/;
const decadaDe = (texto) => {
    const m = texto.match(DECADA);
    if (!m || (m[1].length === 4 && !m[0].startsWith('decada') && m[1] !== '2000')) return null;
    const inicio = m[1].length === 4 ? Number(m[1]) : 1900 + Number(m[1]);
    return { inicio: `${inicio}-01-01`, fin: `${inicio + 9}-12-31` };
};

// Cada fecha nombrada, con su primer y su último día.
const fechasDe = (texto) => {
    const fechas = [...texto.matchAll(FECHAS)].map(([, mes, numero, ordinal, semestre, anio]) => {
        const trimestre = Number(numero) || ORDINALES.indexOf(ordinal) + 1;
        if (mes) {
            const m = MESES.indexOf(mes.slice(0, 3)) + 1;
            return { inicio: `${anio}-${dos(m)}-01`, fin: finDeMes(anio, m), tipo: 'mes' };
        }
        if (trimestre) {
            const m = trimestre * 3;
            return { inicio: `${anio}-${dos(m - 2)}-01`, fin: finDeMes(anio, m), tipo: 'trimestre' };
        }
        if (semestre) {
            const m = semestre === 'primer' ? 1 : 7;
            return { inicio: `${anio}-${dos(m)}-01`, fin: finDeMes(anio, m + 5), tipo: 'semestre' };
        }
        return { inicio: `${anio}-01-01`, fin: `${anio}-12-31`, tipo: 'anio' };
    });
    // "entre marzo y agosto de 2022": el primer mes toma el año del segundo.
    const mesSuelto = texto.match(new RegExp(`\\b(?:entre|de|desde)\\s+${MES}\\s+(?:y|a|hasta)\\s+${MES}\\s+(?:del?\\s+)?${ANIO}`));
    if (mesSuelto && fechas.length === 1) {
        const m = MESES.indexOf(mesSuelto[1].slice(0, 3)) + 1;
        fechas.unshift({ inicio: `${mesSuelto[3]}-${dos(m)}-01`, fin: finDeMes(mesSuelto[3], m), tipo: 'mes' });
    }
    return fechas.sort((a, b) => a.inicio.localeCompare(b.inicio));
};

/**
 * @param {string} pregunta
 * @param {string} ultimo      fecha del último dato de la serie
 * @param {string} [hoy]
 * @param {string} [frecuencia] 'D', 'M', 'T' o 'A'
 */
export const periodoDe = (pregunta, ultimo, hoy = ultimo, frecuencia = 'M') => {
    const texto = normalizar(pregunta, hoy);
    if ([FUTURO, DIA_EXACTO, PARTE_DE_UN_ANIO].some((patron) => patron.test(texto))) return null;
    const decada = decadaDe(texto);
    if (decada) return { desde: decada.inicio, hasta: decada.fin, explicito: true };
    const fechas = fechasDe(texto);
    // "Hasta 2019" no dice desde cuándo; "desde 2010 hasta 2019", sí.
    if (fechas.length < 2 && HASTA_UNA_FECHA.test(texto)) return null;
    // Un semestre, un trimestre o un mes no se puede mirar en un dato anual.
    if (frecuencia === 'A' && fechas.some((f) => f.tipo !== 'anio')) return null;
    if (fechas[0]?.inicio > cierreDe(ultimo, frecuencia)) return null; // de esa fecha todavía no hay datos
    if (fechas.length > 1) return { desde: fechas[0].inicio, hasta: fechas.at(-1).fin, explicito: true };
    if (fechas.length === 1) {
        const [{ inicio, fin, tipo }] = fechas;
        if (/\b(desde|a partir de)\b/.test(texto) || HASTA_HOY.test(texto)) return { desde: inicio, hasta: ultimo, explicito: true };
        // "En 2021" o "el primer semestre de 2022": cómo cambió en ese tiempo, contra el cierre anterior. Un mes, también, si
        // el dato es diario. "En agosto de 2022" en un dato mensual: contra un año antes.
        const contraElCierre = tipo === 'anio' || tipo === 'semestre' || (tipo === 'mes' && frecuencia === 'D');
        return { desde: contraElCierre ? `${sumarMeses(inicio, -1).slice(0, 7)}-31` : sumarMeses(inicio, -12), hasta: fin, explicito: true };
    }
    const relativo = texto.match(RELATIVO);
    const plural = /s$/.test(relativo?.[2] || '');
    if (relativo && (relativo[1] || !plural || relativo[2] === 'mes')) {
        return { desde: sumarMeses(ultimo, -(Number(relativo[1]) || NUMEROS[relativo[1]] || 1) * MESES_POR_UNIDAD[relativo[2].slice(0, 3)]), hasta: ultimo, explicito: true };
    }
    const hace = texto.match(HACE);
    if (hace) return { desde: sumarMeses(ultimo, -(Number(hace[1]) || NUMEROS[hace[1]]) * MESES_POR_UNIDAD[hace[2].slice(0, 3)]), hasta: ultimo, explicito: true };
    if (/\b(este ano|en lo que va|lo que va del ano)\b/.test(texto)) {
        // El año es el de hoy: en enero el último dato todavía puede ser de diciembre, y ese ya no es "este año".
        return { desde: `${Number(hoy.slice(0, 4)) - 1}-12-31`, hasta: ultimo, explicito: true };
    }
    if (NO_SE_ENTIENDE.some((patron) => patron.test(texto))) return null;
    return { desde: sumarMeses(ultimo, -12), hasta: ultimo, explicito: false };
};

/** "¿Y cuánto ha crecido desde entonces?": cambia "entonces" por la fecha de la pregunta anterior ("desde 2010"). */
export const conFechaAnterior = (pregunta, anterior, hoy) => {
    const entonces = /\bdesde (entonces|esa fecha|es[ea] (ano|mes|trimestre))\b/;
    const fecha = fechasDe(normalizar(anterior || '', hoy)).at(-1);
    if (!fecha || !entonces.test(sinTildes(pregunta))) return pregunta;
    const [anio, mes] = fecha.inicio.split('-');
    return sinTildes(pregunta).replace(entonces, `desde ${fecha.tipo === 'anio' ? '' : `${MESES[Number(mes) - 1]} `}${anio}`);
};
