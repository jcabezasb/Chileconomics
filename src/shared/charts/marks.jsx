import { curveLinear, line } from 'd3-shape';

// Línea por puntos [[x, y]] en píxeles. Los puntos sin valor se saltan; con `gaps` cortan la línea.
export const LineMark = ({ points, curve = curveLinear, gaps = false, ...props }) => {
    const hasValue = (point) => Number.isFinite(point[1]);
    const path = line().curve(curve).defined(hasValue)(gaps ? points : points.filter(hasValue));
    return path ? <path className="plot-line" d={path} {...props} /> : null;
};

// Barra desde `from` (la base) hasta `to`, con las dos esquinas del extremo redondeadas.
export const BarMark = ({ x, width, from, to, radius = 3, ...props }) => {
    if (!Number.isFinite(to) || !Number.isFinite(from)) return null;
    const r = Math.min(radius, width / 2, Math.abs(to - from));
    const inner = to < from ? to + r : to - r;
    return (
        <path
            d={`M${x},${from}V${inner}Q${x},${to} ${x + r},${to}H${x + width - r}Q${x + width},${to} ${x + width},${inner}V${from}Z`}
            {...props}
        />
    );
};

// Rango (mínimo a máximo) con topes del ancho `cap`.
export const RangeMark = ({ x, low, high, cap = 0, ...props }) => (
    <path className="plot-line" d={`M${x},${low}V${high}M${x - cap / 2},${low}h${cap}M${x - cap / 2},${high}h${cap}`} {...props} />
);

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
