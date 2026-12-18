import { describe, expect, it } from 'vitest';
import { colorDeTexto } from './chartColors';

describe('colorDeTexto', () => {
    it('cambia el acento de las líneas por el color de texto con contraste suficiente', () => {
        expect(colorDeTexto('var(--chart-neon)')).toBe('var(--accent-text)');
        expect(colorDeTexto('var(--accent)')).toBe('var(--accent-text)');
    });

    it('deja los demás colores como vienen', () => {
        expect(colorDeTexto('#facc15')).toBe('#facc15');
        expect(colorDeTexto('var(--text-secondary)')).toBe('var(--text-secondary)');
        expect(colorDeTexto(undefined)).toBeUndefined();
    });
});
