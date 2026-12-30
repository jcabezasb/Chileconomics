// Cálculos para la tabla de series de tiempo: frecuencia, agrupación por período y variaciones.
import { formatNumber } from './format';
import { MONTHS_SHORT } from './dates';

export const FREQUENCY_ORDER = ['day', 'month', 'quarter', 'year'];

export const FREQUENCY_LABELS = {
    day: { option: 'Día', previous: 'vs día anterior', aggregate: 'cada día' },
    month: { option: 'Mes', previous: 'vs mes anterior', aggregate: 'cada mes' },
    quarter: { option: 'Trimestre', previous: 'vs trim. anterior', aggregate: 'cada trimestre' },
    year: { option: 'Año', previous: 'vs año anterior', aggregate: 'cada año' }
};

// Frecuencia nativa según las fechas: diaria si hay días distintos de 01; anual si solo hay enero;
// trimestral si solo hay meses 01/04/07/10; mensual en otro caso.
export const detectFrequency = (rows) => {
    const dates = (rows || []).map((row) => row.date).filter(Boolean);
    if (!dates.length) return 'day';
    if (dates.some((date) => date.slice(8, 10) !== '01')) return 'day';
    const months = new Set(dates.map((date) => date.slice(5, 7)));
    if (months.size === 1 && months.has('01') && dates.length > 1) return 'year';
    if ([...months].every((month) => ['01', '04', '07', '10'].includes(month))) return 'quarter';
    return 'month';
};

// Clave del período al que pertenece una fecha ('2026-10-09' -> mes '2026-10', trimestre '2026-T4', año '2026').
export const periodKey = (date, frequency) => {
    const year = date.slice(0, 4);
    const month = Number(date.slice(5, 7));
    if (frequency === 'day') return date;
    if (frequency === 'month') return date.slice(0, 7);
    if (frequency === 'quarter') return `${year}-T${Math.ceil(month / 3)}`;
    return year;
};

export const formatPeriod = (key, frequency) => {
    if (frequency === 'year') return key;
    if (frequency === 'quarter') return `${key.slice(6)}T ${key.slice(0, 4)}`;
    const month = MONTHS_SHORT[Number(key.slice(5, 7)) - 1];
    if (frequency === 'month') return `${month} ${key.slice(0, 4)}`;
    return `${Number(key.slice(8, 10))} ${month} ${key.slice(0, 4)}`;
};

// Mismo período un año antes ('2026-10' -> '2025-10', '2026-T4' -> '2025-T4').
const previousYearKey = (key) => `${Number(key.slice(0, 4)) - 1}${key.slice(4)}`;

const monthName = (month) => MONTHS_SHORT[month - 1];
const quarterName = (month) => `${Math.ceil(month / 3)}T`;

// Qué parte de un período tiene datos: '' si está completo; 'ene–sep', '1T–3T' u '11 de 12 meses' (con un hueco) si no.
// Se cuentan meses, o trimestres en una serie trimestral. Un mes de una serie diaria se da por completo.
const partialCoverage = (dates, frequency, native) => {
    if (frequency !== 'year' && frequency !== 'quarter') return '';
    const quarterly = native === 'quarter';
    const step = quarterly ? 3 : 1;
    const expected = (frequency === 'year' ? 12 : 3) / step;
    const months = [...new Set(dates.map((date) => Number(date.slice(5, 7))))].sort((a, b) => a - b);
    if (!months.length || months.length >= expected) return '';
    const [first, last] = [months[0], months.at(-1)];
    if ((last - first) / step + 1 !== months.length) return `${months.length} de ${expected} ${quarterly ? 'trimestres' : 'meses'}`;
    const name = quarterly ? quarterName : monthName;
    return first === last ? name(first) : `${name(first)}–${name(last)}`;
};

