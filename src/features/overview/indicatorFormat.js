// Unidad y formato de cada indicador.
import { formatMonthLabelSpace, formatNumber, parseDateParts } from '../../shared/utils/format';
import { MONTHS_SHORT } from '../../shared/utils/dates';

const PERCENT_INDICATORS = new Set(['ipc', 'desempleo']);
const CURRENCY_INDICATORS = new Set(['dolar', 'cobre']);

// Decimales con que se muestra cada indicador: el cobre, dos, como en la portada (US$ 5,45 la libra).
export const decimalsOf = (indicatorId) => (indicatorId === 'cobre' ? 2 : 1);

export const DEFAULT_RANGE = '1y';
export const YOY_ELIGIBLE = new Set(['imacec', 'cobre', 'dolar']);

// ¿La serie mostrada ya es un porcentaje? (cambios en pp en vez de %)
export const isPercentUnit = (indicatorId, yoy) => yoy || PERCENT_INDICATORS.has(indicatorId);

// '4,1%', '$984,8' o '109,1' según el indicador; con variación en 12 meses siempre en %.
export const formatIndicatorValue = (indicatorId, value, yoy = false) => {
    if (value === null || value === undefined || Number.isNaN(value)) return '';
    const formatted = formatNumber(value, yoy ? 1 : decimalsOf(indicatorId));
    if (isPercentUnit(indicatorId, yoy)) return `${formatted}%`;
    if (CURRENCY_INDICATORS.has(indicatorId)) return `$${formatted}`;
    return formatted;
};

export const axisUnit = (indicatorId, yoy) => {
    if (isPercentUnit(indicatorId, yoy)) return { suffix: '%' };
    if (CURRENCY_INDICATORS.has(indicatorId)) return { prefix: '$' };
    return {};
};

// Fechas de los extremos del minigráfico de cada tarjeta, en un mismo formato (issue #90):
// "oct 2025" y "oct 2026" en series mensuales, "22 dic 2025" y "21 dic 2026" en diarias.
// Una serie es diaria si sus dos últimos puntos están a menos de 20 días.
const DAY_MS = 24 * 60 * 60 * 1000;

const formatDayMonthYear = (date) => {
    const parts = parseDateParts(date);
    if (!parts || !parts.day || !parts.month) return '';
    return `${parts.day} ${MONTHS_SHORT[parts.month - 1]} ${parts.year}`;
};

export const cardEdgeDates = (data) => {
    if (!data?.length) return null;
    const first = data[0].date;
    const last = data[data.length - 1].date;
    const previous = data.length > 1 ? data[data.length - 2].date : null;
    const daily = Boolean(previous) && (Date.parse(last) - Date.parse(previous)) < 20 * DAY_MS;
    const format = daily ? formatDayMonthYear : formatMonthLabelSpace;
    return { start: format(first), end: format(last) };
};
