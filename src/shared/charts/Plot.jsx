import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { DotMark } from './marks';
import { fitTicks, nearestTarget, textWidth } from './scales';
import '../../styles/plot.css';

// Tamaño del contenedor en píxeles (null hasta medirlo). Oculto mide 0: se conserva el último tamaño para no
// desmontar el dibujo y repetir su animación.
const useSize = () => {
    const ref = useRef(null);
    const [size, setSize] = useState(null);
    useLayoutEffect(() => {
        const observer = new ResizeObserver(([entry]) => {
            const { width, height } = entry.contentRect;
            if (!width || !height) return;
            setSize((current) => (current?.width === width && current.height === height ? current : { width, height }));
        });
        observer.observe(ref.current);
        return () => observer.disconnect();
    }, []);
    return [ref, size];
};

const NO_MARGIN = {};

// Base de todos los gráficos del sitio: mide el espacio, dibuja la grilla y los ejes y muestra el tooltip con
// mouse, dedo o flechas del teclado. Lo que se dibuja adentro lo pone cada gráfico en `children`, una función que
// recibe las escalas: x(valor) e y(valor) en píxeles, `unit` (píxeles por unidad de x) y el alto y ancho del área.
//
//   label              descripción para lectores de pantalla; con ella el gráfico se recorre con las flechas.
//   xDomain, yDomain   [mínimo, máximo] de cada eje. Las filas suelen ir en su posición (0, 1, 2...).
//   xTicks             [{ at, label }]; los que no caben se saltan, conservando el último.
//   yTicks, formatY    marcas del eje Y y su texto: formatY(valor, yTicks). Sin yTicks no hay eje ni grilla.
//   targets            [{ x, y? }]: dónde se detiene el cursor. Con `y` se busca el punto más cercano en el plano.
//   tooltip(i), dots(i) contenido del tooltip y puntos destacados [{ y, color }] del objetivo i.
//   cursor             'line' (línea vertical), 'band' (franja del ancho de una unidad) o null.
const Plot = ({
    label, xDomain, yDomain, xTicks = [], yTicks = [], formatY = String, margin = NO_MARGIN,
    targets = [], tooltip, dots, cursor = 'line', onPick, children
}) => {
    const [ref, size] = useSize();
    const [active, setActive] = useState(null); // { index, top }: objetivo elegido y altura del mouse
    const axisWidth = yTicks.reduce((widest, value) => Math.max(widest, textWidth(formatY(value, yTicks))), 0);
    const { top = 8, right = 12, bottom = xTicks.length ? 24 : 0, left = axisWidth ? axisWidth + 12 : 0 } = margin;
    const [x0, x1] = xDomain;
    const [y0, y1] = yDomain || [yTicks[0], yTicks[yTicks.length - 1]];

    const area = useMemo(() => {
        if (!size) return null;
        const width = Math.max(size.width - left - right, 1);
        const height = Math.max(size.height - top - bottom, 1);
        const unit = width / (x1 - x0 || 1);
        return {
            width,
            height,
            unit,
            x: (value) => (x1 === x0 ? width / 2 : (value - x0) * unit),
            y: (value) => height - ((value - y0) / (y1 - y0 || 1)) * height
        };
    }, [size, left, right, top, bottom, x0, x1, y0, y1]);
    // Los trazos solo se recalculan si cambian los datos o el tamaño, no al mover el cursor.
    const drawing = useMemo(() => (area ? children(area) : null), [area, children]);

    const locate = (event) => {
        const box = ref.current.getBoundingClientRect();
        const point = { x: event.clientX - box.left - left, y: event.clientY - box.top - top };
        return { index: nearestTarget(targets, area, point), top: point.y };
    };
    const move = (event) => {
        const next = area && targets.length ? locate(event) : null;
        setActive((current) => (current?.index === next?.index && Math.abs(current?.top - next?.top) < 8 ? current : next));
    };
    const step = (event) => {
        const delta = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
        if (!delta || !targets.length) return;
        event.preventDefault();
        const from = active?.index ?? (delta > 0 ? -1 : targets.length);
        setActive({ index: Math.min(Math.max(from + delta, 0), targets.length - 1), top: 0 });
    };

    const target = active && area ? targets[active.index] : null;
    const at = target ? area.x(target.x) : 0;
    const content = target && tooltip ? tooltip(active.index) : null;
    const marked = target && dots ? dots(active.index).filter((dot) => Number.isFinite(dot.y)) : [];
    // La línea del cursor baja desde el punto más alto, como en la curva del encabezado.
    const cursorTop = marked.length ? Math.min(...marked.map((dot) => area.y(dot.y))) : 0;

    return (
        <div
            ref={ref}
            className="plot"
            role={label ? 'group' : undefined}
            aria-label={label}
            tabIndex={tooltip && label ? 0 : undefined}
            onPointerMove={tooltip ? move : undefined}
            onPointerDown={tooltip ? move : undefined}
            onPointerLeave={() => setActive(null)}
            onBlur={() => setActive(null)}
            onKeyDown={tooltip ? step : undefined}
            onClick={onPick && area ? (event) => onPick(locate(event).index) : undefined}
        >
            {area ? (
                <svg width={size.width} height={size.height} aria-hidden="true">
                    <g transform={`translate(${left},${top})`}>
                        {yTicks.map((value) => (
                            <g key={value} transform={`translate(0,${area.y(value)})`}>
                                <line className="plot-grid" x2={area.width} />
                                <text className="plot-tick" x={-8} dy="0.32em" textAnchor="end">{formatY(value, yTicks)}</text>
                            </g>
                        ))}
                        {target && cursor === 'band' ? <rect className="plot-band" x={at - area.unit / 2} width={area.unit} height={area.height} /> : null}
                        {drawing}
                        {xTicks.length && yTicks.length ? <line className="plot-axis" y1={area.height} y2={area.height} x2={area.width} /> : null}
                        {fitTicks(xTicks, area.x).map((tick) => (
                            <text key={tick.at} className="plot-tick" x={area.x(tick.at)} y={area.height + 17} textAnchor="middle">{tick.label}</text>
                        ))}
                        {target && cursor === 'line' ? <line className="plot-cursor" x1={at} x2={at} y1={cursorTop} y2={area.height} /> : null}
                        {marked.map((dot) => <DotMark key={dot.color} x={at} y={area.y(dot.y)} color={dot.color} r={5} />)}
                    </g>
                </svg>
            ) : null}
            {content ? (
                <div
                    className={`plot-tooltip${at > area.width / 2 ? ' is-left' : ''}`}
                    aria-live="polite"
                    style={{ left: left + at, top: Math.min(Math.max(active.top, 0), area.height * 0.6) }}
                >
                    {content}
                </div>
            ) : null}
        </div>
    );
};

export default Plot;
