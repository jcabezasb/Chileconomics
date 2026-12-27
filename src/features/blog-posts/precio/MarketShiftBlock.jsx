import { useMemo } from 'react';
import { useSvgId, useScrollTrigger } from './hooks';
import { findEquilibrium, buildCurveLayout, ROUNDING, buildEquilibriumLabel } from './mercado';

const ShiftPanel = ({ title, moving, demand, supply, shift }) => {
    const movingSupply = moving === 'supply';
    const baseRows = movingSupply ? supply : demand;
    const clipId = useSvgId('shift-clip');
    const shiftRows = (rows, delta) => rows.map((row) => ({
        ...row,
        quantity: Math.max(0, row.quantity + delta)
    }));
    const shiftedPlus = useMemo(() => shiftRows(baseRows, shift), [baseRows, shift]);
    const shiftedMinus = useMemo(() => shiftRows(baseRows, -shift), [baseRows, shift]);

    const bounds = useMemo(() => {
        const quantities = [...demand, ...supply, ...shiftedPlus, ...shiftedMinus]
            .map((row) => row.quantity);
        const prices = [...demand, ...supply, ...shiftedPlus, ...shiftedMinus]
            .map((row) => row.price);
        return {
            minQ: Math.min(...quantities),
            maxQ: Math.max(...quantities),
            minP: Math.min(...prices),
            maxP: Math.max(...prices)
        };
    }, [demand, supply, shiftedPlus, shiftedMinus]);

    const demandLayout = useMemo(() => buildCurveLayout(demand, bounds), [demand, bounds]);
    const supplyLayout = useMemo(() => buildCurveLayout(supply, bounds), [supply, bounds]);

    const shiftX = useMemo(() => {
        const baseValue = baseRows[0]?.quantity ?? 0;
        const base = movingSupply
            ? supplyLayout.scaleX(baseValue)
            : demandLayout.scaleX(baseValue);
        const shifted = movingSupply
            ? supplyLayout.scaleX(baseValue + shift)
            : demandLayout.scaleX(baseValue + shift);
        return shifted - base;
    }, [movingSupply, supplyLayout, demandLayout, baseRows, shift]);

    const eqIncrease = useMemo(
        () => (movingSupply ? findEquilibrium(demand, shiftedPlus) : findEquilibrium(shiftedPlus, supply)),
        [movingSupply, demand, supply, shiftedPlus]
    );
    const eqDecrease = useMemo(
        () => (movingSupply ? findEquilibrium(demand, shiftedMinus) : findEquilibrium(shiftedMinus, supply)),
        [movingSupply, demand, supply, shiftedMinus]
    );

    const roundingIncrease = movingSupply ? ROUNDING.supplyIncrease : ROUNDING.demandIncrease;
    const roundingDecrease = movingSupply ? ROUNDING.supplyDecrease : ROUNDING.demandDecrease;

    const incLabel = useMemo(
        () => buildEquilibriumLabel(eqIncrease, roundingIncrease, demandLayout),
        [eqIncrease, demandLayout, roundingIncrease]
    );
    const decLabel = useMemo(
        () => buildEquilibriumLabel(eqDecrease, roundingDecrease, demandLayout),
        [eqDecrease, demandLayout, roundingDecrease]
    );

    const panelStyle = {
        '--shift-x': `${shiftX}px`,
        '--move-color': movingSupply ? 'var(--serie-2)' : 'var(--accent)'
    };

    return (
        <div className={`shift-panel ${moving}`} style={panelStyle}>
            <div className="shift-panel-title">{title}</div>
            <svg
                className="shift-panel-chart"
                viewBox={`0 0 ${demandLayout.width} ${demandLayout.height}`}
                role="img"
                aria-label={`Desplazamiento de ${title.toLowerCase()}`}
            >
                <defs>
                    <clipPath id={clipId} clipPathUnits="userSpaceOnUse">
                        <rect
                            x={demandLayout.padding}
                            y={demandLayout.padding}
                            width={demandLayout.width - demandLayout.padding * 2}
                            height={demandLayout.height - demandLayout.padding * 2}
                        />
                    </clipPath>
                </defs>
                <line
                    x1={demandLayout.padding}
                    y1={demandLayout.height - demandLayout.padding}
                    x2={demandLayout.width - demandLayout.padding}
                    y2={demandLayout.height - demandLayout.padding}
                    className="shift-axis"
                />
                <line
                    x1={demandLayout.padding}
                    y1={demandLayout.padding}
                    x2={demandLayout.padding}
                    y2={demandLayout.height - demandLayout.padding}
                    className="shift-axis"
                />
                <g clipPath={`url(#${clipId})`}>
                    <path
                        d={demandLayout.path}
                        className="shift-demand-line"
                    />
                    <path
                        d={supplyLayout.path}
                        className="shift-supply-line"
                    />
                    <g className="shift-moving">
                        <path
                            d={movingSupply ? supplyLayout.path : demandLayout.path}
                            className="shift-moving-line"
                        />
                    </g>
                    {incLabel ? (
                        <g className="shift-eq shift-eq-inc">
                            <line
                                x1={demandLayout.padding}
                                y1={incLabel.y}
                                x2={demandLayout.width - demandLayout.padding}
                                y2={incLabel.y}
                                className="shift-eq-line"
                            />
                            <circle
                                cx={incLabel.x}
                                cy={incLabel.y}
                                r="4"
                                className="shift-eq-dot"
                            />
                        </g>
                    ) : null}
                    {decLabel ? (
                        <g className="shift-eq shift-eq-dec">
                            <line
                                x1={demandLayout.padding}
                                y1={decLabel.y}
                                x2={demandLayout.width - demandLayout.padding}
                                y2={decLabel.y}
                                className="shift-eq-line"
                            />
                            <circle
                                cx={decLabel.x}
                                cy={decLabel.y}
                                r="4"
                                className="shift-eq-dot"
                            />
                        </g>
                    ) : null}
                </g>
                {incLabel ? (
                    <text
                        x={demandLayout.width - demandLayout.padding}
                        y={incLabel.y - 8}
                        textAnchor="end"
                        className="shift-eq-label shift-eq-inc"
                    >
                        P={incLabel.price} / Q={incLabel.quantity}
                    </text>
                ) : null}
                {decLabel ? (
                    <text
                        x={demandLayout.width - demandLayout.padding}
                        y={decLabel.y - 8}
                        textAnchor="end"
                        className="shift-eq-label shift-eq-dec"
                    >
                        P={decLabel.price} / Q={decLabel.quantity}
                    </text>
                ) : null}
                <text
                    x={demandLayout.width / 2}
                    y={demandLayout.height - 10}
                    textAnchor="middle"
                    className="shift-axis-label"
                >
                    Cantidad (Q)
                </text>
                <text
                    x="12"
                    y={demandLayout.height / 2}
                    textAnchor="middle"
                    className="shift-axis-label"
                    transform={`rotate(-90 12 ${demandLayout.height / 2})`}
                >
                    Precio (P)
                </text>
            </svg>
            <div className="shift-subtitle">
                {incLabel ? (
                    <div className="shift-subtitle-inc">
                        Aumento: P={incLabel.price}, Q={incLabel.quantity}
                    </div>
                ) : null}
                {decLabel ? (
                    <div className="shift-subtitle-dec">
                        Reduccion: P={decLabel.price}, Q={decLabel.quantity}
                    </div>
                ) : null}
            </div>
        </div>
    );
};

const MarketShiftBlock = ({ demand, supply, shift = 3 }) => {
    const [sectionRef, isTriggered] = useScrollTrigger(0.3);
    const sectionClassName = `blog-post-section shift-block reveal${
        isTriggered ? ' is-visible is-ready' : ''
    }`;

    return (
        <section className={sectionClassName} ref={sectionRef}>
            <span className="blog-block-eyebrow">Concepto 04</span>
            <h2>Desplazamientos de oferta y demanda</h2>
            <p>
                Cuando una curva se desplaza, cambia el precio y la cantidad de equilibrio. Observa cómo un
                aumento o una reducción mueven el punto de equilibrio.
            </p>
            <div className="shift-grid">
                <ShiftPanel
                    title="Oferta"
                    moving="supply"
                    demand={demand}
                    supply={supply}
                    shift={shift}
                />
                <ShiftPanel
                    title="Demanda"
                    moving="demand"
                    demand={demand}
                    supply={supply}
                    shift={shift}
                />
            </div>
        </section>
    );
};

export default MarketShiftBlock;
