import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanSeries, goldLoader, loadGoldJson, resetGoldCache } from './loadGold';

const respuesta = (body, ok = true) => Promise.resolve({ ok, status: ok ? 200 : 404, json: () => Promise.resolve(body) });

describe('loadGoldJson', () => {
    beforeEach(() => {
        resetGoldCache();
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });
    afterEach(() => vi.restoreAllMocks());

    it('pide cada archivo una sola vez', async () => {
        const fetchMock = vi.fn(() => respuesta({ a: 1 }));
        vi.stubGlobal('fetch', fetchMock);
        const [uno, dos] = await Promise.all([loadGoldJson('x.json'), loadGoldJson('x.json')]);
        expect(uno).toEqual({ a: 1 });
        expect(dos).toBe(uno);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(fetchMock).toHaveBeenCalledWith('/data/gold/x.json');
    });

    it('devuelve null si falla y reintenta la próxima vez', async () => {
        const fetchMock = vi.fn()
            .mockReturnValueOnce(respuesta(null, false))
            .mockReturnValueOnce(respuesta({ b: 2 }));
        vi.stubGlobal('fetch', fetchMock);
        expect(await loadGoldJson('y.json')).toBeNull();
        expect(await loadGoldJson('y.json')).toEqual({ b: 2 });
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('goldLoader transforma una sola vez y usa el valor vacío si falla', async () => {
        vi.stubGlobal('fetch', vi.fn(() => respuesta({ datos: [1] })));
        const transform = vi.fn((payload) => payload.datos.length);
        const load = goldLoader('z.json', transform, 0);
        expect(await load()).toBe(1);
        expect(await load()).toBe(1);
        expect(transform).toHaveBeenCalledTimes(1);

        vi.stubGlobal('fetch', vi.fn(() => respuesta(null, false)));
        expect(await goldLoader('falta.json', transform, 0)()).toBe(0);
    });
});

describe('cleanSeries', () => {
    it('deja solo puntos con fecha y valor numérico', () => {
        expect(cleanSeries([
            { date: '2024-01-01', value: '1.5' },
            { date: '2024-02-01', value: null },
            { value: 3 },
            { date: '2024-03-01', value: 'abc' }
        ])).toEqual([{ date: '2024-01-01', value: 1.5 }]);
        expect(cleanSeries(undefined)).toEqual([]);
    });
});