// Agrupa filas [{ date, a, b }] por período: promedio, suma o último valor de cada columna. `partial` dice qué parte del
// período tiene datos cuando está incompleto (el año en curso, o el primero de una serie que parte a mitad de año). No aplica al último
// valor, que se lee igual en cualquier mes.
export const groupRows = (rows, keys, frequency, aggregate = 'mean') => {
    const groups = new Map();
    const native = detectFrequency(rows);
    (rows || []).forEach((row) => {
        const key = periodKey(row.date, frequency);
        if (!groups.has(key)) groups.set(key, { key, date: row.date, values: {}, dates: [] });
        const group = groups.get(key);
        group.date = row.date < group.date ? row.date : group.date;
        let hasData = false;
        keys.forEach((column) => {
            const value = Number(row[column]);
            if (row[column] === null || row[column] === undefined || !Number.isFinite(value)) return;
            hasData = true;
            (group.values[column] ||= []).push({ date: row.date, value });
        });
        if (hasData) group.dates.push(row.date);
    });

    const reduce = (points) => {
        if (!points?.length) return null;
        if (aggregate === 'sum') return points.reduce((total, point) => total + point.value, 0);
        if (aggregate === 'last') return [...points].sort((a, b) => a.date.localeCompare(b.date)).at(-1).value;
        return points.reduce((total, point) => total + point.value, 0) / points.length;
    };

    return Array.from(groups.values())
        .sort((a, b) => a.key.localeCompare(b.key))
        .map((group) => ({
            key: group.key,
            date: group.date,
            partial: aggregate === 'last' ? '' : partialCoverage(group.dates, frequency, native),
            ...Object.fromEntries(keys.map((column) => [column, reduce(group.values[column])]))
        }));
};

const change = (value, previous, percentUnit) => {
    if (!Number.isFinite(value) || !Number.isFinite(previous)) return null;
    if (percentUnit) return value - previous;
    return previous ? ((value - previous) / Math.abs(previous)) * 100 : null;
};

// Variación de una columna contra el período anterior y contra el mismo período del año anterior.
// Un período incompleto no se compara: su suma es menor y su promedio no incluye los mismos meses (muchas series tienen
// estacionalidad). En series diarias, si ese día del año anterior no tuvo dato se busca hasta 7 días antes.
export const addChanges = (rows, column, frequency, percentUnit) => {
    const comparable = (row) => (row && !row.partial ? row[column] : null);
    const byKey = new Map(rows.map((row) => [row.key, comparable(row)]));
    const sameDayLastYear = (key) => {
        const target = new Date(`${previousYearKey(key)}T00:00:00Z`);
        for (let back = 0; back <= 7; back += 1) {
            const candidate = new Date(target.getTime() - back * 86400000).toISOString().slice(0, 10);
            if (byKey.has(candidate)) return byKey.get(candidate);
        }
        return null;
    };
    return rows.map((row, index) => {
        const current = comparable(row);
        const previous = comparable(rows[index - 1]);
        const lastYear = frequency === 'day' ? sameDayLastYear(row.key) : byKey.get(previousYearKey(row.key));
        return {
            ...row,
            change: change(current, previous, percentUnit),
            yoy: frequency === 'year' ? null : change(current, lastYear ?? null, percentUnit)
        };
    });
};

// Redondea a 1 decimal antes de decidir el signo: -0,04 se muestra como 0,0 (sin flecha ni '−').
export const roundChange = (value) => (Number.isFinite(value) ? (Math.sign(value) * Math.round(Math.abs(value) * 10)) / 10 : null);

export const formatChange = (value, percentUnit) => {
    const rounded = roundChange(value);
    if (rounded === null) return '';
    const sign = rounded > 0 ? '+' : rounded < 0 ? '−' : '';
    return `${sign}${formatNumber(Math.abs(rounded), 1)}${percentUnit ? ' pp' : '%'}`;
};

// Tabla como texto separado por tabuladores (se pega directo en Excel o Google Sheets).
export const toTsv = (header, rows) => [header, ...rows].map((cells) => cells.join('\t')).join('\n');
