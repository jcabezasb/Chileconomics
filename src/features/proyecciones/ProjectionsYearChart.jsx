import { memo } from 'react';
import Plot from '../../shared/charts/Plot';
import { BarMark, RangeMark, RuleMark, Tip } from '../../shared/charts/marks';
import { niceTicks } from '../../shared/charts/scales';
import { axisPercent, formatGrowth, productColor } from './projectionsView';

const GAP = 2;

// Vista "Por año": barras grises con el crecimiento efectivo de los últimos años y, en los años
// siguientes, una barra por cada producto con su última proyección (el IPoM con su rango).
const ProjectionsYearChart = ({ rows, products, editions, hoveredId }) => {
    // Barras de cada año, centradas en él: el dato efectivo o los productos que proyectan ese año.
    const groups = rows.map((row) => [
        ...(Number.isFinite(row.actual) ? [{ id: 'actual', name: 'PIB efectivo', color: 'var(--proj-actual)', value: row.actual, text: row.actual, max: 30 }] : []),
        ...products.filter((product) => row[`${product.id}Range`]).map((product) => {
            const range = row[`${product.id}Range`];
            return { id: product.id, name: editions[product.id], color: productColor(product.id), value: range.mid, text: range, range, max: 22 };
        })
    ]);
    const values = groups.flat().flatMap(({ value, range }) => (range ? [range.low, range.high] : [value]));

    return (
        <div className="proj-plot">
            <Plot
                label="Crecimiento del PIB por año, efectivo y proyectado. Usa las flechas izquierda y derecha para recorrerlo."
                xDomain={[-0.5, rows.length - 0.5]}
                xTicks={rows.map((row, at) => ({ at, label: row.year }))}
                yTicks={niceTicks(values) || [0, 1]}
                formatY={axisPercent}
                targets={rows.map((_, x) => ({ x }))}
                cursor="band"
                tooltip={(index) => (
                    <Tip
                        title={rows[index].year}
                        rows={groups[index].map(({ name, color, text }) => ({ label: name, swatch: color, value: formatGrowth(text) }))}
                    />
                )}
            >
                {({ x, y, unit, width }) => (
                    <>
                        {groups.map((bars, at) => {
                            const barWidth = Math.min((unit * 0.78) / bars.length - GAP, bars[0]?.max);
                            const start = x(at) - ((barWidth + GAP) * bars.length - GAP) / 2;
                            return bars.map(({ id, color, value, range }, i) => {
                                const left = start + i * (barWidth + GAP);
                                return (
                                    <g key={`${rows[at].year}-${id}`} opacity={hoveredId && hoveredId !== id ? 0.3 : 1}>
                                        <BarMark x={left} width={barWidth} from={y(0)} to={y(value)} color={color} />
                                        {id === 'ipom' ? (
                                            <RangeMark x={left + barWidth / 2} low={y(range.low)} high={y(range.high)} cap={8} stroke="var(--text-primary)" />
                                        ) : null}
                                    </g>
                                );
                            });
                        })}
                        {values.some((value) => value < 0) ? <RuleMark y={y(0)} width={width} /> : null}
                    </>
                )}
            </Plot>
        </div>
    );
};

export default memo(ProjectionsYearChart);
