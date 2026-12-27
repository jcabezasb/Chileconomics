import { useState } from 'react';
import { useScrollTrigger } from './hooks';

const quizItems = [
    {
        id: 'quiz-demand-up',
        question: 'Si aumenta la demanda y la oferta se mantiene, ¿qué pasa con el equilibrio?',
        options: [
            'Sube el precio y sube la cantidad',
            'Baja el precio y sube la cantidad',
            'Sube el precio y baja la cantidad'
        ],
        correctIndex: 0,
        explanation: 'La demanda se desplaza a la derecha. El equilibrio se mueve hacia arriba y a la derecha.',
        chart: 'demand-up'
    },
    {
        id: 'quiz-supply-up',
        question: 'Si aumenta la oferta y la demanda se mantiene, ¿qué pasa con el equilibrio?',
        options: [
            'Baja el precio y sube la cantidad',
            'Sube el precio y baja la cantidad',
            'No cambia'
        ],
        correctIndex: 0,
        explanation: 'Con más oferta, el precio baja y la cantidad aumenta.',
        chart: 'supply-up'
    },
    {
        id: 'quiz-surplus',
        question: 'Si el precio está por encima del equilibrio, ¿qué ocurre?',
        options: [
            'Exceso de oferta',
            'Escasez',
            'Nada cambia'
        ],
        correctIndex: 0,
        explanation: 'Con un precio alto, la oferta supera la demanda y hay exceso de oferta.',
        chart: 'surplus'
    }
];

const QuizChart = ({ type }) => {
    const width = 240;
    const height = 160;
    const pad = 24;
    const left = pad;
    const right = width - pad;
    const top = pad;
    const bottom = height - pad;
    const shift = 10;

    const supplyStartX = left + 14;
    const supplyStartY = bottom - 14;
    const supplyEndX = right - 18;
    const supplyEndY = top + 18;
    const demandStartX = left + 14;
    const demandStartY = top + 18;
    const demandEndX = right - 18;
    const demandEndY = bottom - 14;

    const supplyStart = { x: supplyStartX, y: supplyStartY };
    const supplyEnd = { x: supplyEndX, y: supplyEndY };
    const demandStart = { x: demandStartX, y: demandStartY };
    const demandEnd = { x: demandEndX, y: demandEndY };

    const supplyLine = `M ${supplyStartX} ${supplyStartY} L ${supplyEndX} ${supplyEndY}`;
    const demandLine = `M ${demandStartX} ${demandStartY} L ${demandEndX} ${demandEndY}`;
    const demandShift = `M ${demandStartX + shift} ${demandStartY} L ${demandEndX + shift} ${demandEndY}`;
    const supplyShift = `M ${supplyStartX + shift} ${supplyStartY} L ${supplyEndX + shift} ${supplyEndY}`;

    const lineIntersection = (a, b, c, d) => {
        const a1 = b.y - a.y;
        const b1 = a.x - b.x;
        const c1 = a1 * a.x + b1 * a.y;
        const a2 = d.y - c.y;
        const b2 = c.x - d.x;
        const c2 = a2 * c.x + b2 * c.y;
        const det = a1 * b2 - a2 * b1;
        if (det === 0) return null;
        return {
            x: (b2 * c1 - b1 * c2) / det,
            y: (a1 * c2 - a2 * c1) / det
        };
    };

    const eqBase = lineIntersection(supplyStart, supplyEnd, demandStart, demandEnd);

    const xAtY = (p1, p2, y) => {
        if (p2.y === p1.y) return null;
        const t = (y - p1.y) / (p2.y - p1.y);
        return p1.x + t * (p2.x - p1.x);
    };

    const minY = Math.min(supplyStartY, supplyEndY);
    const maxY = Math.max(supplyStartY, supplyEndY);
    const priceY = eqBase ? Math.min(maxY, Math.max(minY, eqBase.y - 18)) : minY + 12;
    const demandAtPriceX = xAtY(demandStart, demandEnd, priceY);
    const supplyAtPriceX = xAtY(supplyStart, supplyEnd, priceY);
    const gapLeft = demandAtPriceX !== null && supplyAtPriceX !== null
        ? Math.min(demandAtPriceX, supplyAtPriceX)
        : null;
    const gapRight = demandAtPriceX !== null && supplyAtPriceX !== null
        ? Math.max(demandAtPriceX, supplyAtPriceX)
        : null;

    if (type === 'supply-up') {
        return (
            <svg className="quiz-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Oferta aumenta">
                <line x1={left} y1={bottom} x2={right} y2={bottom} className="quiz-axis" />
                <line x1={left} y1={top} x2={left} y2={bottom} className="quiz-axis" />
                <path d={demandLine} className="quiz-demand" />
                <path d={supplyLine} className="quiz-supply" />
                <path d={supplyShift} className="quiz-supply quiz-shift" />
            </svg>
        );
    }

    if (type === 'surplus') {
        return (
            <svg className="quiz-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Precio alto">
                <line x1={left} y1={bottom} x2={right} y2={bottom} className="quiz-axis" />
                <line x1={left} y1={top} x2={left} y2={bottom} className="quiz-axis" />
                <path d={demandLine} className="quiz-demand" />
                <path d={supplyLine} className="quiz-supply" />
                {gapLeft !== null && gapRight !== null ? (
                    <>
                        <line x1={left} y1={priceY} x2={right} y2={priceY} className="quiz-price" />
                        <line x1={gapLeft} y1={priceY} x2={gapRight} y2={priceY} className="quiz-gap" />
                    </>
                ) : null}
            </svg>
        );
    }

    return (
        <svg className="quiz-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Demanda aumenta">
            <line x1={left} y1={bottom} x2={right} y2={bottom} className="quiz-axis" />
            <line x1={left} y1={top} x2={left} y2={bottom} className="quiz-axis" />
            <path d={supplyLine} className="quiz-supply" />
            <path d={demandLine} className="quiz-demand" />
            <path d={demandShift} className="quiz-demand quiz-shift" />
        </svg>
    );
};

