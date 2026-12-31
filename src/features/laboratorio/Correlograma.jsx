import Plot from '../../shared/charts/Plot';
import { BarMark, RuleMark, Tip } from '../../shared/charts/marks';
import { niceTicks, tickDecimals } from '../../shared/charts/scales';
import { formatNumber } from '../../shared/utils/format';

// Autocorrelación en cada rezago, con la banda donde caería el 95% si no hubiera ninguna. En verde, las que se salen.
const Correlograma = ({ valores, banda, label }) => {
    const yTicks = niceTicks([...valores, banda, -banda], { count: 4 });
    const color = (valor) => (Math.abs(valor) > banda ? 'var(--accent)' : 'var(--serie-3)');
    return (
        <div className="lab-grafico is-bajo">
            <Plot
                label={`${label}. Usa las flechas izquierda y derecha para recorrerlo.`}
                xDomain={[0.4, valores.length + 0.6]}
                xTicks={[1, 6, 12, 18, 24].filter((at) => at <= valores.length).map((at) => ({ at, label: String(at) }))}
                yTicks={yTicks}
                formatY={(valor) => formatNumber(valor, tickDecimals(yTicks))}
                cursor="band"
                targets={valores.map((_, i) => ({ x: i + 1 }))}
                tooltip={(i) => (
                    <Tip
                        title={`Rezago ${i + 1}`}
                        rows={[
                            { label: 'Autocorrelación', value: formatNumber(valores[i], 2), swatch: color(valores[i]) },
                            { label: 'Banda', value: `±${formatNumber(banda, 2)}` }
                        ]}
                    />
                )}
            >
                {({ x, y, width, unit }) => (
                    <>
                        <rect className="lab-banda" y={y(banda)} width={width} height={y(-banda) - y(banda)} />
                        <RuleMark y={y(0)} width={width} />
                        {valores.map((valor, i) => (
                            <BarMark key={i} x={x(i + 1) - unit * 0.3} width={unit * 0.6} from={y(0)} to={y(valor)} color={color(valor)} />
                        ))}
                    </>
                )}
            </Plot>
        </div>
    );
};

export default Correlograma;
