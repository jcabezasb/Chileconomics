import { describe, expect, it } from 'vitest';
import { expandir } from './compacto';

describe('expandir', () => {
    it('meses: cruza el año y salta los vacíos', () => {
        expect(expandir({ desde: '2025-11-01', paso: '1m', valores: [1, null, 3.5] }))
            .toEqual([{ date: '2025-11-01', value: 1 }, { date: '2026-01-01', value: 3.5 }]);
        expect(expandir({ desde: '2025-10-01', paso: '3m', valores: [1, 2] })[1].date).toBe('2026-01-01');
        expect(expandir({ desde: '2024-01-01', paso: '12m', valores: [1, 0] })[1]).toEqual({ date: '2025-01-01', value: 0 });
    });

    it('días: pasa por el 29 de febrero', () => {
        expect(expandir({ desde: '2024-02-28', paso: '1d', valores: [1, 2, 3] }).map((p) => p.date))
            .toEqual(['2024-02-28', '2024-02-29', '2024-03-01']);
    });
});
