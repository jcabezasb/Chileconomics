import Plot from '../../shared/charts/Plot';
import { RuleMark, Tip } from '../../shared/charts/marks';
import { niceTicks } from '../../shared/charts/scales';
import { formatNumber } from '../../shared/utils/format';
import { PIB_COMPONENT_COLORS } from './pibColors';

const COMPONENTS = [
    { key: 'consumo', name: 'Consumo' },
    { key: 'inversion', name: 'Inversión' },
    { key: 'gasto', name: 'Gasto Gob.' },
    { key: 'export', name: 'Exportaciones' },
    { key: 'import', name: 'Importaciones' }
];
const sum = (values) => values.reduce((total, value) => total + value, 0);

// Barra apilada por trimestre: los componentes del gasto hacia arriba y las importaciones, que restan, hacia abajo.
// data: una fila o varias, { name, consumo, inversion, gasto, export, import (negativo) }.
const PibComparisonChart = ({ data }) => {
    const rows = [data].flat();
    // Tramos [desde, hasta] de cada componente: lo positivo se apila sobre el cero y lo negativo, debajo.
    const stacks = rows.map((row) => COMPONENTS.map(({ key }, i) => {
        const value = row[key] || 0;
        const base = sum(COMPONENTS.slice(0, i).map((previous) => row[previous.key] || 0).filter((other) => (other < 0) === (value < 0)));
        return [base, base + value];
    }));

    return (
        <div style={{ width: '100%', height: '100%', minHeight: '340px' }}>
            <Plot
                label="Composición del PIB por componente. Usa las flechas izquierda y derecha para recorrerla."
                margin={{ top: 20 }}
                xDomain={[-0.5, rows.length - 0.5]}
                xTicks={rows.map((row, at) => ({ at, label: row.name }))}
                yTicks={niceTicks(stacks.flat(2), { count: 6 })}
                formatY={(value) => formatNumber(value, 0)}
                targets={rows.map((_, x) => ({ x }))}
                cursor={null}
                tooltip={(index) => (
                    <Tip
                        title={rows.length > 1 ? rows[index].name : 'Composición'}
                        rows={COMPONENTS.map(({ key, name }) => ({
                            label: name, swatch: PIB_COMPONENT_COLORS[key], value: `${formatNumber(Math.abs(rows[index][key]), 1)} MM CLP`
                        }))}
                    />
                )}
            >
                {({ x, y, unit, width }) => {
                    const barWidth = Math.min(unit * 0.8, rows.length > 1 ? Math.max(28, Math.min(70, 320 / rows.length)) : 120);
                    return (
                        <>
                            {stacks.map((stack, at) => stack.map(([from, to], i) => (
                                <rect
                                    key={`${rows[at].name}-${COMPONENTS[i].key}`}
                                    x={x(at) - barWidth / 2}
                                    width={barWidth}
                                    y={y(Math.max(from, to))}
                                    height={Math.max(y(Math.min(from, to)) - y(Math.max(from, to)), 0)}
                                    fill={PIB_COMPONENT_COLORS[COMPONENTS[i].key]}
                                />
                            )))}
                            <RuleMark y={y(0)} width={width} style={{ strokeWidth: 2 }} />
                        </>
                    );
                }}
            </Plot>
        </div>
    );
};

export default PibComparisonChart;
