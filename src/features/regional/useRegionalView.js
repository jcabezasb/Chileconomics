import { useEffect, useMemo, useState } from 'react';
import { INDICATORS, loadIndicators } from '../../data/gold/indicators';
import { loadGoldJson } from '../../data/gold/loadGold';
import { regionalKey } from '../../data/bcch/seriesKeys';
import { REGION_ID_BY_NAME } from '../../shared/constants/regions';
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

// Empleo del país (suma de las 16 regiones), ya calculado en gold.
const NATIONAL_LABOR = {
    ftr: INDICATORS.fuerzaDeTrabajoRegiones,
    ocu: INDICATORS.ocupadosRegiones,
    des: INDICATORS.desempleoRegiones
};
const EMPTY_LABOR = { ftr: [], ocu: [], des: [] };

const LABOR_CARDS = [
    { id: 'labor-ftr', field: 'ftr', title: 'Fuerza de trabajo', color: 'var(--accent)', unit: 'personas', thousands: true },
    { id: 'labor-ocu', field: 'ocu', title: 'Ocupados', color: 'var(--accent)', unit: 'personas', thousands: true },
    { id: 'labor-des', field: 'des', title: 'Tasa de desocupación', color: 'var(--accent)', unit: '%', thousands: false }
];

const useRegionalView = ({ regionalData, realPibData, populationData }) => {
    const [selectedRegion, setSelectedRegion] = useState(null);
    const [timeRange, setTimeRange] = useState('1a');
    const [mapMode, setMapMode] = useState('regions');

    const regionId = selectedRegion ? REGION_ID_BY_NAME[selectedRegion] : null;
    const region = regionId ? regionalData[regionId] : null;
    const toggleRegion = (name) => setSelectedRegion((current) => (current === name ? null : name));

    // Series de gold que dependen de la región: crecimiento del PIB (contra el mismo trimestre del año
    // anterior) y PIB per cápita anual. Sin región, las nacionales.
    const [regionSeries, setRegionSeries] = useState({ regionId: undefined, growth: [], perCapita: [] });
    useEffect(() => {
        let active = true;
        loadIndicators({
            growth: regionId ? INDICATORS.var12m(regionalKey.pib(regionId)) : INDICATORS.pibCrecimiento,
            perCapita: regionId ? INDICATORS.pibPerCapitaRegion(regionId) : INDICATORS.pibPerCapita
        }).then((series) => { if (active) setRegionSeries({ regionId, ...series }); });
        return () => { active = false; };
    }, [regionId]);
    const current = regionSeries.regionId === regionId ? regionSeries : { growth: [], perCapita: [] };

    // PIB real: región elegida o nacional.
    const pib = useMemo(() => {
        const raw = region ? region.pib?.history || [] : realPibData;
        const chartData = takeLast(raw, PIB_POINTS[timeRange]);
        const latest = raw[raw.length - 1];
        const growth = latest ? valueAt(current.growth, latest.date) : null;
        let headline;
        if (region?.pib) {
            headline = {
                value: `${formatNumber(region.pib.value, 1)} MM CLP`,
                variation: growth === null ? '' : percentLabel(growth),
                trend: getTrendFromHistory(raw.map((entry) => entry.value), growth === null || growth >= 0 ? 'up' : 'down')
            };
        } else {
            headline = {
                value: latest ? `${formatNumber(latest.value, 1)} MM` : '...',
                variation: formatGrowth(growth),
                trend: (growth ?? 0) >= 0 ? 'up' : 'down'
            };
        }
        return {
            ...headline,
            raw,
            chartData,
            startLabel: edgeLabel(chartData[0]),
            endLabel: edgeLabel(chartData[chartData.length - 1])
        };
    }, [region, realPibData, timeRange, current.growth]);

    const population = region ? region.pob : populationData || { total: [], hombres: [], mujeres: [] };

    const [nationalLabor, setNationalLabor] = useState(EMPTY_LABOR);
    const [perCapitaData, setPerCapitaData] = useState(EMPTY_PER_CAPITA);
    useEffect(() => {
        let active = true;
        loadIndicators(NATIONAL_LABOR).then((series) => { if (active) setNationalLabor(series); });
        loadGoldJson('pib_per_capita.json').then((payload) => { if (active) setPerCapitaData(perCapitaFromGold(payload)); });
        return () => { active = false; };
    }, []);
    const laborCards = useMemo(() => LABOR_CARDS.map((card) => {
        const raw = (region ? region.labor?.[card.field] : nationalLabor[card.field]) || [];
        const series = card.thousands ? scale(raw, 1000) : raw;
        const decimals = card.thousands ? 0 : 1;
        return {
            ...card,
            series,
            chartData: takeLast(series, LABOR_POINTS[timeRange]),
            valueFormatter: (value) => formatNumber(value, decimals),
            averageFormatter: (value) => formatNumber(value, decimals),
            formatter: (value) => (card.thousands ? `${formatNumber(value, 0)} personas` : `${formatNumber(value, 1)}%`)
        };
    }), [region, nationalLabor, timeRange]);

    // PIB per cápita del último año móvil (nacional y ranking de regiones), calculado en gold.
    const perCapitaRanking = perCapitaData.ranking;
    const choropleth = useMemo(() => {
        if (mapMode !== 'percapita' || !perCapitaRanking.rows.length) return null;
        return {
            values: Object.fromEntries(perCapitaRanking.rows.map((row) => [row.regionId, row.value])),
            getId: (name) => REGION_ID_BY_NAME[name]
        };
    }, [mapMode, perCapitaRanking]);

    return {
        selectedRegion,
        regionId,
        toggleRegion,
        timeRange,
        setTimeRange,
        mapMode,
        setMapMode,
        pib,
        population,
        laborCards,
        perCapita: {
            ranking: perCapitaRanking,
            selected: regionId ? perCapitaRanking.byId[regionId] : perCapitaData.national,
            history: current.perCapita,
            extremes: perCapitaRanking.rows.length
                ? { max: perCapitaRanking.rows[0], min: perCapitaRanking.rows[perCapitaRanking.rows.length - 1] }
                : null
        },
        choropleth
    };
};

export default useRegionalView;
