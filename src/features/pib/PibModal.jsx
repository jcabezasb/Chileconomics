import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import PibComparisonChart from './PibComparisonChart';
import { downloadCsv } from '../../shared/utils/download';
import { formatNumber, formatQuarterLabel } from '../../shared/utils/format';
import '../../styles/pibModal.css';

const buildCsv = (rows) => {
    if (!rows || !rows.length) return '';
    const header = 'periodo;consumo;inversion;gasto_gobierno;exportaciones;importaciones;total_mm_clp';
    const lines = rows.map((row) => (
        `${row.name};${formatNumber(row.consumo, 1)};${formatNumber(row.inversion, 1)};${formatNumber(row.gasto, 1)};${formatNumber(row.export, 1)};${formatNumber(Math.abs(row.import), 1)};${formatNumber(row.total, 1)}`
    ));
    return [header, ...lines].join('\n');
};

const PibModal = ({
    data,
    onClose,
    availablePeriods,
    levels
}) => {
    const [rangeStart, setRangeStart] = useState('');
    const [rangeEnd, setRangeEnd] = useState('');
    useEffect(() => {
        if (!data) return undefined;

        const handleKeyDown = (event) => {
            if (event.key === 'Escape') {
                onClose();
            }
        };

        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        document.addEventListener('keydown', handleKeyDown);

        return () => {
            document.body.style.overflow = previousOverflow;
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [data, onClose]);

    const periodOptions = useMemo(() => (
        (availablePeriods || [])
            .map((period) => ({
                ...period,
                label: formatQuarterLabel(period.date)
            }))
            .sort((a, b) => (a.date || '').localeCompare(b.date || ''))
    ), [availablePeriods]);

    useEffect(() => {
        if (!periodOptions.length) return;
        if (!rangeStart || !rangeEnd) {
            const end = periodOptions[periodOptions.length - 1].date;
            const start = periodOptions[Math.max(0, periodOptions.length - 4)].date;
            setRangeStart(start);
            setRangeEnd(end);
        }
    }, [periodOptions, rangeStart, rangeEnd]);

    const rangeData = useMemo(() => {
        if (!levels || !periodOptions.length || !rangeStart || !rangeEnd) return [];
        const startIndex = periodOptions.findIndex((period) => period.date === rangeStart);
        const endIndex = periodOptions.findIndex((period) => period.date === rangeEnd);
        if (startIndex < 0 || endIndex < 0) return [];
        const from = Math.min(startIndex, endIndex);
        const to = Math.max(startIndex, endIndex);
        const slice = periodOptions.slice(from, to + 1);

        // Niveles de cada componente (inversión total y gasto de gobierno vienen de gold).
        const maps = Object.fromEntries(Object.entries(levels)
            .map(([key, series]) => [key, new Map(series.map((entry) => [entry.date, entry.value]))]));

        // Solo los trimestres con todos los componentes: un dato faltante no se exporta como cero.
        const keys = Object.keys(maps);
        return slice
            .filter((period) => keys.every((key) => Number.isFinite(maps[key].get(period.date))))
            .map((period) => {
                const at = (key) => maps[key].get(period.date);
                return {
                    name: period.label,
                    consumo: at('consumo'),
                    inversion: at('inversion'),
                    gasto: at('gasto'),
                    export: at('export'),
                    import: -Math.abs(at('import')),
                    total: at('total')
                };
            });
    }, [levels, periodOptions, rangeStart, rangeEnd]);

    // Con un rango elegido se muestra y exporta solo ese rango (vacío si no tiene trimestres completos).
    // Sin rango (no hay períodos), el trimestre elegido en la sección, que ya viene completo.
    const hasRange = Boolean(periodOptions.length && rangeStart && rangeEnd);
    const chartData = hasRange ? rangeData : [{ ...data, name: 'Actual' }];
    const csvContent = buildCsv(chartData);

    const handleDownload = () => downloadCsv(csvContent, 'pib-corriente-composicion.csv');

    if (!data) return null;

    return createPortal(
        <div className="indicator-modal-backdrop" onClick={onClose}>
            <div
                className="indicator-modal pib-modal"
                role="dialog"
                aria-modal="true"
                aria-label="PIB corriente - detalle"
                onClick={(event) => event.stopPropagation()}
            >
                <button
                    type="button"
                    className="indicator-modal-close"
                    onClick={onClose}
                >
                    Cerrar
                </button>
                <div className="pib-modal-header">
                    <div>
                        <h3 className="pib-modal-title">PIB corriente</h3>
                        <p className="pib-modal-subtitle">Composición del PIB a precios del período (referencia 2018).</p>
                    </div>
                    <button
                        type="button"
                        className="pib-modal-download"
                        onClick={handleDownload}
                        disabled={!chartData.length}
                    >
                        Descargar datos
                    </button>
                </div>
                <div className="pib-modal-controls">
                    <div className="pib-modal-control">
                        <span className="pib-modal-label">Desde</span>
                        <select
                            className="period-select"
                            value={rangeStart || ''}
                            onChange={(event) => {
                                const value = event.target.value;
                                setRangeStart(value);
                                if (rangeEnd && value > rangeEnd) setRangeEnd(value);
                            }}
                            disabled={!periodOptions.length}
                        >
                            {periodOptions.map((period) => (
                                <option key={period.date} value={period.date}>{period.label}</option>
                            ))}
                        </select>
                    </div>
                    <div className="pib-modal-control">
                        <span className="pib-modal-label">Hasta</span>
                        <select
                            className="period-select"
                            value={rangeEnd || ''}
                            onChange={(event) => {
                                const value = event.target.value;
                                setRangeEnd(value);
                                if (rangeStart && value < rangeStart) setRangeStart(value);
                            }}
                            disabled={!periodOptions.length}
                        >
                            {periodOptions.map((period) => (
                                <option key={period.date} value={period.date}>{period.label}</option>
                            ))}
                        </select>
                    </div>
                </div>
                <div className="pib-modal-chart">
                    {chartData.length ? (
                        <div
                            className="pib-modal-chart-inner"
                            style={{ minWidth: `${chartData.length * 72}px` }}
                        >
                            <PibComparisonChart data={chartData} />
                        </div>
                    ) : (
                        <p className="pib-empty">No hay trimestres con todos los componentes en este rango.</p>
                    )}
                </div>
                <div className="pib-modal-scroll">
                    <section className="pib-modal-section">
                        <h4>Qué es el PIB corriente</h4>
                        <p>
                            El PIB corriente mide el valor de los bienes y servicios finales producidos en el país
                            usando los precios del período observado. Esto significa que recoge cambios en cantidades
                            y también cambios en precios.
                        </p>
                        <p>
                            Es útil para conocer el tamaño nominal de la economía y para comparar la composición del
                            gasto dentro de un mismo período.
                        </p>
                    </section>
                    <section className="pib-modal-section">
                        <h4>Qué es el PIB real</h4>
                        <p>
                            El PIB real ajusta los valores a precios constantes, eliminando el efecto de la inflación.
                            Así se puede observar el crecimiento económico en términos de volumen.
                        </p>
                        <p>
                            Al comparar distintos períodos, el PIB real permite ver si la economía produce más o menos
                            bienes y servicios, sin que el resultado se distorsione por variaciones de precios.
                        </p>
                    </section>
                </div>
            </div>
        </div>,
        document.body
    );
};

export default PibModal;
