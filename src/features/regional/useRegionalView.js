import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { loadGoldJson, loadPaquete } from '../../data/gold/loadGold';
import { INDICATORS, SERIES, regionalKey } from '../../data/seriesKeys';
import { REGION_ID_BY_NAME } from '../../shared/constants/regions';
import useAsyncData from '../../shared/hooks/useAsyncData';
import { formatNumber, formatQuarterLabel, formatShortDate } from '../../shared/utils/format';
import { getTrendFromHistory } from '../../shared/utils/series';
import { EMPTY_PER_CAPITA, perCapitaFromGold, valueAt } from './perCapitaView';

// Cuántos puntos muestra cada rango: trimestres para el PIB, meses para el empleo.
const PIB_POINTS = { '1a': 4, '2a': 8, '5a': 20, all: null };
const LABOR_POINTS = { '1a': 12, '2a': 24, '5a': 60, all: null };

const takeLast = (series, count) => (count ? series.slice(-count) : series);
const scale = (series, factor) => series.map((entry) => ({ ...entry, value: entry.value * factor }));
export const formatGrowth = (value) => (
    Number.isFinite(value) ? `${value > 0 ? '+' : ''}${formatNumber(value, 1)}%` : ''
);
// Igual que formatGrowth pero con '+' también para 0 (formato histórico de la tarjeta regional).
const percentLabel = (value) => `${value >= 0 ? '+' : ''}${formatNumber(value, 1)}%`;
const edgeLabel = (entry) => formatQuarterLabel(entry?.date) || formatShortDate(entry?.date);

// Series de las fichas: las del país (el empleo es la suma de las 16 regiones) o las de una región.
const NATIONAL_KEYS = {
    pib: SERIES.pibReal,
    growth: INDICATORS.pibCrecimiento,
    perCapita: INDICATORS.pibPerCapita,
    total: SERIES.pobTotal,
    hombres: SERIES.pobHombres,
    mujeres: SERIES.pobMujeres,
    ftr: INDICATORS.fuerzaDeTrabajoRegiones,
    ocu: INDICATORS.ocupadosRegiones,
    des: INDICATORS.desempleoRegiones
};
const regionKeys = (id) => ({
    pib: regionalKey.pib(id),
    growth: INDICATORS.var12m(regionalKey.pib(id)),
    perCapita: INDICATORS.pibPerCapitaRegion(id),
    total: regionalKey.population(id),
    hombres: regionalKey.populationMen(id),
    mujeres: regionalKey.populationWomen(id),
    ftr: regionalKey.laborForce(id),
    ocu: regionalKey.employed(id),
    des: regionalKey.unemploymentRate(id)
});
export const viewKeys = (regionId) => (regionId ? regionKeys(regionId) : NATIONAL_KEYS);

const LABOR_CARDS = [
    { id: 'labor-ftr', field: 'ftr', title: 'Fuerza de trabajo', color: 'var(--accent)', unit: 'personas', thousands: true },
    { id: 'labor-ocu', field: 'ocu', title: 'Ocupados', color: 'var(--accent)', unit: 'personas', thousands: true },
    { id: 'labor-des', field: 'des', title: 'Tasa de desocupación', color: 'var(--accent)', unit: '%', thousands: false }
];

const loadPerCapita = async () => await loadGoldJson('pib_per_capita.json', perCapitaFromGold) || EMPTY_PER_CAPITA;

// Región elegida (null: el país) con sus datos. Cambian juntos, cuando los datos ya llegaron: mientras tanto se
// sigue viendo lo anterior, nunca el nombre de una región con los datos de otra.
const useRegionData = () => {
    const [state, setState] = useState({ name: null, data: null });
    const wanted = useRef(null);
    const choose = useCallback((name) => {
        wanted.current = name;
        loadPaquete(name ? `region_${REGION_ID_BY_NAME[name]}` : 'regiones').then((data) => {
            if (wanted.current === name) setState({ name, data });
        });
    }, []);
    useEffect(() => choose(null), [choose]);
    return { ...state, choose };
};

const useRegionalView = () => {
    const { name: selectedRegion, data, choose } = useRegionData();
    const perCapitaData = useAsyncData(loadPerCapita);
    const [timeRange, setTimeRange] = useState('1a');
    const [mapMode, setMapMode] = useState('regions');

    const regionId = selectedRegion ? REGION_ID_BY_NAME[selectedRegion] : null;
    const toggleRegion = (name) => choose(selectedRegion === name ? null : name);
    const series = useMemo(() => Object.fromEntries(
        Object.entries(viewKeys(regionId)).map(([field, key]) => [field, data?.[key] || []])
    ), [data, regionId]);

    // PIB real y su crecimiento contra el mismo trimestre del año anterior.
    const pib = useMemo(() => {
        const raw = series.pib;
        const chartData = takeLast(raw, PIB_POINTS[timeRange]);
        const latest = raw[raw.length - 1];
        const growth = latest ? valueAt(series.growth, latest.date) : null;
        const headline = regionId && latest
            ? {
                value: `${formatNumber(latest.value, 1)} MM CLP`,
                variation: growth === null ? '' : percentLabel(growth),
                trend: getTrendFromHistory(raw.map((entry) => entry.value), growth === null || growth >= 0 ? 'up' : 'down')
            }
            : {
                value: latest ? `${formatNumber(latest.value, 1)} MM` : '...',
                variation: formatGrowth(growth),
                trend: (growth ?? 0) >= 0 ? 'up' : 'down'
            };
        return {
            ...headline,
            raw,
            chartData,
            startLabel: edgeLabel(chartData[0]),
            endLabel: edgeLabel(chartData[chartData.length - 1])
        };
    }, [series, regionId, timeRange]);

    const laborCards = useMemo(() => LABOR_CARDS.map((card) => {
        const full = card.thousands ? scale(series[card.field], 1000) : series[card.field];
        const decimals = card.thousands ? 0 : 1;
        return {
            ...card,
            series: full,
            chartData: takeLast(full, LABOR_POINTS[timeRange]),
            valueFormatter: (value) => formatNumber(value, decimals),
            averageFormatter: (value) => formatNumber(value, decimals),
            formatter: (value) => (card.thousands ? `${formatNumber(value, 0)} personas` : `${formatNumber(value, 1)}%`)
        };
    }), [series, timeRange]);

    // PIB per cápita del último año móvil (nacional y ranking de regiones), calculado en gold.
    const { national, ranking } = perCapitaData || EMPTY_PER_CAPITA;
    const choropleth = useMemo(() => {
        if (mapMode !== 'percapita' || !ranking.rows.length) return null;
        return {
            values: Object.fromEntries(ranking.rows.map((row) => [row.regionId, row.value])),
            getId: (name) => REGION_ID_BY_NAME[name]
        };
    }, [mapMode, ranking]);

    return {
        loading: data === null || perCapitaData === null,
        selectedRegion,
        regionId,
        toggleRegion,
        timeRange,
        setTimeRange,
        mapMode,
        setMapMode,
        pib,
        population: series,
        laborCards,
        perCapita: {
            ranking,
            selected: regionId ? ranking.byId[regionId] : national,
            history: series.perCapita,
            extremes: ranking.rows.length ? { max: ranking.rows[0], min: ranking.rows[ranking.rows.length - 1] } : null
        },
        choropleth
    };
};

export default useRegionalView;
