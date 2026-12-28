import Plot from './Plot';
import { AreaMark, DotMark, LineMark } from './marks';

// Minigráfico sin ejes: la línea con su trama, de punta a punta de su contenedor. values: números; con `cero`, la
// base es el cero y no el mínimo; `marcado` destaca un punto. Los demás datos (label, tooltip, onPick...) son los de Plot.
const Mini = ({ values, color = 'var(--accent)', cero = false, marcado = -1, ...plot }) => (
    <Plot
        margin={{ top: 3, right: 0, bottom: 0, left: 0 }}
        xDomain={[0, values.length - 1]}
        yDomain={[cero ? 0 : Math.min(...values), Math.max(...values)]}
        {...plot}
    >
        {({ x, y, height }) => {
            const points = values.map((value, at) => [x(at), y(value)]);
            return (
                <>
                    <AreaMark points={points} height={height} stroke={color} />
                    <LineMark points={points} stroke={color} style={{ strokeWidth: 1.5 }} />
                    {points[marcado] ? <DotMark x={points[marcado][0]} y={points[marcado][1]} color={color} /> : null}
                </>
            );
        }}
    </Plot>
);

export default Mini;
