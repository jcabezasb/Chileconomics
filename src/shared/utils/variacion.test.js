import { describe, expect, it } from 'vitest';
import { variacionPorcentual } from './variacion';

describe('variacionPorcentual', () => {
    it('es cero si no hay cambio', () => {
        expect(variacionPorcentual(100, 100)).toBe(0);
    });
});
