import { useCallback, useMemo, useState } from 'react';
import { loadPaquete } from '../../data/gold/loadGold';
import { INDICATORS, SERIES } from '../../data/seriesKeys';
import useAsyncData from '../../shared/hooks/useAsyncData';
import { formatNumber } from '../../shared/utils/format';
import { buildPeriods, getTrendFromHistory } from '../../shared/utils/series';

const QUARTER_ORDER = ['Q1', 'Q2', 'Q3', 'Q4'];
const HISTORY_POINTS = 4;

// Componentes del gasto. La inversión total (FBKF + existencias) y el gasto de gobierno se calculan en gold,
// igual que la variación y el peso en el PIB de cada uno.
const COMPONENTS = [
    { id: 'pib', key: 'total', title: 'PIB Total', serie: SERIES.pibNominal },
    { id: 'consumo', key: 'consumo', title: 'Consumo Privado', serie: SERIES.consumo },
    { id: 'inversion', key: 'inversion', title: 'Inversión (FBKF)', serie: INDICATORS.inversionTotal },
    { id: 'gasto', key: 'gasto', title: 'Gasto Gobierno', serie: INDICATORS.gastoGobierno },
    { id: 'exportaciones', key: 'export', title: 'Exportaciones', serie: SERIES.exportaciones },
    { id: 'importaciones', key: 'import', title: 'Importaciones', serie: SERIES.importaciones }
];

const cargar = () => loadPaquete('pib');

// Valor, peso en el PIB, variación en 12 meses y últimos 4 trimestres de un componente.
const componentAt = (data, { key, serie }, date) => {
    const series = data[serie] || [];
    const index = series.findIndex((entry) => entry.date === date);
    if (index < 0) return null;
    const find = (id) => data[id]?.find((entry) => entry.date === date)?.value ?? null;
    return {
        value: series[index].value,
        variation: find(INDICATORS.var12m(serie)),
        weight: key === 'total' ? 100 : find(INDICATORS.pesoPib(serie)),
        history: series.slice(Math.max(0, index - HISTORY_POINTS + 1), index + 1).map((entry) => entry.value)
    };
};

const lastQuarter = (quarters) => quarters[quarters.length - 1] ?? '';

// Selector de año/trimestre + composición del PIB nominal en ese trimestre.
const usePibComposition = () => {
    const data = useAsyncData(cargar);
    const availablePeriods = useMemo(() => buildPeriods(data?.[SERIES.pibNominal] || []), [data]);
    // Lo que eligió la persona ('' al comienzo). Si no hay elección válida, se muestra el último año
    // y su último trimestre disponible; se calcula al dibujar, sin efectos que corrijan el estado.
    const [chosenYear, setChosenYear] = useState('');
    const [chosenQuarter, setSelectedQuarter] = useState('');

    const periodYears = useMemo(() => (
        Array.from(new Set(availablePeriods.map((period) => period.year)))
            .sort((a, b) => Number(b) - Number(a))
    ), [availablePeriods]);
    const selectedYear = periodYears.includes(chosenYear) ? chosenYear : (periodYears[0] ?? '');

    const quartersOf = useCallback((year) => (
        Array.from(new Set(
            availablePeriods
                .filter((period) => period.year === year)
                .map((period) => period.quarter)
        )).sort((a, b) => QUARTER_ORDER.indexOf(a) - QUARTER_ORDER.indexOf(b))
    ), [availablePeriods]);
    const periodQuarters = useMemo(() => quartersOf(selectedYear), [quartersOf, selectedYear]);
    const selectedQuarter = periodQuarters.includes(chosenQuarter) ? chosenQuarter : lastQuarter(periodQuarters);

    // Al cambiar de año se conserva el trimestre si existe en ese año; si no, el último del año.
    const setSelectedYear = useCallback((year) => {
        const quarters = quartersOf(year);
        setChosenYear(year);
        setSelectedQuarter(quarters.includes(selectedQuarter) ? selectedQuarter : lastQuarter(quarters));
    }, [quartersOf, selectedQuarter]);

    const selectedDate = useMemo(() => (
        availablePeriods.find((period) => period.year === selectedYear && period.quarter === selectedQuarter)?.date
        || null
    ), [availablePeriods, selectedYear, selectedQuarter]);

    // Serie completa de cada componente, para la ventana de detalle.
    const levels = useMemo(() => Object.fromEntries(COMPONENTS.map(({ key, serie }) => [key, data?.[serie] || []])), [data]);

    const stats = useMemo(() => {
        if (!data || !selectedDate) return null;
        return Object.fromEntries(COMPONENTS.map((component) => [component.key, componentAt(data, component, selectedDate)]));
    }, [data, selectedDate]);

    // Valores para el gráfico de barras apiladas (importaciones en negativo).
    const compositionData = useMemo(() => {
        if (!stats?.total) return null;
        // Si falta algún componente (por ejemplo, no cargó el paquete), no se muestra la composición: un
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
                weight: Number.isFinite(componentStats?.weight) ? formatNumber(componentStats.weight, 1) : null,
                history,
                variation,
                trend: getTrendFromHistory(history, variation === null || variation >= 0 ? 'up' : 'down')
            };
        });
    }, [compositionData, stats]);

    return {
        loading: data === null,
        availablePeriods,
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