const QuizBlock = () => {
    const [sectionRef, isTriggered] = useScrollTrigger(0.3);
    const [answers, setAnswers] = useState(() => quizItems.map(() => null));

    const handleSelect = (questionIndex, optionIndex) => {
        setAnswers((prev) => {
            const next = [...prev];
            if (next[questionIndex] !== null) return next;
            next[questionIndex] = optionIndex;
            return next;
        });
    };

    return (
        <section
            className={`blog-post-section quiz-section reveal${isTriggered ? ' is-visible' : ''}`}
            ref={sectionRef}
        >
            <span className="blog-block-eyebrow">Concepto 06</span>
            <h2>Mini quiz</h2>
            <p>Responde para ver la explicación y el gráfico.</p>
            <div className="quiz-stack">
                {quizItems.map((item, index) => {
                    const unlocked = index === 0 || answers[index - 1] !== null;
                    if (!unlocked) return null;
                    const selected = answers[index];
                    return (
                        <div key={item.id} className="quiz-card">
                            <div className="quiz-question">{item.question}</div>
                            <div className="quiz-options">
                                {item.options.map((option, optionIndex) => {
                                    const isSelected = selected === optionIndex;
                                    const showState = selected !== null;
                                    const isCorrect = optionIndex === item.correctIndex;
                                    return (
                                        <button
                                            key={option}
                                            type="button"
                                            className={`quiz-option${
                                                isSelected ? ' is-selected' : ''
                                            }${showState && isCorrect ? ' is-correct' : ''}${
                                                showState && isSelected && !isCorrect ? ' is-wrong' : ''
                                            }`}
                                            onClick={() => handleSelect(index, optionIndex)}
                                            disabled={selected !== null}
                                        >
                                            {option}
                                        </button>
                                    );
                                })}
                            </div>
                            {selected !== null ? (
                                <div className="quiz-answer">
                                    <div className="quiz-explanation">{item.explanation}</div>
                                    <QuizChart type={item.chart} />
                                </div>
                            ) : null}
                        </div>
                    );
                })}
            </div>
        </section>
    );
};

export default QuizBlock;
