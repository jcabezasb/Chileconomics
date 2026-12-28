import { useMemo } from 'react';
import { tramaBajo } from '../../../shared/charts/trama';
import { useSvgId, useScrollTrigger } from './hooks';

const DollarExampleBlock = ({ demand, supply }) => {
    const [sectionRef, isTriggered] = useScrollTrigger(0.3);
    const marketClipId = useSvgId('dollar-market');
    const seriesClipId = useSvgId('dollar-series');
    const demandAnimName = useSvgId('dollar-demand');

    const dollarSeries = useMemo(
        () => [820, 860, 840, 900, 950, 910, 980, 930, 990, 960, 1020, 980],
        []
    );

    const marketLayout = useMemo(() => {
        const width = 360;
        const height = 220;
        const padding = 32;
        const quantities = [...demand, ...supply].map((row) => row.quantity);
        const prices = [...demand, ...supply].map((row) => row.price);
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
        const buildPath = (rows) => {
            const points = [...rows]
                .sort((a, b) => a.quantity - b.quantity)
                .map((point) => ({
                    ...point,
                    x: scaleX(point.quantity),
                    y: scaleY(point.price)
                }));
            return points
                .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`)
                .join(' ');
        };

        return {
            width,
            height,
            padding,
            demandPath: buildPath(demand),
            supplyPath: buildPath(supply)
        };
    }, [demand, supply]);

    const seriesLayout = useMemo(() => {
        const width = 360;
        const height = 220;
        const padding = 32;
        const minValue = Math.min(...dollarSeries);
        const maxValue = Math.max(...dollarSeries);
        const scaleX = (index) => {
            if (dollarSeries.length === 1) return padding;
            const ratio = index / (dollarSeries.length - 1);
            return padding + ratio * (width - padding * 2);
        };
        const scaleY = (value) => {
            if (maxValue === minValue) return height - padding;
            const ratio = (value - minValue) / (maxValue - minValue);
            return height - padding - ratio * (height - padding * 2);
        };
        const points = dollarSeries.map((value, index) => [scaleX(index), scaleY(value)]);
        const path = points.map(([x, y], index) => `${index === 0 ? 'M' : 'L'} ${x} ${y}`).join(' ');
        return { width, height, padding, path, trama: tramaBajo(points, height - padding, height - padding * 2) };
    }, [dollarSeries]);

    const sectionClassName = `blog-post-section dollar-example reveal${
        isTriggered ? ' is-visible is-ready' : ''
    }`;
    const demandKeyframes = useMemo(() => {
        const shiftRange = (marketLayout.width - marketLayout.padding * 2) * 0.18;
        const minValue = Math.min(...dollarSeries);
        const maxValue = Math.max(...dollarSeries);
        if (!Number.isFinite(shiftRange)) return '';
        const frames = dollarSeries.map((value, index) => {
            const percent = dollarSeries.length > 1
                ? (index / (dollarSeries.length - 1)) * 100
                : 0;
            const ratio = maxValue === minValue
                ? 0.5
                : (value - minValue) / (maxValue - minValue);
            const shift = (ratio - 0.5) * 2 * shiftRange;
            return `${percent.toFixed(2)}% { transform: translateX(${shift.toFixed(2)}px); }`;
        });
        return `@keyframes ${demandAnimName} { ${frames.join(' ')} }`;
    }, [dollarSeries, marketLayout, demandAnimName]);

    const sectionStyle = {
        '--plot-width': `${seriesLayout.width - seriesLayout.padding * 2}px`
    };

    return (
        <section className={sectionClassName} ref={sectionRef} style={sectionStyle}>
            {demandKeyframes ? <style>{demandKeyframes}</style> : null}
            <span className="blog-block-eyebrow">Concepto 05</span>
            <h2>Ejemplo: precio del dólar en el tiempo</h2>
            <p>
                El precio varía con la demanda. La línea recorre la serie de tiempo y, en paralelo, la
                curva de demanda se desplaza para reflejar esos cambios.
            </p>
            <div className="dollar-grid">
                <div className="dollar-panel">
                    <div className="dollar-title">Oferta y demanda</div>
                    <svg
                        className="dollar-chart"
                        viewBox={`0 0 ${marketLayout.width} ${marketLayout.height}`}
                        role="img"
                        aria-label="Oferta y demanda del dólar"
                    >
                        <defs>
                            <clipPath id={marketClipId} clipPathUnits="userSpaceOnUse">
                                <rect
                                    x={marketLayout.padding}
                                    y={marketLayout.padding}
                                    width={marketLayout.width - marketLayout.padding * 2}
                                    height={marketLayout.height - marketLayout.padding * 2}
                                />
                            </clipPath>
                        </defs>
                        <line
                            x1={marketLayout.padding}
                            y1={marketLayout.height - marketLayout.padding}
                            x2={marketLayout.width - marketLayout.padding}
                            y2={marketLayout.height - marketLayout.padding}
                            className="dollar-axis"
                        />
                        <line
                            x1={marketLayout.padding}
                            y1={marketLayout.padding}
                            x2={marketLayout.padding}
                            y2={marketLayout.height - marketLayout.padding}
                            className="dollar-axis"
                        />
                        <g clipPath={`url(#${marketClipId})`}>
                            <path d={marketLayout.supplyPath} className="dollar-supply" />
                            <g
                                className="dollar-demand-shift"
                                style={{ animationName: demandAnimName }}
                            >
                                <path d={marketLayout.demandPath} className="dollar-demand" />
                            </g>
                        </g>
                    </svg>
                </div>
                <div className="dollar-panel">
                    <div className="dollar-title">Precio del dólar</div>
                    <svg
                        className="dollar-series-chart"
                        viewBox={`0 0 ${seriesLayout.width} ${seriesLayout.height}`}
                        role="img"
                        aria-label="Serie de tiempo del precio del dólar"
                    >
                        <defs>
                            <clipPath id={seriesClipId} clipPathUnits="userSpaceOnUse">
                                <rect
                                    x={seriesLayout.padding}
                                    y={seriesLayout.padding}
                                    width={seriesLayout.width - seriesLayout.padding * 2}
                                    height={seriesLayout.height - seriesLayout.padding * 2}
                                />
                            </clipPath>
                        </defs>
                        <line
                            x1={seriesLayout.padding}
                            y1={seriesLayout.height - seriesLayout.padding}
                            x2={seriesLayout.width - seriesLayout.padding}
                            y2={seriesLayout.height - seriesLayout.padding}
                            className="dollar-axis"
                        />
                        <line
                            x1={seriesLayout.padding}
                            y1={seriesLayout.padding}
                            x2={seriesLayout.padding}
                            y2={seriesLayout.height - seriesLayout.padding}
                            className="dollar-axis"
                        />
                        <g clipPath={`url(#${seriesClipId})`}>
                            <path d={seriesLayout.trama} className="dollar-series-trama" />
                            <path d={seriesLayout.path} className="dollar-series-line" />
                            <line
                                x1={seriesLayout.padding}
                                y1={seriesLayout.padding}
                                x2={seriesLayout.padding}
                                y2={seriesLayout.height - seriesLayout.padding}
                                className="dollar-series-scan"
                            />
                        </g>
                    </svg>
                </div>
            </div>
        </section>
    );
};

export default DollarExampleBlock;
