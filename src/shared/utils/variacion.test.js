import { describe, expect, it } from 'vitest';
import { variacionPorcentual } from './variacion';

describe('variacionPorcentual', () => {
    it('es cero si no hay cambio', () => {
        expect(variacionPorcentual(100, 100)).toBe(0);
    });

    it('se mide respecto al valor inicial', () => {
        expect(variacionPorcentual(100, 110)).toBeCloseTo(10);
        expect(variacionPorcentual(200, 150)).toBeCloseTo(-25);
    });

    it('devuelve null si falta un dato o la base es cero', () => {
        expect(variacionPorcentual(null, 100)).toBeNull();
        expect(variacionPorcentual(100, undefined)).toBeNull();
        expect(variacionPorcentual(0, 100)).toBeNull();
    });
});
