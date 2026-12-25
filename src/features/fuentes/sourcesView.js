import { formatMonthLabelSpace, formatQuarterLabel, parseDateParts } from '../../shared/utils/format';
import { DATOS_SECTIONS } from '../datos/datosSections';
import { SOURCE_GROUPS } from './sourcesCatalog';
import { MONTHS_SHORT } from '../../shared/utils/dates';

const SECTION_LABELS = Object.fromEntries(DATOS_SECTIONS.map(({ id, label }) => [id, label]));

// '2026-10-19' o '2026-10-19 04:22:24' -> '19 oct 2026'.
export const formatDay = (value) => {
    const parts = parseDateParts(String(value || '').slice(0, 10));
    if (!parts?.day) return null;
    return `${parts.day} ${MONTHS_SHORT[parts.month - 1]} ${parts.year}`;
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

// Fecha más reciente entre las últimas observaciones de varias claves ({ clave: 'YYYY-MM-DD' }).
export const latestDate = (dates, keys) => keys.reduce(
    (latest, key) => (dates?.[key] && (!latest || dates[key] > latest) ? dates[key] : latest),
    null
);

// Días sin una revisión exitosa para marcar una fuente como atrasada (revision.maximo_dias_sin_revisar en
// config/fuentes.yaml, el mismo que usa python/revisar_fuentes.py). Sin el dato no se marca nada.
export const staleDays = (fuentes) => {
    const days = fuentes?.maximo_dias_sin_revisar;
    return Number.isFinite(days) ? days : null;
};

// Días entre la fecha de revisión ('YYYY-MM-DD' o con hora) y hoy. null si no hay fecha.
export const daysSince = (value, today = new Date()) => {
    const parts = parseDateParts(String(value || '').slice(0, 10));
    if (!parts?.day) return null;
    const checked = Date.UTC(parts.year, parts.month - 1, parts.day);
    const now = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
    return Math.round((now - checked) / 86400000);
};

// Grupos de SOURCE_GROUPS con las fechas de cada fila, desde gold/fuentes.json (null: fechas vacías).
export const buildSourceGroups = (fuentes, today = new Date()) => {
    const maxDays = staleDays(fuentes);
    const reviewed = Object.fromEntries((fuentes?.fuentes || []).map((entry) => [entry.fuente, entry.revisada]));
    const buildRow = ({ keys, period, projection, source, note = null, ...row }) => {
        const date = latestDate(fuentes?.ultimo_dato, keys(today.getFullYear()));
        const days = daysSince(reviewed[source], today);
        return {
            ...row,
            note,
            sectionLabel: SECTION_LABELS[row.section] || row.section,
            lastData: projection && date ? `Proyección hasta ${date.slice(0, 4)}` : formatPeriod(date, period),
            checked: formatDay(reviewed[source]),
            stale: days !== null && maxDays !== null && days > maxDays
        };
    };
    return SOURCE_GROUPS.map((group) => ({ ...group, rows: group.rows.map(buildRow) }));
};
