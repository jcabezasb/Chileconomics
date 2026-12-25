import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { formatNumber } from '../../../shared/utils/format';
import { useScrollTrigger } from './hooks';
import { findEquilibrium, buildCurveLayout } from './mercado';

const EquilibriumBlock = ({ demand, supply }) => {
    const stageRef = useRef(null);
    const demandRef = useRef(null);
    const supplyRef = useRef(null);
    const combinedRef = useRef(null);
    const [motion, setMotion] = useState(null);
    const [sectionRef, isTriggered] = useScrollTrigger(0.3);

    const bounds = useMemo(() => {
        const quantities = [...demand, ...supply].map((row) => row.quantity);
        const prices = [...demand, ...supply].map((row) => row.price);
        return {
            minQ: Math.min(...quantities),
            maxQ: Math.max(...quantities),
            minP: Math.min(...prices),
            maxP: Math.max(...prices)
        };
    }, [demand, supply]);

    const demandLayout = useMemo(() => buildCurveLayout(demand, bounds), [demand, bounds]);
    const supplyLayout = useMemo(() => buildCurveLayout(supply, bounds), [supply, bounds]);

    const equilibriumPoint = useMemo(() => findEquilibrium(demand, supply), [demand, supply]);
    const equilibriumLabel = equilibriumPoint
        ? {
            price: formatNumber(Math.round(equilibriumPoint.price), 0),
            quantity: formatNumber(Math.round(equilibriumPoint.quantity), 0)
        }
        : null;

    const equilibriumX = equilibriumPoint ? demandLayout.scaleX(equilibriumPoint.quantity) : null;
    const equilibriumY = equilibriumPoint ? demandLayout.scaleY(equilibriumPoint.price) : null;

    useLayoutEffect(() => {
        const updatePositions = () => {
            const stage = stageRef.current;
            const demandChart = demandRef.current;
            const supplyChart = supplyRef.current;
            const combinedChart = combinedRef.current;
            if (!stage || !demandChart || !supplyChart || !combinedChart) return;

            const stageRect = stage.getBoundingClientRect();
            const demandRect = demandChart.getBoundingClientRect();
            const supplyRect = supplyChart.getBoundingClientRect();
            const combinedRect = combinedChart.getBoundingClientRect();

            const endX = combinedRect.left + combinedRect.width / 2 - stageRect.left;
            const endY = combinedRect.top + combinedRect.height / 2 - stageRect.top;
            const endW = combinedRect.width;
            const endH = combinedRect.height;

            const demandScaleX = demandRect.width / combinedRect.width;
            const demandScaleY = demandRect.height / combinedRect.height;
            const supplyScaleX = supplyRect.width / combinedRect.width;
            const supplyScaleY = supplyRect.height / combinedRect.height;

            setMotion({
                endX,
                endY,
                endW,
                endH,
                demand: {
                    startX: demandRect.left + demandRect.width / 2 - stageRect.left,
                    startY: demandRect.top + demandRect.height / 2 - stageRect.top,
                    scaleX: demandScaleX,
                    scaleY: demandScaleY
                },
                supply: {
                    startX: supplyRect.left + supplyRect.width / 2 - stageRect.left,
                    startY: supplyRect.top + supplyRect.height / 2 - stageRect.top,
                    scaleX: supplyScaleX,
                    scaleY: supplyScaleY
                }
            });
        };

        updatePositions();
        if (document.fonts && document.fonts.ready) {
            document.fonts.ready.then(() => window.requestAnimationFrame(updatePositions));
        }

        const handleResize = () => window.requestAnimationFrame(updatePositions);
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    const isReady = Boolean(motion) && isTriggered;
    const sectionClassName = `blog-post-section equilibrium-block reveal${
        isTriggered ? ' is-visible' : ''
    }${isReady ? ' is-ready' : ''}`;

    return (
        <section className={sectionClassName} ref={sectionRef}>
            <span className="blog-block-eyebrow">Concepto 03</span>
            <h2>Equilibrio: donde oferta y demanda se encuentran</h2>
            <p>
                Cuando ambas curvas se intersectan, surge un precio de equilibrio. En ese punto, la cantidad
                ofrecida coincide con la cantidad demandada.
            </p>
            <div className="equilibrium-stage" ref={stageRef}>
                <div className="equilibrium-grid">
                    <div className="equilibrium-left">
                        <div className="equilibrium-card" style={{ '--curve-color': 'var(--accent)' }}>
                            <div className="equilibrium-card-title">Demanda</div>
                            <svg
                                className="equilibrium-chart"
                                viewBox={`0 0 ${demandLayout.width} ${demandLayout.height}`}
                                role="img"
                                aria-label="Curva de demanda"
                                ref={demandRef}
                            >
                                <line
                                    x1={demandLayout.padding}
                                    y1={demandLayout.height - demandLayout.padding}
                                    x2={demandLayout.width - demandLayout.padding}
                                    y2={demandLayout.height - demandLayout.padding}
                                    className="equilibrium-axis"
                                />
                                <line
                                    x1={demandLayout.padding}
                                    y1={demandLayout.padding}
                                    x2={demandLayout.padding}
                                    y2={demandLayout.height - demandLayout.padding}
                                    className="equilibrium-axis"
                                />
                                <path
                                    d={demandLayout.path}
                                    className="equilibrium-line equilibrium-line-demand"
                                />
                            </svg>
                        </div>
                        <div className="equilibrium-card" style={{ '--curve-color': 'var(--serie-2)' }}>
                            <div className="equilibrium-card-title">Oferta</div>
                            <svg
                                className="equilibrium-chart"
                                viewBox={`0 0 ${supplyLayout.width} ${supplyLayout.height}`}
                                role="img"
                                aria-label="Curva de oferta"
                                ref={supplyRef}
                            >
                                <line
                                    x1={supplyLayout.padding}
                                    y1={supplyLayout.height - supplyLayout.padding}
                                    x2={supplyLayout.width - supplyLayout.padding}
                                    y2={supplyLayout.height - supplyLayout.padding}
                                    className="equilibrium-axis"
                                />
                                <line
                                    x1={supplyLayout.padding}
                                    y1={supplyLayout.padding}
                                    x2={supplyLayout.padding}
                                    y2={supplyLayout.height - supplyLayout.padding}
                                    className="equilibrium-axis"
                                />
                                <path
                                    d={supplyLayout.path}
                                    className="equilibrium-line equilibrium-line-supply"
                                />
                            </svg>
                        </div>
                    </div>
                    <div className="equilibrium-right">
                        <div className="equilibrium-card-title">Equilibrio</div>
                        <svg
                            className="equilibrium-chart equilibrium-chart-large"
                            viewBox={`0 0 ${demandLayout.width} ${demandLayout.height}`}
                            role="img"
                            aria-label="Equilibrio entre oferta y demanda"
                            ref={combinedRef}
                        >
                            <line
                                x1={demandLayout.padding}
                                y1={demandLayout.height - demandLayout.padding}
                                x2={demandLayout.width - demandLayout.padding}
                                y2={demandLayout.height - demandLayout.padding}
                                className="equilibrium-axis"
                            />
                            <line
                                x1={demandLayout.padding}
                                y1={demandLayout.padding}
                                x2={demandLayout.padding}
                                y2={demandLayout.height - demandLayout.padding}
                                className="equilibrium-axis"
                            />
                            <path
                                d={demandLayout.path}
                                className="equilibrium-line equilibrium-line-demand"
                            />
                            <path
                                d={supplyLayout.path}
                                className="equilibrium-line equilibrium-line-supply"
                            />
                            {equilibriumPoint && equilibriumX !== null && equilibriumY !== null ? (
                                <>
                                    <line
                                        x1={demandLayout.padding}
                                        y1={equilibriumY}
                                        x2={demandLayout.width - demandLayout.padding}
                                        y2={equilibriumY}
                                        className="equilibrium-price-line"
                                    />
                                    <circle
                                        cx={equilibriumX}
                                        cy={equilibriumY}
                                        r="4"
                                        className="equilibrium-price-dot"
                                    />
                                    <text
                                        x={demandLayout.width - demandLayout.padding}
                                        y={equilibriumY - 8}
                                        textAnchor="end"
                                        className="equilibrium-price-label"
                                    >
                                        Precio de equilibrio
                                    </text>
                                </>
                            ) : null}
                            <text
                                x={demandLayout.width / 2}
                                y={demandLayout.height - 10}
                                textAnchor="middle"
                                className="equilibrium-axis-label"
                            >
                                Cantidad (Q)
                            </text>
                            <text
                                x="12"
                                y={demandLayout.height / 2}
                                textAnchor="middle"
                                className="equilibrium-axis-label"
                                transform={`rotate(-90 12 ${demandLayout.height / 2})`}
                            >
                                Precio (P)
                            </text>
                        </svg>
                        {equilibriumLabel ? (
                            <div className="equilibrium-result">
                                En el equilibrio, se comercian {equilibriumLabel.quantity} bienes a un precio de {equilibriumLabel.price}.
                            </div>
                        ) : null}
                    </div>
                </div>
                {motion ? (
                    <div className="equilibrium-move-layer" aria-hidden="true">
                        <div
                            className="equilibrium-move equilibrium-move-demand"
                            style={{
                                '--start-x': `${motion.demand.startX}px`,
                                '--start-y': `${motion.demand.startY}px`,
                                '--end-x': `${motion.endX}px`,
                                '--end-y': `${motion.endY}px`,
                                '--start-scale-x': `${motion.demand.scaleX}`,
                                '--start-scale-y': `${motion.demand.scaleY}`,
                                '--end-w': `${motion.endW}px`,
                                '--end-h': `${motion.endH}px`
                            }}
                        >
                            <svg
                                viewBox={`0 0 ${demandLayout.width} ${demandLayout.height}`}
                                className="equilibrium-move-svg"
                            >
                                <path d={demandLayout.path} className="equilibrium-move-path" />
                            </svg>
                        </div>
                        <div
                            className="equilibrium-move equilibrium-move-supply"
                            style={{
                                '--start-x': `${motion.supply.startX}px`,
                                '--start-y': `${motion.supply.startY}px`,
                                '--end-x': `${motion.endX}px`,
                                '--end-y': `${motion.endY}px`,
                                '--start-scale-x': `${motion.supply.scaleX}`,
                                '--start-scale-y': `${motion.supply.scaleY}`,
                                '--end-w': `${motion.endW}px`,
                                '--end-h': `${motion.endH}px`
                            }}
                        >
                            <svg
                                viewBox={`0 0 ${supplyLayout.width} ${supplyLayout.height}`}
                                className="equilibrium-move-svg"
                            >
                                <path d={supplyLayout.path} className="equilibrium-move-path" />
                            </svg>
                        </div>
                    </div>
                ) : null}
            </div>
        </section>
    );
};

export default EquilibriumBlock;
