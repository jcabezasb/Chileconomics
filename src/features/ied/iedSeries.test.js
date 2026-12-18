import { describe, expect, it } from 'vitest';
import { iedLineStyle, iedSwatchBackground } from './iedSeries';

describe('iedLineStyle', () => {
    it('usa el acento, el neutro fuerte y el gris medio en trazo lleno para las tres primeras', () => {
        expect([0, 1, 2].map(iedLineStyle)).toEqual([
            { color: 'var(--ied-series-1)', dash: undefined },
            { color: 'var(--ied-series-2)', dash: undefined },
            { color: 'var(--ied-series-3)', dash: undefined }
        ]);
    });

    it('repite los tres tonos en trazo discontinuo para las líneas cuatro a seis', () => {
        expect([3, 4, 5].map(iedLineStyle)).toEqual([
            { color: 'var(--ied-series-1)', dash: '6 4' },
            { color: 'var(--ied-series-2)', dash: '6 4' },
            { color: 'var(--ied-series-3)', dash: '6 4' }
        ]);
    });
});

describe('iedSwatchBackground', () => {
    it('pinta la muestra llena o cortada según la línea', () => {
        expect(iedSwatchBackground(iedLineStyle(0))).toBe('var(--ied-series-1)');
        expect(iedSwatchBackground(iedLineStyle(3))).toContain('repeating-linear-gradient');
    });
});
