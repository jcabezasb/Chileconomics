import { describe, expect, it } from 'vitest';
import { addChanges, detectFrequency, formatChange, formatPeriod, groupRows, periodKey } from './tableData';

describe('detectFrequency', () => {
    it('reconoce diaria, mensual, trimestral y anual', () => {
        expect(detectFrequency([{ date: '2026-10-08' }, { date: '2026-10-09' }])).toBe('day');
        expect(detectFrequency([{ date: '2026-01-01' }, { date: '2026-02-01' }])).toBe('month');
        expect(detectFrequency([{ date: '2026-01-01' }, { date: '2026-04-01' }])).toBe('quarter');
        expect(detectFrequency([{ date: '2025-01-01' }, { date: '2026-01-01' }])).toBe('year');
    });
});

describe('períodos', () => {
    it('arma claves y etiquetas', () => {
        expect(periodKey('2026-10-09', 'quarter')).toBe('2026-T4');
        expect(formatPeriod('2026-T4', 'quarter')).toBe('4T 2026');
        expect(formatPeriod('2026-10', 'month')).toBe('oct 2026');
        expect(formatPeriod('2026-10-09', 'day')).toBe('9 oct 2026');
    });
});

describe('groupRows', () => {
    const rows = [
        { date: '2026-01-05', v: 10 },
        { date: '2026-01-20', v: 20 },
        { date: '2026-02-03', v: 30 }
    ];

    it('promedia, suma o toma el último valor de cada período', () => {
        expect(groupRows(rows, ['v'], 'month').map((r) => [r.key, r.v])).toEqual([['2026-01', 15], ['2026-02', 30]]);
        expect(groupRows(rows, ['v'], 'month', 'sum')[0].v).toBe(30);
        expect(groupRows(rows, ['v'], 'month', 'last')[0].v).toBe(20);
    });
});

describe('períodos incompletos', () => {
    const serie = (desde, hasta, paso = 1) => {
        const filas = [];
        for (let mes = desde; mes <= hasta; mes += paso) {
            filas.push({ date: `${2023 + Math.floor(mes / 12)}-${String((mes % 12) + 1).padStart(2, '0')}-01`, v: 10 });
        }
        return filas;
    };
    const porAnio = (filas, aggregate = 'sum') => addChanges(groupRows(filas, ['v'], 'year', aggregate), 'v', 'year', false);

    it('el año en curso dice qué meses suma y no se compara con el año completo', () => {
        const [, anterior, actual] = porAnio(serie(0, 32));
        expect(anterior).toMatchObject({ key: '2024', partial: '', v: 120, change: 0 });
        expect(actual).toMatchObject({ key: '2025', partial: 'ene–sep', v: 90, change: null });
    });

    it('tampoco se compara contra un primer año que parte a la mitad', () => {
        expect(porAnio(serie(6, 35)).map((r) => [r.partial, r.change])).toEqual([['jul–dic', null], ['', null], ['', 0]]);
    });

    it('en series trimestrales cuenta trimestres', () => {
        expect(porAnio(serie(0, 18, 3)).at(-1)).toMatchObject({ partial: '1T–3T', v: 30, change: null });
        expect(porAnio(serie(0, 12, 3)).at(-1).partial).toBe('1T');
    });

    it('un hueco se cuenta, y los datos vacíos no cubren nada', () => {
        const filas = serie(0, 11).map((fila) => (fila.date === '2023-04-01' ? { ...fila, v: null } : fila));
        expect(porAnio(filas)[0].partial).toBe('11 de 12 meses');
    });

    it('vale también para promedios y para el trimestre en curso', () => {
        expect(porAnio(serie(0, 32), 'mean').at(-1)).toMatchObject({ partial: 'ene–sep', v: 10, change: null });
        const trimestres = addChanges(groupRows(serie(0, 12), ['v'], 'quarter', 'sum'), 'v', 'quarter', false);
        expect(trimestres.at(-1)).toMatchObject({ key: '2024-T1', partial: 'ene', change: null, yoy: null });
        expect(trimestres.at(-2)).toMatchObject({ key: '2023-T4', partial: '', change: 0 });
    });

    it('una serie diaria que llega a diciembre tiene el año completo', () => {
        const diaria = Array.from({ length: 12 }, (_, i) => ({ date: `2026-${String(i + 1).padStart(2, '0')}-15`, v: 1 }));
        expect(groupRows(diaria, ['v'], 'year')[0].partial).toBe('');
        expect(groupRows(diaria.slice(0, 3), ['v'], 'year')[0].partial).toBe('ene–mar');
        expect(groupRows(diaria, ['v'], 'month')[0].partial).toBe('');
    });
});

describe('addChanges', () => {
    const monthly = ['2025-01', '2025-02', '2026-01', '2026-02'].map((key, i) => ({ key, date: `${key}-01`, v: [100, 110, 120, 99][i] }));

    it('calcula variación contra el período anterior y contra 12 meses antes', () => {
        const result = addChanges(monthly, 'v', 'month', false);
        expect(result[1].change).toBeCloseTo(10);
        expect(result[2].yoy).toBeCloseTo(20);
        expect(result[3].yoy).toBeCloseTo(-10);
        expect(result[0].yoy).toBeNull();
    });

    it('usa puntos porcentuales para tasas', () => {
        expect(addChanges(monthly, 'v', 'month', true)[2].yoy).toBe(20);
        expect(formatChange(-1.25, true)).toBe('−1,3 pp');
        expect(formatChange(2, false)).toBe('+2,0%');
    });

    it('en series diarias busca el día hábil anterior del año pasado', () => {
        const daily = [
            { key: '2025-10-03', date: '2025-10-03', v: 100 },
            { key: '2026-10-05', date: '2026-10-05', v: 110 }
        ];
        expect(addChanges(daily, 'v', 'day', false)[1].yoy).toBeCloseTo(10);
    });
});
