import { describe, expect, it } from 'vitest';
import { cardEdgeDates, formatIndicatorValue } from './indicatorFormat';
import { buildCards } from './indicators';
import { SERIES } from '../../data/seriesKeys';

describe('decimales', () => {
    it('el cobre va con dos, en la tarjeta y en el detalle, como en la portada', () => {
        const cobre = buildCards({ [SERIES.cobre]: [{ date: '2026-12-29', value: 5.3735 }, { date: '2026-12-30', value: 5.4511 }] })
            .find(({ id }) => id === 'cobre');
        expect(cobre.value).toBe('$5,45');
        expect(formatIndicatorValue('cobre', 5.4511)).toBe('$5,45');
        expect(formatIndicatorValue('cobre', 12.34, true)).toBe('12,3%');
        expect(formatIndicatorValue('dolar', 984.83)).toBe('$984,8');
    });
});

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
