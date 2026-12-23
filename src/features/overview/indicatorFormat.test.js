import { describe, expect, it } from 'vitest';
import { cardEdgeDates } from './indicatorFormat';

describe('cardEdgeDates', () => {
    it('series mensuales: mes y año en los dos extremos', () => {
        const data = [{ date: '2025-10-01' }, { date: '2026-09-01' }, { date: '2026-10-01' }];
        expect(cardEdgeDates(data)).toEqual({ start: 'oct 2025', end: 'oct 2026' });
    });

    it('series diarias: día, mes y año en los dos extremos', () => {
        const data = [{ date: '2025-12-22' }, { date: '2026-12-18' }, { date: '2026-12-21' }];
        expect(cardEdgeDates(data)).toEqual({ start: '22 dic 2025', end: '21 dic 2026' });
    });

    it('sin datos no muestra fechas', () => {
        expect(cardEdgeDates([])).toBeNull();
        expect(cardEdgeDates(undefined)).toBeNull();
    });
});
