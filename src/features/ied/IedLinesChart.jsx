import { memo } from 'react';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatNumber } from '../../shared/utils/format';
import { iedLineStyle, iedSwatchBackground } from './iedSeries';

const thousands = (value) => formatNumber(value / 1000, 0);

// La muestra de cada fila sale del estilo de su serie (Recharts no pasa el trazo discontinuo al
// tooltip). Se busca por el id, porque las filas se ordenan por valor.
const LinesTooltip = ({ active, payload, label, series }) => {
    if (!active || !payload?.length) return null;
    const rows = [...payload].sort((a, b) => b.value - a.value);
    return (
        <div className="ied-lines-tooltip">
            <strong>{label}</strong>
            {rows.map((row) => (
                <span key={row.dataKey}>
                    <i style={{ background: iedSwatchBackground(iedLineStyle(series.findIndex((entry) => entry.id === row.dataKey))) }} aria-hidden="true" />
                    {row.name}
                    <b>{formatNumber(row.value, 0)}</b>
                </span>
            ))}
        </div>
    );
};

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
            <ResponsiveContainer width="100%" height="100%">
                <LineChart
                    data={rows}
                    margin={{ top: 12, right: 16, bottom: 4, left: 0 }}
                    onClick={(state) => {
                        if (Number.isFinite(state?.activeLabel)) onChooseYear(state.activeLabel);
                    }}
                >
                    <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="2 4" />
                    <XAxis dataKey="year" tick={{ fill: 'var(--text-secondary)', fontSize: 12 }} axisLine={{ stroke: 'var(--border)' }} tickLine={false} />
                    <YAxis
                        tickFormatter={thousands}
                        tick={{ fill: 'var(--text-secondary)', fontSize: 12 }}
                        axisLine={false}
                        tickLine={false}
                        width={40}
                    />
                    <ReferenceLine x={year} stroke="var(--text-secondary)" strokeDasharray="3 3" />
                    <Tooltip content={<LinesTooltip series={series} />} cursor={{ stroke: 'var(--text-secondary)', strokeOpacity: 0.4 }} />
                    {series.map((entry, index) => (
                        <Line
                            key={entry.id}
                            type="monotone"
                            dataKey={entry.id}
                            name={entry.label}
                            stroke={iedLineStyle(index).color}
                            strokeDasharray={iedLineStyle(index).dash}
                            strokeWidth={activeId === entry.id ? 3 : 2}
                            strokeOpacity={activeId && activeId !== entry.id ? 0.2 : 1}
                            dot={false}
                            activeDot={{ r: 4, stroke: 'var(--bg-card)', strokeWidth: 2 }}
                            isAnimationActive={false}
                            onMouseEnter={() => onHover(entry.id)}
                            onMouseLeave={() => onHover(null)}
                        />
                    ))}
                </LineChart>
            </ResponsiveContainer>
        </div>
    </div>
);

export default memo(IedLinesChart);
