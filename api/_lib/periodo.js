// Entiende el período de una pregunta: "entre may 2020 y ago 2022", "en 2021", "desde 2019", "los últimos 5 años".
// Devuelve { desde, hasta, explicito } en AAAA-MM-DD, según hasta dónde llegan los datos de la serie.
import { sinTildes } from './texto.js';

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MES = '(ene(?:ro)?|feb(?:rero)?|mar(?:zo)?|abr(?:il)?|may(?:o)?|jun(?:io)?|jul(?:io)?|ago(?:sto)?|sep(?:t|tiembre)?|oct(?:ubre)?|nov(?:iembre)?|dic(?:iembre)?)';
const ANIO = '((?:19|20)\\d{2})';
const FECHAS = new RegExp(`(?:\\b${MES}\\.?\\s+(?:del?\\s+)?|\\bt([1-4])\\s+)?\\b${ANIO}\\b`, 'g');
const NUMEROS = { un: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, diez: 10, quince: 15, veinte: 20 };

const dos = (n) => String(n).padStart(2, '0');
const finDeMes = (anio, mes) => `${anio}-${dos(mes)}-31`;

export const sumarMeses = (fecha, meses) => {
    const total = Number(fecha.slice(0, 4)) * 12 + Number(fecha.slice(5, 7)) - 1 + meses;
    return `${Math.floor(total / 12)}-${dos((total % 12) + 1)}${fecha.slice(7)}`;
};

// Cada fecha nombrada, con su primer y su último día.
const fechasDe = (texto) => {
    const fechas = [...texto.matchAll(FECHAS)].map(([, mes, trimestre, anio]) => {
        if (mes) {
            const m = MESES.indexOf(mes.slice(0, 3)) + 1;
            return { inicio: `${anio}-${dos(m)}-01`, fin: finDeMes(anio, m), tipo: 'mes' };
        }
        if (trimestre) {
            const m = Number(trimestre) * 3;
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

export const periodoDe = (pregunta, ultimo) => {
    const texto = sinTildes(pregunta);
    const fechas = fechasDe(texto);
    if (fechas.length > 1) return { desde: fechas[0].inicio, hasta: fechas.at(-1).fin, explicito: true };
    if (fechas.length === 1) {
        const [{ inicio, fin, tipo }] = fechas;
        if (/\b(desde|a partir de)\b/.test(texto)) return { desde: inicio, hasta: ultimo, explicito: true };
        // "En 2021": cómo cambió durante el año, contra el cierre del anterior. "En agosto de 2022": contra un año antes.
        return { desde: tipo === 'anio' ? `${Number(inicio.slice(0, 4)) - 1}-12-31` : sumarMeses(inicio, -12), hasta: fin, explicito: true };
    }
    const relativo = texto.match(/\bultim[oa]s?\s+(\d{1,2}|un|dos|tres|cuatro|cinco|seis|diez|quince|veinte)?\s*(anos?|mes(?:es)?|decada)\b/);
    if (relativo) {
        const cuantos = Number(relativo[1]) || NUMEROS[relativo[1]] || 1;
        const meses = relativo[2].startsWith('mes') ? cuantos : cuantos * (relativo[2] === 'decada' ? 120 : 12);
        return { desde: sumarMeses(ultimo, -meses), hasta: ultimo, explicito: true };
    }
    if (/\b(este ano|en lo que va|lo que va del ano)\b/.test(texto)) {
        return { desde: `${Number(ultimo.slice(0, 4)) - 1}-12-31`, hasta: ultimo, explicito: true };
    }
    return { desde: sumarMeses(ultimo, -12), hasta: ultimo, explicito: false };
};
