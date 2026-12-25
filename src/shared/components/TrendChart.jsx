import { memo, useId, useMemo } from 'react';
import { area as areaPath, curveMonotoneX } from 'd3-shape';
import Plot from '../charts/Plot';
import { LineMark, RuleMark, Tip } from '../charts/marks';
import { niceTicks, textWidth, tickDecimals } from '../charts/scales';
import { colorDeTexto } from '../utils/chartColors';
import { MONTHS_SHORT } from '../utils/dates';
import { downsampleLTTB, downsampleStride } from '../utils/downsample';
import { formatNumber } from '../utils/format';

const NONE = [];
const oneDecimal = (value) => formatNumber(value, 1);
const monthOf = (date) => MONTHS_SHORT[Number(date.slice(5, 7)) - 1];
const tooltipDate = (date) => `${date.slice(8, 10)}-${monthOf(date)} ${date.slice(0, 4)}`;

// Cinco fechas repartidas en el eje: años si el rango es largo, "mes año" si es corto.
const dateTicks = (rows, count = 5) => {
    const last = rows.length - 1;
    const byYear = Number(rows[last].date.slice(0, 4)) - Number(rows[0].date.slice(0, 4)) >= 4;
    const label = ({ date }) => (byYear ? date.slice(0, 4) : `${monthOf(date)} ${date.slice(2, 4)}`);
    const ticks = Array.from({ length: count }, (_, i) => {
        const at = Math.round((i * last) / (count - 1));
        return { at, label: label(rows[at]) };
    });
    return ticks.filter((tick, i) => i === 0 || tick.label !== ticks[i - 1].label);
};

// Mínimo y máximo de los datos con un 12% de aire (gráficos chicos, sin eje).
const paddedDomain = (values) => {
    const min = values.reduce((low, value) => Math.min(low, value), Infinity);
    const max = values.reduce((high, value) => Math.max(high, value), -Infinity);
    const padding = max === min ? Math.abs(max || 1) * 0.05 : (max - min) * 0.12;
    return [min - padding, max + padding];
};

