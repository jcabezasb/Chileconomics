import { describe, expect, it } from 'vitest';
import { buildPeriods, normalizeSeries } from './series';

const quarterly = [
    { date: '2024-01-01', value: 100 },
    { date: '2024-04-01', value: 102 },
    { date: '2024-07-01', value: 101 },
    { date: '2024-10-01', value: 105 },
    { date: '2025-01-01', value: 110 }
];

describe('normalizeSeries', () => {
    it('descarta nulos y convierte a número', () => {
        expect(normalizeSeries([{ date: 'a', value: '3' }, { date: 'b', value: null }, { date: 'c', value: 'x' }]))
            .toEqual([{ date: 'a', value: 3 }]);
    });
});

describe('buildPeriods', () => {
    it('asigna año y trimestre', () => {
        expect(buildPeriods(quarterly.slice(0, 2))).toEqual([
            { date: '2024-01-01', year: '2024', quarter: 'Q1' },
            { date: '2024-04-01', year: '2024', quarter: 'Q2' }
        ]);
    });
});
