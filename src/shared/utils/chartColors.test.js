import { describe, expect, it } from 'vitest';
import { colorDeTexto } from './chartColors';

describe('colorDeTexto', () => {
    it('cambia el acento de las líneas por el color de texto con contraste suficiente', () => {
        expect(colorDeTexto('var(--chart-neon)')).toBe('var(--accent-text)');
        expect(colorDeTexto('var(--accent)')).toBe('var(--accent-text)');
        expect(colorDeTexto('var(--serie-1)')).toBe('var(--accent-text)');
    });

    it('escribe los grises claros de la paleta con el color de texto secundario', () => {
        expect(colorDeTexto('var(--serie-3)')).toBe('var(--text-secondary)');
        expect(colorDeTexto('var(--serie-4)')).toBe('var(--text-secondary)');
        expect(colorDeTexto('var(--serie-5)')).toBe('var(--text-secondary)');
    });

    it('deja los demás colores como vienen', () => {
        expect(colorDeTexto('var(--serie-2)')).toBe('var(--serie-2)');
        expect(colorDeTexto('var(--text-secondary)')).toBe('var(--text-secondary)');
        expect(colorDeTexto(undefined)).toBeUndefined();
    });
});
