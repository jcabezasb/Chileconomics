// Datos de la sección Indicadores: las tarjetas (último valor y su cambio) y las series del detalle. Todo viene
// calculado de gold; las tarjetas usan el paquete de la sección y el detalle pide cada serie cuando se abre.
import { formatDayLabel, formatMonthLabelSpace, formatNumber } from '../../shared/utils/format';
import { loadPaquete, loadSeries } from '../../data/gold/loadGold';
import { INDICATORS, SERIES } from '../../data/seriesKeys';
import { decimalsOf } from './indicatorFormat';

const fmt = (value) => formatNumber(value, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const sign = (value) => (value >= 0 ? '+' : '-');
const signed = (value, suffix = '', prefix = '') => `${sign(value)}${prefix}${fmt(Math.abs(value))}${suffix}`;

// Tarjetas en el orden en que se muestran. `delta(anterior, último)` es el cambio que acompaña al valor; el del
// IMACEC viene de gold (`variacion`). El IPC se muestra como inflación.
const difference = (previous, latest) => latest - previous;
const CARDS = [
    {
        id: 'imacec', serie: SERIES.imacec, title: 'IMACEC', subtitle: 'Índice 2018=100', formatPeriod: formatMonthLabelSpace,
        variacion: INDICATORS.imacecVar12m, formatDelta: (delta) => `${signed(delta, '%')} YoY`
    },
    {
        id: 'ipc', serie: INDICATORS.inflacion, title: 'IPC', subtitle: 'Var. % en 12 meses', formatPeriod: formatMonthLabelSpace,
        suffix: '%', delta: difference, formatDelta: (delta) => signed(delta, '%')
    },
    {
        id: 'dolar', serie: SERIES.dolar, title: 'Tipo de cambio', subtitle: 'CLP/USD', formatPeriod: formatDayLabel,
        prefix: '$', delta: difference, formatDelta: (delta) => signed(delta, '', '$')
    },
    {
        id: 'desempleo', serie: SERIES.desempleo, title: 'Desempleo', subtitle: '% de FT', formatPeriod: formatMonthLabelSpace,
        suffix: '%', delta: difference, formatDelta: (delta) => signed(delta, 'pp')
    },
    {
        id: 'cobre', serie: SERIES.cobre, title: 'Cobre', subtitle: 'USD por libra', formatPeriod: formatDayLabel,
        prefix: '$', delta: (previous, latest) => ((latest - previous) / previous) * 100, formatDelta: (delta) => signed(delta, '%')
    }
];
const SERIE_OF = Object.fromEntries(CARDS.map(({ id, serie }) => [id, serie]));

const buildCard = (card, series) => {
    const { id, title, subtitle, prefix = '', suffix = '' } = card;
    const [previous, latest] = (series[card.serie] || []).slice(-2);
    const last = latest || previous;
    if (!last) return { id, title, subtitle, value: '--', variation: '', trend: 'neutral', period: '' };
    const delta = card.variacion
        ? series[card.variacion]?.at(-1)?.value
        : latest && card.delta(previous.value, latest.value);
    const known = Number.isFinite(delta);
    return {
        id,
        title,
        subtitle,
        value: `${prefix}${formatNumber(last.value, decimalsOf(id))}${suffix}`,
        variation: known ? card.formatDelta(delta) : '',
        trend: !known ? 'neutral' : delta >= 0 ? 'up' : 'down',
        period: card.formatPeriod(last.date)
    };
};

export const buildCards = (series) => CARDS.map((card) => buildCard(card, series));
export const getCards = async () => buildCards(await loadPaquete('indicadores'));

// Serie principal de cada tarjeta y su variación en 12 meses (selector "Var. 12m" del detalle).
export const getChartData = async (id) => (await loadPaquete('indicadores'))[SERIE_OF[id]] || [];
export const getChartVar12m = async (id) => (await loadSeries({ data: INDICATORS.var12m(SERIE_OF[id]) })).data;

// Desgloses del detalle: { nombre: clave de la serie }, como nivel o como variación en 12 meses.
const var12mOf = (keys) => Object.fromEntries(Object.entries(keys).map(([name, key]) => [name, INDICATORS.var12m(key)]));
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

export const getIpcDetailSeries = async () => {
    const detail = await loadSeries({ core: INDICATORS.inflacionSubyacente, volatile: INDICATORS.inflacionVolatil });
    return detail.core.length && detail.volatile.length ? detail : null;
};
export const getImacecDetailSeries = () => loadSeries(IMACEC_DETAIL);
export const getImacecDetailVar12m = () => loadSeries(var12mOf(IMACEC_DETAIL));
const loadFx = async (keysOf) => {
    const [fx, tcr] = await Promise.all([loadSeries(keysOf(FX_DETAIL)), loadSeries(keysOf(TCR_DETAIL))]);
    return { fx, tcr };
};
export const getFxDetail = () => loadFx((keys) => keys);
export const getFxDetailVar12m = () => loadFx(var12mOf);
