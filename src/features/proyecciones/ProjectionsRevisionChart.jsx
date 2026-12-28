import { memo } from 'react';
import Plot from '../../shared/charts/Plot';
import { AreaMark, DotMark, LineMark, RangeMark, RuleMark, Tip } from '../../shared/charts/marks';
import { niceTicks } from '../../shared/charts/scales';
import { MONTHS_SHORT } from '../../shared/utils/dates';
import { axisPercent, formatGrowth, productColor } from './projectionsView';

const utc = (year, month = 0) => Date.UTC(year, month, 1);

// Una marca cada seis meses (enero y julio) dentro del rango.
const halfYearTicks = (start, end) => {
    const first = new Date(start).getUTCFullYear();
    const years = Array.from({ length: new Date(end).getUTCFullYear() - first + 1 }, (_, i) => first + i);
    return years.flatMap((year) => [0, 6].map((month) => ({ at: utc(year, month), label: `${MONTHS_SHORT[month]} ${String(year).slice(2)}` })))
        .filter(({ at }) => at >= start && at <= end);
};

// Vista "Revisiones": eje X = fecha de cada edición, eje Y = crecimiento que proyectaba para el año
// elegido. La EEE es mensual (línea); el IPoM, un punto con su rango; el FMI, rombos. La franja marca
// el año proyectado y la línea punteada, el dato efectivo cuando ya existe.
const ProjectionsRevisionChart = ({ series, target, actual, hoveredId }) => {
    const points = series.flatMap((entry) => entry.points.map((point) => ({ ...point, id: entry.id, x: point.time, y: point.mid })));
    if (!points.length) return <p className="proj-empty">Sin proyecciones para {target}.</p>;
    const times = points.map((point) => point.time);
    const start = Math.min(...times, utc(target));
    const end = Math.max(...times, utc(target, 11));

    return (
        <div className="proj-plot">
            <Plot
                label={`Cómo ha cambiado la proyección de crecimiento para ${target}. Usa las flechas izquierda y derecha para recorrerla.`}
                margin={{ right: 16 }}
                xDomain={[start, end]}
                xTicks={halfYearTicks(start, end)}
                // Con los rangos completos del IPoM y el dato efectivo adentro.
                yTicks={niceTicks([...points.flatMap((point) => [point.low, point.high]), actual])}
                formatY={axisPercent}
                targets={points}
                cursor={null}
                dots={(index) => [{ y: points[index].mid, color: productColor(points[index].id) }]}
                tooltip={(index) => (
                    <Tip
                        title={points[index].label}
                        rows={[{ label: 'Proyección', swatch: productColor(points[index].id), value: formatGrowth(points[index]) }]}
                    />
                )}
            >
                {({ x, y, width, height }) => (
                    <>
                        <rect className="plot-band" x={x(utc(target))} width={x(Math.min(utc(target, 11), end)) - x(utc(target))} height={height} />
                        <text className="plot-tick" x={x(utc(target)) + 6} y={14}>{target}</text>
                        {Number.isFinite(actual) ? (
                            <>
                                <RuleMark y={y(actual)} width={width} strokeDasharray="4 4" />
                                <text className="plot-average" x={width - 4} y={y(actual) - 6} textAnchor="end" fill="var(--text-primary)">
                                    {`Efectivo ${formatGrowth(actual)}`}
                                </text>
                            </>
                        ) : null}
                        {series.map((entry) => {
                            const color = productColor(entry.id);
                            const place = (point) => [x(point.time), y(point.mid)];
                            return (
                                <g key={entry.id} opacity={hoveredId && hoveredId !== entry.id ? 0.25 : 1}>
                                    {entry.id === 'eee' ? (
                                        <>
                                            <AreaMark points={entry.points.map(place)} height={height} stroke={color} />
                                            <LineMark points={entry.points.map(place)} stroke={color} />
                                        </>
                                    ) : entry.points.map((point) => (
                                        <g key={point.time} transform={`translate(${x(point.time)},0)`}>
                                            {entry.id === 'ipom' ? <RangeMark x={0} low={y(point.low)} high={y(point.high)} stroke={color} /> : null}
                                            {entry.id === 'ipom'
                                                ? <DotMark y={y(point.mid)} color={color} />
                                                : <path className="plot-dot" d={`M0,${y(point.mid) - 6}l6,6l-6,6l-6,-6Z`} stroke={color} />}
                                        </g>
                                    ))}
                                </g>
                            );
                        })}
                    </>
                )}
            </Plot>
        </div>
    );
};

export default memo(ProjectionsRevisionChart);
