import { MONTHS_SHORT } from '../../shared/utils/dates';

// Datos de la sección de finanzas públicas (funciones puras, con pruebas en fiscalView.test.js).
// Los montos vienen mensuales en millones de pesos. El monto de cada período, el % del PIB y la
// variación real ya vienen calculados en gold (python/calculos.py): aquí solo se arman la vista y
// los textos.

const monthKey = (year, month) => `${year}-${String(month).padStart(2, '0')}`;

// JSON de gold (finanzas_publicas.json) -> { tree, extra, periods, stats, series: { id: Map('2025-03' -> valor) } }
export const prepareFiscalData = (payload) => {
    if (!payload?.series || !payload.start) return null;
    const [startYear, startMonth] = payload.start.split('-').map(Number);
    const series = {};
    Object.entries(payload.series).forEach(([id, values]) => {
        const byMonth = new Map();
        values.forEach((value, offset) => {
            if (value === null || value === undefined) return;
            const index = startMonth - 1 + offset;
            byMonth.set(monthKey(startYear + Math.floor(index / 12), (index % 12) + 1), value);
        });
        series[id] = byMonth;
    });
    return {
        tree: payload.tree || [],
        extra: payload.extra || [],
        source: payload.source,
        sourceUrl: payload.source_url,
        periods: buildPeriods(payload.periods || []),
        stats: payload.stats || {},
        series
    };
};

// Períodos de gold (el año en curso acumulado y los años cerrados) con sus textos.
const buildPeriods = (periods) => periods.map((period) => (
    period.partial
        ? {
            ...period,
            label: `${period.year} (ene–${MONTHS_SHORT[period.months - 1]})`,
            short: `ene–${MONTHS_SHORT[period.months - 1]} ${period.year}`
        }
        : { ...period, label: String(period.year), short: String(period.year) }
));

// Monto, % del PIB y variación real de una partida en un período (null si gold no lo tiene).
export const nodeStats = (data, id, period) => {
    const stats = data.stats[id]?.[period.id] || {};
    return {
        value: stats.value ?? null,
        pctPib: stats.pct_pib ?? null,
        realChange: stats.real_change ?? null
    };
};

const tienePib = (data) => (period) => nodeStats(data, 'ingresos', period).pctPib !== null;

// La sección abre en el período más nuevo que ya tiene % del PIB: la DIPRES publica cada trimestre semanas
// antes que el Banco Central publique el PIB de ese trimestre.
export const periodoInicial = (data) => data.periods.find(tienePib(data)) || data.periods[0];

const TRIMESTRES = ['primer', 'segundo', 'tercer', 'cuarto'];

// Por qué falta el % del PIB del período más nuevo (null si no falta).
export const avisoSinPib = (data) => {
    const [ultimo] = data.periods;
    if (!ultimo || tienePib(data)(ultimo)) return null;
    const trimestre = TRIMESTRES[Math.ceil(ultimo.months / 3) - 1];
    return `${ultimo.short} aún no tiene % del PIB: el Banco Central todavía no publica el PIB del ${trimestre} trimestre.`;
};

// Árbol con los números del período. share = peso dentro del total de su rama (ingresos o gastos).
export const buildTreeView = (data, period) => {
    const decorate = (node, rootValue, depth) => {
        const stats = nodeStats(data, node.id, period);
        const root = depth === 0 ? stats.value : rootValue;
        return {
            ...node,
            ...stats,
            depth,
            share: stats.value !== null && root ? (stats.value / root) * 100 : null,
            children: (node.children || []).map((child) => decorate(child, root, depth + 1))
        };
    };
    return data.tree.map((node) => decorate(node, null, 0));
};

// Historia anual de una partida: años cerrados y, al final, el año en curso acumulado.
export const buildHistory = (data, id, periods) => (
    [...periods].reverse().map((period) => ({
        label: period.partial ? `${period.year}*` : String(period.year),
        period,
        ...nodeStats(data, id, period)
    }))
);

// Serie mensual de una partida para la tabla ([{ date: 'YYYY-MM-01', value }]).
export const monthlyRows = (data, id) => (
    Array.from(data.series[id]?.entries() || [])
        .map(([key, value]) => ({ date: `${key}-01`, value }))
        .sort((a, b) => a.date.localeCompare(b.date))
);

// Busca una partida del árbol (o de las series extra) por id.
export const findNode = (nodes, id) => {
    for (const node of nodes) {
        if (node.id === id) return node;
        const found = findNode(node.children || [], id);
        if (found) return found;
    }
    return null;
};

// CSV del árbol del período (todas las partidas, abiertas o no). Separador ';' y coma decimal.
export const treeCsv = (tree, formatNumber) => {
    const cell = (value, decimals) => (Number.isFinite(value) ? formatNumber(value, decimals) : '');
    const lines = [];
    const visit = (node) => {
        lines.push([
            `${'  '.repeat(node.depth)}${node.label}`,
            cell(node.value, 0),
            cell(node.pctPib, 2),
            cell(node.realChange, 1)
        ].join(';'));
        (node.children || []).forEach(visit);
    };
    tree.forEach(visit);
    return ['partida;monto_millones_pesos;porcentaje_pib;variacion_real_pct', ...lines].join('\n');
};
