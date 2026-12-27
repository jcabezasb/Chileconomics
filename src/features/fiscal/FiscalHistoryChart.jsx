import Plot from '../../shared/charts/Plot';
import { BarMark, DotMark, LineMark, RuleMark, Tip } from '../../shared/charts/marks';
import { niceTicks } from '../../shared/charts/scales';
import { FISCAL_COLORS as COLORS } from './fiscalFormat';

const MAX_BAR = 34;
const GAP = 2;

// Historia anual. series: [{ key, name, color, format, type: 'bar' | 'line', signed }]
// signed: colorea cada barra según su signo (balance, variaciones).
const FiscalHistoryChart = ({ data, series, axisFormat }) => {
    const values = data.flatMap((row) => series.map((item) => row[item.key])).filter(Number.isFinite);
    if (!values.length) return <p className="fiscal-empty">Sin datos para esta vista.</p>;
    const bars = series.filter((item) => item.type !== 'line');
    const lines = series.filter((item) => item.type === 'line');

    return (
        <div className="fiscal-chart">
            <Plot
                label={`Historia anual de ${series.map((item) => item.name).join(', ')}. Usa las flechas izquierda y derecha para recorrerla.`}
                xDomain={[-0.5, data.length - 0.5]}
                xTicks={data.map((row, at) => ({ at, label: row.label }))}
                yTicks={niceTicks(values)}
                formatY={axisFormat}
                targets={data.map((_, x) => ({ x }))}
                cursor="band"
                tooltip={(index) => {
                    const row = data[index];
                    return (
                        <Tip
                            title={row.partial ? `${row.label.replace('*', '')} (${row.period.short})` : row.label}
                            rows={series.map((item) => ({ label: item.name, swatch: item.color, value: item.format(row[item.key]) }))}
                        />
                    );
                }}
            >
                {({ x, y, unit, width }) => {
                    const barWidth = Math.min((unit * 0.8 - GAP * (bars.length - 1)) / Math.max(bars.length, 1), MAX_BAR);
                    const start = -((barWidth + GAP) * bars.length - GAP) / 2;
                    return (
                        <>
                            {bars.map((item, i) => data.map((row, at) => (Number.isFinite(row[item.key]) ? (
                                <BarMark
                                    key={`${item.key}-${row.label}`}
                                    x={x(at) + start + i * (barWidth + GAP)}
                                    width={barWidth}
                                    from={y(0)}
                                    to={y(row[item.key])}
                                    color={item.signed ? (row[item.key] < 0 ? COLORS.down : COLORS.up) : item.color}
                                    opacity={row.partial ? 0.5 : 1}
                                />
                            ) : null)))}
                            {values.some((value) => value < 0) ? <RuleMark y={y(0)} width={width} /> : null}
                            {lines.map((item) => {
                                const points = data.map((row, at) => [x(at), Number.isFinite(row[item.key]) ? y(row[item.key]) : NaN]);
                                return (
                                    <g key={item.key}>
                                        <LineMark points={points} gaps stroke={item.color} />
                                        {points.filter((point) => Number.isFinite(point[1])).map(([cx, cy]) => <DotMark key={cx} x={cx} y={cy} r={3} color={item.color} />)}
                                    </g>
                                );
                            })}
                        </>
                    );
                }}
            </Plot>
        </div>
    );
};

export default FiscalHistoryChart;
