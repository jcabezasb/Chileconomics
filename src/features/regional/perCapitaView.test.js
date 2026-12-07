import { describe, expect, it } from 'vitest';
import { EMPTY_PER_CAPITA, perCapitaFromGold, valueAt } from './perCapitaView';

describe('perCapitaFromGold', () => {
    it('renombra los campos de gold y ordena por puesto', () => {
        const view = perCapitaFromGold({
            nacional: { fecha: '2026-07-01', valor: 10, crecimiento: 1.5 },
            regiones: {
                promedio: 9,
                filas: [
                    { region: 'RM', fecha: '2026-04-01', valor: 9, crecimiento: null, puesto: 2, veces_promedio: 1 },
                    { region: 'II', fecha: '2026-04-01', valor: 24, crecimiento: -4, puesto: 1, veces_promedio: 2.6 }
                ]
            }
        });
        expect(view.national).toEqual({ date: '2026-07-01', value: 10, growth: 1.5 });
        expect(view.ranking.rows.map((row) => row.regionId)).toEqual(['II', 'RM']);
        expect(view.ranking.byId.RM).toMatchObject({ rank: 2, ratio: 1, growth: null });
        expect(view.ranking.average).toBe(9);
    });

    it('sin archivo queda vacío', () => {
        expect(perCapitaFromGold(null)).toBe(EMPTY_PER_CAPITA);
    });
});

describe('valueAt', () => {
    it('busca la fecha exacta', () => {
        expect(valueAt([{ date: '2026-01-01', value: 3 }], '2026-01-01')).toBe(3);
        expect(valueAt([{ date: '2026-01-01', value: 3 }], '2026-04-01')).toBeNull();
    });
});
