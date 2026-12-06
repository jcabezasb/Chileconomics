// Indicadores que muestra la sección Datos: series del Banco Central y, para los cálculos (inflación,
// variación del IMACEC), los indicadores ya calculados de la capa gold.
import { formatDayLabel, formatMonthLabelSpace, formatNumber } from '../../shared/utils/format';
import { INDICATORS, loadIndicator, loadIndicators } from '../gold/indicators';
import { getSeries, getSeriesMap, loadBcchData } from './client';
import { SERIES } from './seriesKeys';

const ONE_DECIMAL = { minimumFractionDigits: 1, maximumFractionDigits: 1 };
const fmt = (value) => formatNumber(value, ONE_DECIMAL);
// '+1,2%' / '-1,2%'; con prefijo de moneda el signo va antes: '+$3,0' / '-$3,0'.
const signed = (value, suffix = '', prefix = '') => (
    prefix
        ? `${value >= 0 ? '+' : '-'}${prefix}${fmt(Math.abs(value))}${suffix}`
        : `${value >= 0 ? '+' : ''}${fmt(value)}${suffix}`
);
const trendOf = (delta) => (delta === null ? 'neutral' : delta >= 0 ? 'up' : 'down');
const lastTwo = (series) => [series[series.length - 1] || null, series[series.length - 2] || null];

const memo = new Map();
const cached = (key, compute) => {
    if (!memo.has(key)) memo.set(key, compute());
    return memo.get(key);
};

// Tarjetas principales: valor más reciente y cambio respecto al dato anterior.
export const getKeyIndicators = () => cached('keyIndicators', async () => {
    const [s, inflacion, imacecVar12m] = await Promise.all([
        getSeriesMap({
            dolar: SERIES.dolar,
            cobre: SERIES.cobre,
            desempleo: SERIES.desempleo,
            imacec: SERIES.imacec
        }),
        loadIndicator(INDICATORS.inflacion),
        loadIndicator(INDICATORS.imacecVar12m)
    ]);

    const [ipcLatest, ipcPrev] = lastTwo(inflacion);
    const [dolarLatest, dolarPrev] = lastTwo(s.dolar);
    const [cobreLatest, cobrePrev] = lastTwo(s.cobre);
    const [desempleoLatest, desempleoPrev] = lastTwo(s.desempleo);
    const [imacecLatest] = lastTwo(s.imacec);
    const [imacecYoY] = lastTwo(imacecVar12m);
    if (!ipcLatest || !dolarLatest || !cobreLatest || !desempleoLatest) return [];

    const ipcDelta = ipcPrev ? ipcLatest.value - ipcPrev.value : null;
    const dolarDelta = dolarPrev ? dolarLatest.value - dolarPrev.value : null;
    const cobreDelta = cobrePrev?.value ? ((cobreLatest.value - cobrePrev.value) / cobrePrev.value) * 100 : null;
    const desempleoDelta = desempleoPrev ? desempleoLatest.value - desempleoPrev.value : null;

    return [
        ...(imacecLatest ? [{
            id: 'imacec',
            title: 'IMACEC',
            subtitle: 'Índice 2018=100',
            value: fmt(imacecLatest.value),
            variation: imacecYoY ? `${signed(imacecYoY.value, '%')} YoY` : '',
            trend: imacecYoY ? trendOf(imacecYoY.value) : 'neutral',
            period: formatMonthLabelSpace(imacecLatest.date),
            description: 'Indicador Mensual de Actividad Económica'
        }] : []),
        {
            id: 'ipc',
            title: 'IPC',
            subtitle: 'Var. % en 12 meses',
            value: `${fmt(ipcLatest.value)}%`,
            variation: ipcDelta === null ? '' : signed(ipcDelta, '%'),
            trend: trendOf(ipcDelta),
            period: formatMonthLabelSpace(ipcLatest.date),
            description: 'Inflacion anual'
        },
        {
            id: 'dolar',
            title: 'Tipo de cambio',
            subtitle: 'CLP/USD',
            value: `$${fmt(dolarLatest.value)}`,
            variation: dolarDelta === null ? '' : signed(dolarDelta, '', '$'),
            trend: trendOf(dolarDelta),
            period: formatDayLabel(dolarLatest.date) || 'Hoy',
            description: 'Tipo de cambio USD/CLP'
        },
        {
            id: 'cobre',
            title: 'Cobre',
            subtitle: 'USD por libra',
            value: `$${fmt(cobreLatest.value)}`,
            variation: cobreDelta === null ? '' : signed(cobreDelta, '%'),
            trend: trendOf(cobreDelta),
            period: formatDayLabel(cobreLatest.date) || 'Hoy',
            description: 'USD/Libra Bolsa Metales'
        },
        {
            id: 'desempleo',
            title: 'Desempleo',
            subtitle: '% de FT',
            value: `${fmt(desempleoLatest.value)}%`,
            variation: desempleoDelta === null ? '' : signed(desempleoDelta, 'pp'),
            trend: trendOf(desempleoDelta),
            period: formatMonthLabelSpace(desempleoLatest.date),
            description: 'Tasa de desocupación nacional'
        }
    ];
});

