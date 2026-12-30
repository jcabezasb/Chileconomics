import { memo } from 'react';
import Plot from '../../shared/charts/Plot';
import { AreaMark, LineMark, Tip } from '../../shared/charts/marks';
import { niceTicks, tickDecimals } from '../../shared/charts/scales';
import { formatNumber } from '../../shared/utils/format';
import { iedLineStyle, iedSwatchBackground } from './iedSeries';

const thousands = (value, ticks) => formatNumber(value / 1000, tickDecimals(ticks, 1000));

// Vista tradicional: stock por año de los principales países (o regiones), una línea por cada uno.
// La leyenda destaca una serie; la línea vertical marca el año elegido; tocar el gráfico cambia de año.
const IedLinesChart = ({ series, rows, year, activeId, onHover, onSelect, onChooseYear }) => (
    <div className="ied-lines">
        <div className="ied-lines-legend" role="list">
            {series.map((entry, index) => (
                <button
                    key={entry.id}
                    type="button"
                    role="listitem"
                    className={`ied-lines-key${activeId === entry.id ? ' is-active' : ''}${activeId && activeId !== entry.id ? ' is-dim' : ''}`}
                    onMouseEnter={() => onHover(entry.id)}
                    onMouseLeave={() => onHover(null)}
                    onClick={() => onSelect(entry.id)}
                >
                    <i style={{ background: iedSwatchBackground(iedLineStyle(index)) }} aria-hidden="true" />
                    {entry.label}
                </button>
            ))}
        </div>
        {/* La unidad va como texto y no girada junto al eje: girada se cortaba en celular (issue #87). */}
        <p className="ied-lines-unit">Miles de millones de US$</p>
        <div className="ied-lines-plot">
            <Plot
                label="Stock de inversión por año. Usa las flechas izquierda y derecha para recorrerlo."
                xDomain={[0, rows.length - 1]}
                xTicks={rows.map((row, at) => ({ at, label: row.year }))}
                yTicks={niceTicks(rows.flatMap((row) => series.map((entry) => row[entry.id])))}
                formatY={thousands}
                targets={rows.map((_, x) => ({ x }))}
                onPick={(index) => onChooseYear(rows[index].year)}
                dots={(index) => series.map((entry, i) => ({ y: rows[index][entry.id], color: iedLineStyle(i).color }))}
                tooltip={(index) => (
                    <Tip
                        title={rows[index].year}
                        rows={series
                            .map((entry, i) => ({ entry, swatch: iedSwatchBackground(iedLineStyle(i)), amount: rows[index][entry.id] }))
                            .filter(({ amount }) => Number.isFinite(amount))
                            .sort((a, b) => b.amount - a.amount)
                            .map(({ entry, swatch, amount }) => ({ label: entry.label, swatch, value: formatNumber(amount, 0) }))}
                    />
                )}
            >
                {({ x, y, height }) => {
                    const chosen = rows.findIndex((row) => row.year === year);
                    const pointsOf = ({ id }) => rows.map((row, at) => [x(at), Number.isFinite(row[id]) ? y(row[id]) : NaN]);
                    // La trama va bajo la línea destacada; si no hay ninguna, bajo la primera (la mayor).
                    const main = Math.max(series.findIndex((entry) => entry.id === activeId), 0);
                    return (
                        <>
                            {chosen >= 0 ? <line className="plot-cursor is-fixed" x1={x(chosen)} x2={x(chosen)} y2={height} /> : null}
                            {series.length ? <AreaMark points={pointsOf(series[main])} height={height} stroke={iedLineStyle(main).color} /> : null}
                            {series.map((entry, index) => (
                                <LineMark
                                    key={entry.id}
                                    points={pointsOf(entry)}
                                    stroke={iedLineStyle(index).color}
                                    strokeDasharray={iedLineStyle(index).dash}
                                    style={{ strokeWidth: activeId === entry.id ? 3 : 2 }}
                                    strokeOpacity={activeId && activeId !== entry.id ? 0.2 : 1}
                                    onPointerEnter={() => onHover(entry.id)}
                                    onPointerLeave={() => onHover(null)}
                                />
                            ))}
                        </>
                    );
                }}
            </Plot>
        </div>
    </div>
);

export default memo(IedLinesChart);
