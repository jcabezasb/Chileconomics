import { useCallback, useEffect, useMemo, useState } from 'react';
import { getChartData, getChartVar12m } from '../../data/bcch/indicators';
import { filterByRange } from '../../shared/utils/dates';
import { DEFAULT_RANGE, YOY_ELIGIBLE } from './indicatorFormat';

// Serie principal de un indicador + rango de fechas elegido + (opcional) variación en 12 meses, que
// viene ya calculada de gold. `prepare(serie)` aplica el mismo rango a cualquier otra serie (desgloses).
const useIndicatorSeries = (indicatorId, { allowYoY = false } = {}) => {
    const [chartData, setChartData] = useState([]);
    const [yoy, setYoy] = useState({ id: null, data: [] });
    const [timeRange, setTimeRange] = useState(DEFAULT_RANGE);
    const [customRange, setCustomRange] = useState({ start: '', end: '' });
    const [showYoY, setShowYoY] = useState(false);

    // Al cambiar de indicador se vuelve al rango y opciones por defecto. Se hace durante el render
    // (comparando con el indicador anterior) y no en un efecto, para no dibujar dos veces.
    const [shownId, setShownId] = useState(indicatorId);
    if (shownId !== indicatorId) {
        setShownId(indicatorId);
        setTimeRange(DEFAULT_RANGE);
        setCustomRange({ start: '', end: '' });
        setShowYoY(false);
    }

    useEffect(() => {
        let isActive = true;
        getChartData(indicatorId).then((data) => {
            if (isActive) setChartData(data);
        });
        return () => {
            isActive = false;
        };
    }, [indicatorId]);

    const yoyEnabled = allowYoY && showYoY && YOY_ELIGIBLE.has(indicatorId);

    // La variación en 12 meses se carga recién cuando se pide.
    useEffect(() => {
        if (!yoyEnabled) return undefined;
        let isActive = true;
        getChartVar12m(indicatorId).then((data) => {
            if (isActive) setYoy({ id: indicatorId, data });
        });
        return () => {
            isActive = false;
        };
    }, [indicatorId, yoyEnabled]);

    const prepare = useCallback(
        (series) => filterByRange(series, timeRange, customRange),
        [timeRange, customRange]
    );

    const yoySeries = yoy.id === indicatorId ? yoy.data : [];
    const fullData = yoyEnabled ? yoySeries : chartData;
    const displayData = useMemo(() => prepare(fullData), [prepare, fullData]);
    // Fechas visibles: las tablas calculan variaciones con toda la serie y muestran solo este tramo.
    const range = useMemo(() => (
        displayData.length ? { start: displayData[0].date, end: displayData[displayData.length - 1].date } : null
    ), [displayData]);

    return {
        chartData,
        fullData,
        displayData,
        range,
        timeRange,
        setTimeRange,
        customRange,
        setCustomRange,
        showYoY,
        setShowYoY,
        yoyEnabled,
        prepare
    };
};

export default useIndicatorSeries;
