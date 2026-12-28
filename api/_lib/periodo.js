// Entiende el período de una pregunta: "entre may 2020 y ago 2022", "en 2021", "desde 2019", "los últimos 5 años".
// Devuelve { desde, hasta, explicito } en AAAA-MM-DD, según hasta dónde llegan los datos de la serie.
import { sinTildes } from './texto.js';

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MES = '(ene(?:ro)?|feb(?:rero)?|mar(?:zo)?|abr(?:il)?|may(?:o)?|jun(?:io)?|jul(?:io)?|ago(?:sto)?|sep(?:t|tiembre)?|oct(?:ubre)?|nov(?:iembre)?|dic(?:iembre)?)';
const ANIO = '((?:19|20)\\d{2})';
const TRIMESTRE = '(?:t([1-4])|(primer|segundo|tercer|cuarto)\\s+trimestre)\\s+(?:del?\\s+)?(?:ano\\s+)?';
const ORDINALES = ['primer', 'segundo', 'tercer', 'cuarto'];
// "2000 pesos" o "$2000" es un monto, no un año.
const NO_ES_MONTO = '(?!\\s*(?:%|pesos|dolares|euros|millones|mil\\b|puntos|uf\\b))';
const FECHAS = new RegExp(`(?:\\b${MES}\\.?\\s+(?:del?\\s+)?|\\b${TRIMESTRE})?(?<!\\$\\s?)\\b${ANIO}\\b${NO_ES_MONTO}`, 'g');
const NUMEROS = {
    un: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12,
    quince: 15, dieciocho: 18, veinte: 20, veinticuatro: 24, treinta: 30
};
const RELATIVO = new RegExp(`\\bultim[oa]s?\\s+(?:(\\d{1,2}|${Object.keys(NUMEROS).join('|')})\\s+)?(anos?|mes(?:es)?|decadas?)\\b`);

const dos = (n) => String(n).padStart(2, '0');
const finDeMes = (anio, mes) => `${anio}-${dos(mes)}-31`;

export const sumarMeses = (fecha, meses) => {
    const total = Number(fecha.slice(0, 4)) * 12 + Number(fecha.slice(5, 7)) - 1 + meses;
    return `${Math.floor(total / 12)}-${dos((total % 12) + 1)}${fecha.slice(7)}`;
};

// Cada fecha nombrada, con su primer y su último día.
const fechasDe = (texto) => {
    const fechas = [...texto.matchAll(FECHAS)].map(([, mes, numero, ordinal, anio]) => {
        const trimestre = Number(numero) || ORDINALES.indexOf(ordinal) + 1;
        if (mes) {
            const m = MESES.indexOf(mes.slice(0, 3)) + 1;
            return { inicio: `${anio}-${dos(m)}-01`, fin: finDeMes(anio, m), tipo: 'mes' };
        }
        if (trimestre) {
            const m = trimestre * 3;
            return { inicio: `${anio}-${dos(m - 2)}-01`, fin: finDeMes(anio, m), tipo: 'trimestre' };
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

export const periodoDe = (pregunta, ultimo, hoy = ultimo) => {
    const texto = sinTildes(pregunta);
    const fechas = fechasDe(texto);
    if (fechas.length > 1) return { desde: fechas[0].inicio, hasta: fechas.at(-1).fin, explicito: true };
    if (fechas.length === 1) {
        const [{ inicio, fin, tipo }] = fechas;
        if (/\b(desde|a partir de)\b/.test(texto)) return { desde: inicio, hasta: ultimo, explicito: true };
        // "En 2021": cómo cambió durante el año, contra el cierre del anterior. "En agosto de 2022": contra un año antes.
        return { desde: tipo === 'anio' ? `${Number(inicio.slice(0, 4)) - 1}-12-31` : sumarMeses(inicio, -12), hasta: fin, explicito: true };
    }
    const relativo = texto.match(RELATIVO);
    if (relativo) {
        const cuantos = Number(relativo[1]) || NUMEROS[relativo[1]] || 1;
        const meses = relativo[2].startsWith('mes') ? cuantos : cuantos * (relativo[2].startsWith('decada') ? 120 : 12);
        return { desde: sumarMeses(ultimo, -meses), hasta: ultimo, explicito: true };
    }
    if (/\b(este ano|en lo que va|lo que va del ano)\b/.test(texto)) {
        // El año es el de hoy: en enero el último dato todavía puede ser de diciembre, y ese ya no es "este año".
        return { desde: `${Number(hoy.slice(0, 4)) - 1}-12-31`, hasta: ultimo, explicito: true };
    }
    return { desde: sumarMeses(ultimo, -12), hasta: ultimo, explicito: false };
};

/** "¿Y cuánto ha crecido desde entonces?": cambia "entonces" por la fecha de la pregunta anterior ("desde 2010"). */
export const conFechaAnterior = (pregunta, anterior) => {
    const entonces = /\bdesde (entonces|esa fecha|es[ea] (ano|mes|trimestre))\b/;
    const fecha = fechasDe(sinTildes(anterior || '')).at(-1);
    if (!fecha || !entonces.test(sinTildes(pregunta))) return pregunta;
    const [anio, mes] = fecha.inicio.split('-');
    return sinTildes(pregunta).replace(entonces, `desde ${fecha.tipo === 'anio' ? '' : `${MESES[Number(mes) - 1]} `}${anio}`);
};
