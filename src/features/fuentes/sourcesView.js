import { formatMonthLabelSpace, formatQuarterLabel, parseDateParts } from '../../shared/utils/format';
import { DATOS_SECTIONS } from '../datos/datosSections';
import { SOURCE_GROUPS } from './sourcesCatalog';

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const SECTION_LABELS = Object.fromEntries(DATOS_SECTIONS.map(({ id, label }) => [id, label]));

// '2026-10-19' o '2026-10-19 04:22:24' -> '19 oct 2026'.
export const formatDay = (value) => {
    const parts = parseDateParts(String(value || '').slice(0, 10));
    if (!parts?.day) return null;
    return `${parts.day} ${MONTHS[parts.month - 1]} ${parts.year}`;
};

// Fecha del último dato según la frecuencia: diaria '19 oct 2026', mensual 'sep 2026',
// trimestral 'T2-2026', anual '2025'.
export const formatPeriod = (date, period) => {
    if (!date) return null;
    if (period === 'D') return formatDay(date);
    if (period === 'M') return formatMonthLabelSpace(date);
    if (period === 'T') return formatQuarterLabel(date);
    return date.slice(0, 4);
};

// Fecha más reciente entre las últimas observaciones de varias series ({ clave: [{ date, value }] }).
export const latestDate = (series, keys) => keys.reduce((latest, key) => {
    const points = series?.[key];
    const last = points?.length ? points[points.length - 1].date : null;
    return last && (!latest || last > latest) ? last : latest;
}, null);

// Igual que python/revisar_fuentes.py: todas las fuentes se revisan a diario, así que más de 3 días
// sin una revisión exitosa significa que algo falla en esa fuente.
export const STALE_DAYS = 3;

// Días entre la fecha de revisión ('YYYY-MM-DD' o con hora) y hoy. null si no hay fecha.
export const daysSince = (value, today = new Date()) => {
    const parts = parseDateParts(String(value || '').slice(0, 10));
    if (!parts?.day) return null;
    const checked = Date.UTC(parts.year, parts.month - 1, parts.day);
    const now = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
    return Math.round((now - checked) / 86400000);
};

const lastVintage = (product) => product?.vintages?.[product.vintages.length - 1] || null;

// Último dato y fecha de revisión (sin formato) de una fila, según el archivo del que sale. null si falta.
const rowDates = (row, data, year) => {
    const { bcch, fiscal, iedPaises, projections, us } = data;
    switch (row.dataset) {
        case 'bcch': {
            const date = latestDate(bcch?.series, row.keys(year));
            const lastData = row.projection && date ? `Proyección hasta ${date.slice(0, 4)}` : formatPeriod(date, row.period);
            return { lastData, checkedAt: bcch?.lastUpdate };
        }
        case 'us':
            return {
                lastData: formatPeriod(latestDate(us?.series, row.keys(year)), 'D'),
                checkedAt: us?.sources?.[row.source]?.checked_at
            };
        case 'dipres':
            return {
                lastData: fiscal?.last_period ? formatMonthLabelSpace(`${fiscal.last_period}-01`) : null,
                checkedAt: fiscal?.checked_at
            };
        case 'iedPaises': {
            const years = iedPaises?.years || [];
            return { lastData: years.length ? String(years[years.length - 1]) : null, checkedAt: iedPaises?.checked_at };
        }
        case 'ipom':
        case 'weo': {
            const product = projections?.[row.dataset];
            return { lastData: formatPeriod(lastVintage(product)?.date, 'M'), checkedAt: product?.checked_at };
        }
        default:
            return { lastData: null, checkedAt: null };
    }
};

// Fecha de revisión con formato y marca de atraso. Sin datos cargados no se marca nada.
const withChecked = ({ lastData, checkedAt }, today) => {
    const days = daysSince(checkedAt, today);
    return { lastData, checked: formatDay(checkedAt), stale: days !== null && days > STALE_DAYS };
};

// Grupos de SOURCE_GROUPS con las fechas de cada fila. data: { bcch: { lastUpdate, series }, fiscal,
// iedPaises, projections, us: { sources, series } } (cualquiera puede faltar: esas fechas quedan en null).
export const buildSourceGroups = (data, today = new Date()) => {
    const year = today.getFullYear();
    return SOURCE_GROUPS.map((group) => ({
        ...group,
        rows: group.rows.map((row) => ({
            id: row.id,
            label: row.label,
            note: row.note || null,
            section: row.section,
            sectionLabel: SECTION_LABELS[row.section] || row.section,
            frequency: row.frequency,
            url: row.url,
            ...withChecked(rowDates(row, data || {}, year), today)
        }))
    }));
};
