import { describe, expect, it } from 'vitest';
import { fitTicks, nearestTarget, niceTicks, periodTicks, textWidth, tickDecimals } from './scales';

describe('niceTicks', () => {
    it('incluye el cero salvo que se pida lo contrario', () => {
        expect(niceTicks([31.7, -7.7, 20])).toEqual([-10, 0, 10, 20, 30, 40]);
        expect(niceTicks([2.1, 3.4])).toEqual([0, 1, 2, 3, 4]);
        expect(niceTicks([912, 987], { count: 4, zero: false })).toEqual([900, 920, 940, 960, 980, 1000]);
    });

    it('cubre siempre todos los valores y tiene al menos dos marcas', () => {
        [[0.3], [5, 5], [-3, -1], [0], [0.1, 0.7], [1e6, 3.2e6]].forEach((values) => {
            [true, false].forEach((zero) => {
                const ticks = niceTicks(values, { zero });
                expect(ticks.length).toBeGreaterThan(1);
                expect(ticks[0]).toBeLessThanOrEqual(Math.min(...values));
                expect(ticks.at(-1)).toBeGreaterThanOrEqual(Math.max(...values));
            });
        });
        expect(niceTicks([null])).toBeUndefined();
    });

    it('decimales del eje según el paso', () => {
        expect([[0, 5], [0, 0.5], [0, 0.05]].map(tickDecimals)).toEqual([0, 1, 2]);
    });
});

describe('ejes y cursor', () => {
    // El eje se hace del ancho de su texto más largo: con un ancho fijo se cortaba el signo menos (issue #83).
    it('textWidth crece con el signo y los separadores', () => {
        expect(textWidth('-40.000')).toBeGreaterThan(textWidth('40.000'));
    });

    it('fitTicks salta las marcas que se tocan y conserva la última', () => {
        const years = Array.from({ length: 10 }, (_, at) => ({ at, label: String(2017 + at) }));
        const visible = fitTicks(years, (at) => at * 20).map((tick) => tick.label);
        expect(visible).toEqual(['2018', '2020', '2022', '2024', '2026']);
        expect(fitTicks(years, (at) => at * 100)).toHaveLength(10);
    });

    it('nearestTarget busca por la horizontal o, si hay y, en el plano', () => {
        const area = { x: (value) => value * 10, y: (value) => value };
        expect(nearestTarget([{ x: 0 }, { x: 1 }, { x: 2 }], area, { x: 12, y: 500 })).toBe(1);
        expect(nearestTarget([{ x: 1, y: 0 }, { x: 1, y: 40 }], area, { x: 10, y: 35 })).toBe(1);
    });

    it('periodTicks marca el comienzo de cada período', () => {
        const rows = ['2024-11-04', '2024-12-30', '2025-01-06', '2026-01-05'].map((date) => ({ date }));
        expect(periodTicks(rows, (date) => date.slice(0, 4), (date) => date.slice(0, 4)))
            .toEqual([{ at: 2, label: '2025' }, { at: 3, label: '2026' }]);
    });
});