// Gráfico de líneas en el tiempo de todo el sitio. data: [{ date, value }] o, con `series`
// ([{ key, label, color, fill, fillOpacity, strokeWidth }]), una fila por fecha con varias claves.
// `detailed` agrega ejes; `showAverage`, el promedio de cada serie como línea cortada con su valor.
const TrendChart = ({
    data, series, color = 'var(--accent)', height = 60, theme = 'dark', detailed = false, showAverage = true,
    valueFormatter = oneDecimal, averageFormatter = valueFormatter, axisFormatter = formatNumber, referenceLines = NONE
}) => {
    const fillId = useId();
    const lines = useMemo(() => (
        series?.length ? series.map((entry) => ({ color, ...entry })) : [{ key: 'value', color, fill: true }]
    ), [series, color]);
    const isMulti = lines.length > 1;
    // Una pantalla no muestra más de ~1 punto por píxel: dibujar 16.000 solo hace lento el gráfico.
    const limit = detailed ? 600 : 250;
    const rows = useMemo(() => (
        isMulti ? downsampleStride(data || NONE, limit) : downsampleLTTB(data || NONE, limit, lines[0].key)
    ), [data, limit, isMulti, lines]);
    const { values, averages } = useMemo(() => {
        const byLine = lines.map(({ key }) => (data || NONE).map((row) => row[key]).filter(Number.isFinite));
        return {
            values: byLine.flat(),
            averages: byLine.map((list) => (list.length ? list.reduce((sum, value) => sum + value, 0) / list.length : null))
        };
    }, [data, lines]);

    if (!values.length) return null;

    const isDark = theme === 'dark';
    const yTicks = detailed ? niceTicks([...values, ...referenceLines.map((line) => line.y)], { count: 3, zero: false }) : NONE;
    const averageLabels = averages.map((value) => (value === null ? '' : averageFormatter(value)));
    const labelWidth = showAverage ? Math.max(...averageLabels.map(textWidth)) + 14 : 0;
    const names = lines.map((line) => line.label).filter(Boolean).join(', ');

    return (
        <div className="trend-chart" style={{ height, marginTop: detailed ? 0 : '1rem' }}>
            <Plot
                label={detailed ? `Gráfico${names ? ` de ${names}` : ''}. Usa las flechas izquierda y derecha para recorrerlo.` : undefined}
                margin={detailed ? { right: Math.max(labelWidth, 14) } : { top: 0, right: Math.max(labelWidth, 42) }}
                xDomain={[0, rows.length - 1]}
                xTicks={detailed ? dateTicks(rows) : NONE}
                yDomain={detailed ? undefined : paddedDomain(values)}
                yTicks={yTicks}
                formatY={(value) => axisFormatter(value, tickDecimals(yTicks))}
                targets={rows.map((_, x) => ({ x }))}
                cursor={detailed ? 'line' : null}
                dots={(index) => lines.map((line) => ({ y: rows[index][line.key], color: line.color }))}
                tooltip={(index) => (
                    <Tip
                        title={tooltipDate(rows[index].date)}
                        rows={lines.map((line) => ({
                            label: isMulti ? line.label || line.key : null,
                            swatch: isMulti ? line.color : null,
                            value: valueFormatter(rows[index][line.key])
                        }))}
                    />
                )}
            >
                {({ x, y, width, height: plotHeight }) => (
                    <>
                        {referenceLines.map((line) => (
                            <g key={line.y}>
                                <RuleMark y={y(line.y)} width={width} strokeDasharray="6 4" />
                                <text className="plot-tick" x={5} y={y(line.y) + 14}>{line.label}</text>
                            </g>
                        ))}
                        {showAverage ? lines.map((line, i) => (averages[i] === null ? null : (
                            <g key={line.key}>
                                <RuleMark
                                    y={y(averages[i])}
                                    width={width}
                                    style={{ stroke: line.color, strokeOpacity: isDark ? 0.8 : 0.45, strokeWidth: 1.5, strokeDasharray: '4 3' }}
                                />
                                <text className="plot-average" x={width + 6} y={y(averages[i])} dy="0.32em" style={{ fill: colorDeTexto(line.color) }}>
                                    {averageLabels[i]}
                                </text>
                            </g>
                        ))) : null}
                        {/* key: al cambiar de rango la línea se vuelve a dibujar de izquierda a derecha. */}
                        <g className="plot-draw" key={`${rows[0].date}-${rows.length}`}>
                            {lines.map((line, i) => {
                                const points = rows.map((row, at) => [x(at), Number.isFinite(row[line.key]) ? y(row[line.key]) : NaN]);
                                return (
                                    <g key={line.key} className={isDark && i === 0 ? 'plot-glow' : undefined} style={{ color: line.color }}>
                                        {line.fill ? (
                                            <>
                                                <linearGradient id={`${fillId}${i}`} x1="0" y1="0" x2="0" y2="1">
                                                    <stop offset="5%" stopColor="currentColor" stopOpacity={isDark ? line.fillOpacity ?? 0.22 : 0.08} />
                                                    <stop offset="95%" stopColor="currentColor" stopOpacity={0.01} />
                                                </linearGradient>
                                                <path
                                                    fill={`url(#${fillId}${i})`}
                                                    d={areaPath().curve(curveMonotoneX).y0(plotHeight)(points.filter((point) => Number.isFinite(point[1])))}
                                                />
                                            </>
                                        ) : null}
                                        <LineMark points={points} curve={curveMonotoneX} stroke="currentColor" style={{ strokeWidth: line.strokeWidth ?? 2 }} />
                                    </g>
                                );
                            })}
                        </g>
                    </>
                )}
            </Plot>
        </div>
    );
};

export default memo(TrendChart);
