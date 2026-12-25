import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useScrollTrigger } from './hooks';

const CurveAnimationBlock = ({
    rows,
    kicker,
    heading,
    description,
    quantityLabel,
    curveTitle,
    curveColor
}) => {
    const stageRef = useRef(null);
    const chartRef = useRef(null);
    const priceRefs = useRef([]);
    const qtyRefs = useRef([]);
    const [animatedPoints, setAnimatedPoints] = useState([]);
    const [sectionRef, isTriggered] = useScrollTrigger(0.3);

    const chartData = useMemo(
        () => [...rows].sort((a, b) => a.quantity - b.quantity),
        [rows]
    );

    const chartLayout = useMemo(() => {
        const width = 360;
        const height = 230;
        const padding = 36;
        const quantities = chartData.map((point) => point.quantity);
        const prices = chartData.map((point) => point.price);
        const minQ = Math.min(...quantities);
        const maxQ = Math.max(...quantities);
        const minP = Math.min(...prices);
        const maxP = Math.max(...prices);

        const scaleX = (value) => {
            if (maxQ === minQ) return padding;
            const ratio = (value - minQ) / (maxQ - minQ);
            return padding + ratio * (width - padding * 2);
        };

        const scaleY = (value) => {
            if (maxP === minP) return height - padding;
            const ratio = (value - minP) / (maxP - minP);
            return height - padding - ratio * (height - padding * 2);
        };

        const points = chartData.map((point) => ({
            ...point,
            x: scaleX(point.quantity),
            y: scaleY(point.price)
        }));

        const path = points
            .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`)
            .join(' ');

        return { width, height, padding, points, path };
    }, [chartData]);

    useLayoutEffect(() => {
        const updatePositions = () => {
            const stage = stageRef.current;
            const chart = chartRef.current;
            if (!stage || !chart) return;

            const stageRect = stage.getBoundingClientRect();
            const chartRect = chart.getBoundingClientRect();
            const scaleX = chartRect.width / chartLayout.width;
            const scaleY = chartRect.height / chartLayout.height;
            const pointsByPrice = new Map(chartLayout.points.map((point) => [point.price, point]));

            const nextPoints = rows
                .map((row, index) => {
                    const priceEl = priceRefs.current[index];
                    const qtyEl = qtyRefs.current[index];
                    const chartPoint = pointsByPrice.get(row.price);
                    if (!priceEl || !qtyEl || !chartPoint) return null;

                    const priceRect = priceEl.getBoundingClientRect();
                    const qtyRect = qtyEl.getBoundingClientRect();
                    const pointX = chartRect.left + chartPoint.x * scaleX;
                    const pointY = chartRect.top + chartPoint.y * scaleY;
                    const priceX = priceRect.left + priceRect.width / 2 - stageRect.left;
                    const priceY = priceRect.top + priceRect.height / 2 - stageRect.top;
                    const qtyX = qtyRect.left + qtyRect.width / 2 - stageRect.left;
                    const qtyY = qtyRect.top + qtyRect.height / 2 - stageRect.top;
                    const mergeX = (priceX + qtyX) / 2;
                    const mergeY = (priceY + qtyY) / 2;

                    return {
                        id: row.price,
                        price: row.price,
                        quantity: row.quantity,
                        priceX,
                        priceY,
                        qtyX,
                        qtyY,
                        mergeX,
                        mergeY,
                        pointX: pointX - stageRect.left,
                        pointY: pointY - stageRect.top
                    };
                })
                .filter(Boolean);

            if (nextPoints.length) {
                setAnimatedPoints(nextPoints);
            }
        };

        updatePositions();
        if (document.fonts && document.fonts.ready) {
            document.fonts.ready.then(() => window.requestAnimationFrame(updatePositions));
        }

        const handleResize = () => window.requestAnimationFrame(updatePositions);
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, [chartLayout, rows]);

    const animationReady = animatedPoints.length === rows.length;
    const sectionClassName = `blog-post-section blog-demand blog-demand-freeze reveal${
        isTriggered ? ' is-visible' : ''
    }${animationReady && isTriggered ? ' is-ready' : ''}`;
    const sectionStyle = curveColor ? { '--curve-color': curveColor } : undefined;

    return (
        <section className={sectionClassName} style={sectionStyle} ref={sectionRef}>
            <span className="blog-block-eyebrow">{kicker}</span>
            <h2>{heading}</h2>
            <p>{description}</p>
            <div className="blog-post-figure blog-demand-stage" ref={stageRef}>
                <div className="blog-table" aria-hidden="true">
                    <div className="blog-table-header">
                        <span>Precio</span>
                        <span>{quantityLabel}</span>
                    </div>
                    <div className="blog-table-rows">
                        {rows.map((row, index) => (
                            <div key={row.price} className="blog-table-row">
                                <span
                                    className="blog-table-price"
                                    ref={(el) => {
                                        priceRefs.current[index] = el;
                                    }}
                                >
                                    {row.price}
                                </span>
                                <span
                                    className="blog-table-qty"
                                    ref={(el) => {
                                        qtyRefs.current[index] = el;
                                    }}
                                >
                                    {row.quantity}
                                </span>
                            </div>
                        ))}
                    </div>
                </div>
                <div className="blog-block-visual">
                    <div className="blog-visual-header">
                        <strong className="demand-title">{curveTitle}</strong>
                    </div>
                    <svg
                        ref={chartRef}
                        className="blog-demand-chart"
                        width="100%"
                        height="100%"
                        viewBox={`0 0 ${chartLayout.width} ${chartLayout.height}`}
                        role="img"
                        aria-label={`${curveTitle} basada en la tabla`}
                    >
                        <line
                            x1={chartLayout.padding}
                            y1={chartLayout.height - chartLayout.padding}
                            x2={chartLayout.width - chartLayout.padding}
                            y2={chartLayout.height - chartLayout.padding}
                            className="demand-axis"
                        />
                        <line
                            x1={chartLayout.padding}
                            y1={chartLayout.padding}
                            x2={chartLayout.padding}
                            y2={chartLayout.height - chartLayout.padding}
                            className="demand-axis"
                        />
                        <path
                            d={chartLayout.path}
                            className="demand-line"
                            vectorEffect="non-scaling-stroke"
                        />
                        {chartLayout.points.map((point) => (
                            <circle
                                key={`${point.price}-${point.quantity}`}
                                className="demand-point"
                                cx={point.x}
                                cy={point.y}
                                r="5"
                            />
                        ))}
                        <text
                            x={chartLayout.width / 2}
                            y={chartLayout.height - 10}
                            textAnchor="middle"
                            className="demand-axis-label"
                        >
                            Cantidad (Q)
                        </text>
                        <text
                            x="12"
                            y={chartLayout.height / 2}
                            textAnchor="middle"
                            className="demand-axis-label"
                            transform={`rotate(-90 12 ${chartLayout.height / 2})`}
                        >
                            Precio (P)
                        </text>
                    </svg>
                </div>
                {animationReady ? (
                    <div className="demand-animate-layer" aria-hidden="true">
                        {animatedPoints.map((point) => (
                            <div
                                key={point.id}
                                className="demand-animate-item"
                                style={{
                                    '--point-x': `${point.pointX}px`,
                                    '--point-y': `${point.pointY}px`,
                                    '--merge-x': `${point.mergeX}px`,
                                    '--merge-y': `${point.mergeY}px`
                                }}
                            >
                                <span
                                    className="demand-animate-label demand-animate-price"
                                    style={{
                                        '--start-x': `${point.priceX}px`,
                                        '--start-y': `${point.priceY}px`
                                    }}
                                >
                                    {point.price}
                                </span>
                                <span
                                    className="demand-animate-label demand-animate-qty"
                                    style={{
                                        '--start-x': `${point.qtyX}px`,
                                        '--start-y': `${point.qtyY}px`
                                    }}
                                >
                                    {point.quantity}
                                </span>
                                <span className="demand-animate-dot" />
                            </div>
                        ))}
                    </div>
                ) : null}
            </div>
        </section>
    );
};

export default CurveAnimationBlock;
