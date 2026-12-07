import { useEffect, useMemo, useState } from 'react';
import { INDICATORS, loadIndicators } from '../../data/gold/indicators';
import { SERIES } from '../../data/bcch/seriesKeys';
import { formatNumber } from '../../shared/utils/format';
import { getTrendFromHistory } from '../../shared/utils/series';

const QUARTER_ORDER = ['Q1', 'Q2', 'Q3', 'Q4'];
const HISTORY_POINTS = 4;

// Componentes del gasto. `gold` es la clave de la serie en gold (variación y peso en el PIB); la
// inversión total (FBKF + existencias) y el gasto de gobierno también toman su nivel de gold.
const COMPONENTS = [
    { id: 'pib', key: 'total', title: 'PIB Total', gold: SERIES.pibNominal },
    { id: 'consumo', key: 'consumo', title: 'Consumo Privado', gold: SERIES.consumo },
    { id: 'inversion', key: 'inversion', title: 'Inversión (FBKF)', gold: INDICATORS.inversionTotal },
    { id: 'gasto', key: 'gasto', title: 'Gasto Gobierno', gold: INDICATORS.gastoGobierno },
    { id: 'exportaciones', key: 'export', title: 'Exportaciones', gold: SERIES.exportaciones },
    { id: 'importaciones', key: 'import', title: 'Importaciones', gold: SERIES.importaciones }
];

const GOLD_IDS = Object.fromEntries(COMPONENTS.flatMap(({ key, gold }) => [
    [`var:${key}`, INDICATORS.var12m(gold)],
    ...(key === 'total' ? [] : [[`peso:${key}`, INDICATORS.pesoPib(gold)]])
]).concat([['inversion', INDICATORS.inversionTotal], ['gasto', INDICATORS.gastoGobierno]]));

// Niveles de cada componente (miles de millones de pesos): del Banco Central o, si se calculan, de gold.
const buildLevels = (nominalSeries, gold) => ({
    total: nominalSeries?.pibSeries || [],
    consumo: nominalSeries?.consumoSeries || [],
    inversion: gold?.inversion || [],
    gasto: gold?.gasto || [],
    export: nominalSeries?.exportSeries || [],
    import: nominalSeries?.importSeries || []
});

// Valor, peso en el PIB, variación en 12 meses (de gold) y últimos 4 trimestres de un componente.
const componentAt = (levels, gold, key, date) => {
    const series = levels[key];
    const index = series.findIndex((entry) => entry.date === date);
    if (index < 0) return null;
    const find = (values) => (values || []).find((entry) => entry.date === date)?.value ?? null;
    return {
        value: series[index].value,
        variation: find(gold[`var:${key}`]),
        weight: key === 'total' ? 100 : find(gold[`peso:${key}`]),
        history: series.slice(Math.max(0, index - HISTORY_POINTS + 1), index + 1).map((entry) => entry.value)
    };
};

// Selector de año/trimestre + composición del PIB nominal en ese trimestre.
const usePibComposition = (nominalSeries, availablePeriods) => {
    const [selectedYear, setSelectedYear] = useState('');
    const [selectedQuarter, setSelectedQuarter] = useState('');

    const periodYears = useMemo(() => (
        Array.from(new Set(availablePeriods.map((period) => period.year)))
            .sort((a, b) => Number(b) - Number(a))
    ), [availablePeriods]);

    const periodQuarters = useMemo(() => (
        Array.from(new Set(
            availablePeriods
                .filter((period) => period.year === selectedYear)
                .map((period) => period.quarter)
        )).sort((a, b) => QUARTER_ORDER.indexOf(a) - QUARTER_ORDER.indexOf(b))
    ), [availablePeriods, selectedYear]);

    // Por defecto: el último año y su último trimestre disponible.
    useEffect(() => {
        if (periodYears.length && !periodYears.includes(selectedYear)) setSelectedYear(periodYears[0]);
    }, [periodYears, selectedYear]);
    useEffect(() => {
        if (periodQuarters.length && !periodQuarters.includes(selectedQuarter)) {
            setSelectedQuarter(periodQuarters[periodQuarters.length - 1]);
        }
    }, [periodQuarters, selectedQuarter]);

    const selectedDate = useMemo(() => (
        availablePeriods.find((period) => period.year === selectedYear && period.quarter === selectedQuarter)?.date
        || null
    ), [availablePeriods, selectedYear, selectedQuarter]);

    // Inversión total, gasto de gobierno, variaciones y pesos en el PIB: calculados en gold.
    const [gold, setGold] = useState(null);
    useEffect(() => {
        let active = true;
        loadIndicators(GOLD_IDS).then((series) => { if (active) setGold(series); });
        return () => { active = false; };
    }, []);
    const levels = useMemo(() => buildLevels(nominalSeries, gold), [nominalSeries, gold]);

    const stats = useMemo(() => {
        if (!nominalSeries || !gold || !selectedDate) return null;
        return Object.fromEntries(COMPONENTS.map(({ key }) => [key, componentAt(levels, gold, key, selectedDate)]));
    }, [nominalSeries, gold, levels, selectedDate]);

    // Valores para el gráfico de barras apiladas (importaciones en negativo).
    const compositionData = useMemo(() => {
        if (!stats?.total) return null;
        // Si falta algún componente (por ejemplo, no cargó gold), no se muestra la composición: un
        // cero aparecería como dato real.
        if (COMPONENTS.some(({ key }) => !Number.isFinite(stats[key]?.value))) return null;
        return {
            name: `${String(selectedQuarter).replace('Q', 'T')}-${selectedYear}`,
            total: stats.total.value,
            consumo: stats.consumo.value,
            inversion: stats.inversion.value,
            gasto: stats.gasto.value,
            export: stats.export.value,
            import: -Math.abs(stats.import.value)
        };
    }, [stats, selectedQuarter, selectedYear]);

    // Filas de la tabla: valor, peso en el PIB y tendencia de los últimos 4 trimestres.
    const tableRows = useMemo(() => {
        if (!compositionData) return [];
        return COMPONENTS.map(({ id, key, title }) => {
            const componentStats = stats[key];
            const value = compositionData[key];
            const history = componentStats?.history || [];
            const variation = componentStats?.variation ?? null;
            return {
                id,
                key,
                title,
                value: `${formatNumber(value, 1)} MM CLP`,
                weight: Number.isFinite(componentStats?.weight) ? Number(componentStats.weight.toFixed(1)) : null,
                history,
                variation,
                trend: getTrendFromHistory(history, variation === null || variation >= 0 ? 'up' : 'down')
            };
        });
    }, [compositionData, stats]);

    return {
        // Ya cargó todo lo necesario (para distinguir "cargando" de "faltan datos").
        ready: Boolean(nominalSeries && gold),
        periodYears,
        periodQuarters,
        selectedYear,
        setSelectedYear,
        selectedQuarter,
        setSelectedQuarter,
        compositionData,
        tableRows,
        levels
    };
};

export default usePibComposition;
