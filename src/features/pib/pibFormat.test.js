import { describe, expect, it } from 'vitest';
import { formatPibAxis, pibAxisWidth } from './pibFormat';

describe('formatPibAxis', () => {
    it('usa el formato chileno y conserva el signo menos', () => {
        expect(formatPibAxis(120000)).toBe('120.000');
        expect(formatPibAxis(-40000)).toBe('-40.000');
        expect(formatPibAxis(0)).toBe('0');
    });
});

describe('pibAxisWidth', () => {
    it('da espacio a la etiqueta más larga', () => {
        // "-40.000" y "120.000" tienen 7 caracteres: 7 * 7 + 16 = 65
        expect(pibAxisWidth([-40000, 0, 120000])).toBe(65);
    });

    it('no baja de 40 px, tampoco sin datos', () => {
        expect(pibAxisWidth([])).toBe(40);
        expect(pibAxisWidth([0, 5])).toBe(40);
    });
});
