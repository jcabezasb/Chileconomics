import { curveLinear, line } from 'd3-shape';
import { tramaBajo, tramaBarra } from './trama';

// Línea por puntos [[x, y]] en píxeles. Los puntos sin valor se saltan; con `gaps` cortan la línea.
export const LineMark = ({ points, curve = curveLinear, gaps = false, ...props }) => {
    const hasValue = (point) => Number.isFinite(point[1]);
    const path = line().curve(curve).defined(hasValue)(gaps ? points : points.filter(hasValue));
    return path ? <path className="plot-line" d={path} {...props} /> : null;
};

// Trama de puntos bajo una línea, hasta el fondo del área (`height`).
export const AreaMark = ({ points, height, escalon, ...props }) => (
    <path className="plot-trama" d={tramaBajo(points.filter((point) => Number.isFinite(point[1])), height, height, escalon)} {...props} />
);

// Barra desde `from` (la base) hasta `to`: una línea en el extremo y la trama hacia la base. Al aparecer crece desde
// `cero`: en una barra apilada es el mismo para todos los tramos, que así crecen unidos.
export const BarMark = ({ x, width, from, to, cero = from, color, ...props }) => {
    if (!Number.isFinite(to) || !Number.isFinite(from)) return null;
    return (
        <g className="plot-bar" style={{ transformOrigin: `0 ${cero - Math.min(from, to)}px` }} stroke={color} fill={color} {...props}>
            <rect x={x} y={Math.min(from, to)} width={width} height={Math.abs(from - to)} />
            <path className="plot-trama" d={tramaBarra(x, width, from, to)} />
            <path className="plot-bar-cap" d={`M${x},${to}h${width}`} />
        </g>
    );
};

// Rango (mínimo a máximo) con topes del ancho `cap`.
export const RangeMark = ({ x, low, high, cap = 0, ...props }) => (
    <path className="plot-line" d={`M${x},${low}V${high}M${x - cap / 2},${low}h${cap}M${x - cap / 2},${high}h${cap}`} {...props} />
);

// Punto de un dato: hueco, con el borde del color de su serie.
export const DotMark = ({ x = 0, y, color, r = 4 }) => <circle className="plot-dot" cx={x} cy={y} r={r} stroke={color} />;

// Línea horizontal de referencia (cero, meta, promedio).
export const RuleMark = ({ y, width, ...props }) => <line className="plot-rule" y1={y} y2={y} x2={width} {...props} />;

// Contenido del tooltip, igual en todos los gráficos. rows: [{ label, value, swatch }].
export const Tip = ({ title, rows }) => (
    <>
        <strong>{title}</strong>
        {rows.map(({ label, value, swatch }) => (
            <span key={label || value}>
                {swatch ? <i style={{ background: swatch }} /> : null}
                {label}
                <b>{value}</b>
            </span>
        ))}
    </>
);
