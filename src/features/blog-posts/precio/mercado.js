// Oferta y demanda del ejemplo, y el cálculo del equilibrio y de las curvas.
import { formatNumber } from '../../../shared/utils/format';

export const demandRows = [
    { price: 1, quantity: 9 },
    { price: 2, quantity: 7 },
    { price: 3, quantity: 5 },
    { price: 4, quantity: 3 },
    { price: 5, quantity: 1 }
];

export const supplyRows = [
    { price: 1, quantity: 1 },
    { price: 2, quantity: 3 },
    { price: 3, quantity: 5 },
    { price: 4, quantity: 7 },
    { price: 5, quantity: 9 }
];

export const buildQuantityAt = (rows, price) => {
    if (!rows.length) return null;
    const sorted = [...rows].sort((a, b) => a.price - b.price);
    if (price <= sorted[0].price) return sorted[0].quantity;
    for (let i = 0; i < sorted.length - 1; i += 1) {
        const current = sorted[i];
        const next = sorted[i + 1];
        if (price >= current.price && price <= next.price) {
            const t = (price - current.price) / (next.price - current.price);
            return current.quantity + t * (next.quantity - current.quantity);
        }
    }
    return sorted[sorted.length - 1].quantity;
};

export const findEquilibrium = (demand, supply) => {
    if (!demand.length || !supply.length) return null;
    const prices = [...demand].sort((a, b) => a.price - b.price).map((row) => row.price);
    for (let i = 0; i < prices.length - 1; i += 1) {
        const p0 = prices[i];
        const p1 = prices[i + 1];
        const diff0 = buildQuantityAt(demand, p0) - buildQuantityAt(supply, p0);
        const diff1 = buildQuantityAt(demand, p1) - buildQuantityAt(supply, p1);
        if (diff0 === 0) {
            return { price: p0, quantity: buildQuantityAt(demand, p0) };
        }
        if (diff0 * diff1 <= 0) {
            const t = diff0 / (diff0 - diff1);
            const price = p0 + t * (p1 - p0);
            const quantity = buildQuantityAt(demand, price);
            return { price, quantity };
        }
    }
    return null;
};

// Curva en coordenadas SVG (360x230) dentro de los límites comunes de precio y cantidad.
export const buildCurveLayout = (rows, bounds) => {
    const width = 360;
    const height = 230;
    const padding = 36;
    const sorted = [...rows].sort((a, b) => a.quantity - b.quantity);
    const scaleX = (value) => {
        if (bounds.maxQ === bounds.minQ) return padding;
        const ratio = (value - bounds.minQ) / (bounds.maxQ - bounds.minQ);
        return padding + ratio * (width - padding * 2);
    };
    const scaleY = (value) => {
        if (bounds.maxP === bounds.minP) return height - padding;
        const ratio = (value - bounds.minP) / (bounds.maxP - bounds.minP);
        return height - padding - ratio * (height - padding * 2);
    };
    const points = sorted.map((point) => ({
        ...point,
        x: scaleX(point.quantity),
        y: scaleY(point.price)
    }));
    const path = points
        .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`)
        .join(' ');
    return { width, height, padding, points, path, scaleX, scaleY };
};

// Redondeo de las etiquetas del nuevo equilibrio según hacia dónde se mueve cada variable.
export const ROUNDING = {
    supplyIncrease: { price: 'down', quantity: 'up' },
    demandIncrease: { price: 'up', quantity: 'up' },
    supplyDecrease: { price: 'up', quantity: 'down' },
    demandDecrease: { price: 'down', quantity: 'down' }
};

export const roundValue = (value, mode) => {
    if (mode === 'up') return Math.ceil(value);
    if (mode === 'down') return Math.floor(value);
    return Math.round(value);
};

export const buildEquilibriumLabel = (point, rounding, layout) => (point
    ? {
        price: formatNumber(roundValue(point.price, rounding.price), 0),
        quantity: formatNumber(roundValue(point.quantity, rounding.quantity), 0),
        x: layout.scaleX(point.quantity),
        y: layout.scaleY(point.price)
    }
    : null);
