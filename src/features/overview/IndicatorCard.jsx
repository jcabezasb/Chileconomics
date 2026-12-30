import { memo } from 'react';
import TrendChart from '../../shared/components/TrendChart';
import useMediaQuery from '../../app/hooks/useMediaQuery';
import useIndicatorSeries from './useIndicatorSeries';
import BotonExplicame from '../chat/BotonExplicame';
import { cardEdgeDates, formatIndicatorValue } from './indicatorFormat';
import '../../styles/indicatorCard.css';

const RANGE_OPTIONS = [
    { id: '1y', label: '1A' },
    { id: '2y', label: '2A' },
    { id: '5y', label: '5A' },
    { id: 'all', label: 'Todo' }
];

// Pregunta de "¿Por qué se mueve así?": qué mide, cómo está y cómo ha cambiado (el asistente muestra el gráfico).
const preguntaSobre = (indicator) => (
    `Explícame ${indicator.title}${indicator.subtitle ? ` (${indicator.subtitle})` : ''}: qué mide, cómo está hoy y cómo ha cambiado en los últimos 5 años.`
);

// Tarjeta de un indicador en la grilla de Datos. `featured` es la tarjeta grande (IMACEC).
// Al hacer clic abre la vista de detalle (onOpen).
const IndicatorCard = ({ indicator, onOpen, featured = false }) => {
    const { displayData, timeRange, setTimeRange } = useIndicatorSeries(indicator.id);
    const edges = cardEdgeDates(displayData);
    const format = (value) => formatIndicatorValue(indicator.id, value);
    const celular = useMediaQuery('(max-width: 768px)');
    const [alto, altoCelular] = featured ? [390, 260] : [130, 110];
    const chartHeight = celular ? altoCelular : alto;
    const open = () => onOpen?.(indicator);
    const trendClass = indicator.trend === 'up' || indicator.trend === 'down' ? ` is-${indicator.trend}` : '';

    return (
        <div
            className={`indicator-card${featured ? ' indicator-card--featured' : ''}`}
            data-ascii="surface"
            role="button"
            tabIndex={0}
            onClick={open}
            onKeyDown={(event) => {
                if (event.target !== event.currentTarget) return; // las teclas de los botones de adentro son de ellos
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    open();
                }
            }}
        >
            <div className="indicator-card-header">
                <div>
                    <span className="indicator-card-title">{indicator.title}</span>
                    {indicator.subtitle ? <div className="indicator-card-subtitle">({indicator.subtitle})</div> : null}
                </div>
                <div className="indicator-card-ranges">
                    {RANGE_OPTIONS.map((option) => (
                        <button
                            key={option.id}
                            type="button"
                            className={`indicator-card-range${timeRange === option.id ? ' is-active' : ''}`}
                            aria-pressed={timeRange === option.id}
                            onClick={(event) => {
                                event.stopPropagation();
                                setTimeRange(option.id);
                            }}
                        >
                            {option.label}
                        </button>
                    ))}
                </div>
            </div>

            <div>
                <div className="indicator-card-values">
                    <span className="indicator-card-value">{indicator.value}</span>
                    {indicator.variation ? (
                        <span className={`indicator-card-variation${indicator.id === 'imacec' ? ' is-small' : ''}${trendClass}`}>
                            ({indicator.variation})
                        </span>
                    ) : null}
                    <BotonExplicame className="indicator-card-explicame" pregunta={preguntaSobre(indicator)} />
                </div>
            </div>

            {/* El alto se reserva desde el principio: si no, la página salta cuando llegan los datos. */}
            <div className="indicator-card-chart" style={{ minHeight: `calc(${chartHeight}px + 1rem)` }}>
                <TrendChart
                    data={displayData}
                    color="var(--accent)"
                    height={chartHeight}
                    averageFormatter={format}
                    valueFormatter={format}
                />
                {edges ? (
                    <>
                        <span className="indicator-card-edge is-start">{edges.start}</span>
                        <span className="indicator-card-edge is-end">{edges.end}</span>
                    </>
                ) : null}
            </div>
        </div>
    );
};

export default memo(IndicatorCard);