// Serie principal de cada tarjeta. El IPC se muestra como inflación (variación en 12 meses, de gold).
export const getChartData = (indicatorId) => cached(`chart:${indicatorId}`, async () => {
    switch (indicatorId) {
        case 'ipc': return loadIndicator(INDICATORS.inflacion);
        case 'imacec': return getSeries(SERIES.imacec);
        case 'dolar': return getSeries(SERIES.dolar);
        case 'cobre': return getSeries(SERIES.cobre);
        case 'desempleo': return getSeries(SERIES.desempleo);
        default: return [];
    }
});

// Variación en 12 meses de la serie principal (selector "Var. 12m" del detalle), desde gold.
const CHART_SERIES = { imacec: SERIES.imacec, dolar: SERIES.dolar, cobre: SERIES.cobre };
export const getChartVar12m = (indicatorId) => cached(`chart12m:${indicatorId}`, async () => (
    CHART_SERIES[indicatorId] ? loadIndicator(INDICATORS.var12m(CHART_SERIES[indicatorId])) : []
));

export const getIpcDetailSeries = () => cached('ipcDetail', async () => {
    const [core, volatile] = await Promise.all([
        loadIndicator(INDICATORS.inflacionSubyacente),
        loadIndicator(INDICATORS.inflacionVolatil)
    ]);
    if (!core.length || !volatile.length) return null;
    return { core, volatile };
});

// Desgloses del detalle: { nombre: clave de la serie }.
const IMACEC_DETAIL = {
    bienes: SERIES.imacecBienes,
    mineria: SERIES.imacecMineria,
    industria: SERIES.imacecIndustria,
    resto_bienes: SERIES.imacecRestoBienes,
    comercio: SERIES.imacecComercio,
    servicios: SERIES.imacecServicios,
    no_minero: SERIES.imacecNoMinero
};
const FX_DETAIL = { cny: SERIES.cny, eur: SERIES.eur, ars: SERIES.ars, jpy: SERIES.jpy };
const TCR_DETAIL = { tcr: SERIES.tcr, tcr5: SERIES.tcr5 };

// Las mismas series como variación en 12 meses, ya calculada en gold.
const var12mOf = (keys) => loadIndicators(
    Object.fromEntries(Object.entries(keys).map(([name, key]) => [name, INDICATORS.var12m(key)]))
);

export const getImacecDetailSeries = () => cached('imacecDetail', () => getSeriesMap(IMACEC_DETAIL));
export const getImacecDetailVar12m = () => cached('imacecDetail12m', () => var12mOf(IMACEC_DETAIL));
export const getFxDetailSeries = () => cached('fxDetail', () => getSeriesMap(FX_DETAIL));
export const getFxDetailVar12m = () => cached('fxDetail12m', () => var12mOf(FX_DETAIL));
export const getTcrDetailSeries = () => cached('tcrDetail', () => getSeriesMap(TCR_DETAIL));
export const getTcrDetailVar12m = () => cached('tcrDetail12m', () => var12mOf(TCR_DETAIL));

export const getLastUpdate = async () => (await loadBcchData()).lastUpdate;
