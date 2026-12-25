import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadGoldJson, loadPaquete, loadSeries, resetGoldCache } from './loadGold';

const respuesta = (body, ok = true) => Promise.resolve({ ok, status: ok ? 200 : 404, json: () => Promise.resolve(body) });
const SERIE = { desde: '2026-01-01', paso: '1m', valores: [1, 2] };
const PUNTOS = [{ date: '2026-01-01', value: 1 }, { date: '2026-02-01', value: 2 }];

beforeEach(() => {
    resetGoldCache();
    vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('loadGoldJson', () => {
    it('pide y transforma cada archivo una sola vez', async () => {
        const fetchMock = vi.fn(() => respuesta({ a: 1 }));
        vi.stubGlobal('fetch', fetchMock);
        const transform = vi.fn((payload) => payload.a);
        expect(await Promise.all([loadGoldJson('x.json', transform), loadGoldJson('x.json', transform)])).toEqual([1, 1]);
        expect(fetchMock).toHaveBeenCalledExactlyOnceWith('/data/gold/x.json');
        expect(transform).toHaveBeenCalledTimes(1);
    });

    it('devuelve null si falla y reintenta la próxima vez', async () => {
        vi.stubGlobal('fetch', vi.fn().mockReturnValueOnce(respuesta(null, false)).mockReturnValueOnce(respuesta({ b: 2 })));
        expect(await loadGoldJson('y.json')).toBeNull();
        expect(await loadGoldJson('y.json')).toEqual({ b: 2 });
    });
});

describe('series', () => {
    it('loadPaquete trae las series de una sección, o ninguna si falla', async () => {
        vi.stubGlobal('fetch', vi.fn((url) => respuesta({ dolar: SERIE }, url.endsWith('paquetes/ok.json'))));
        expect(await loadPaquete('ok')).toEqual({ dolar: PUNTOS });
        expect(await loadPaquete('falta')).toEqual({});
    });

    it('loadSeries nombra cada serie y deja vacía la que falta', async () => {
        vi.stubGlobal('fetch', vi.fn((url) => respuesta(SERIE, url.endsWith('series/dolar.json'))));
        expect(await loadSeries({ usd: 'dolar', eur: 'tc_eur' })).toEqual({ usd: PUNTOS, eur: [] });
    });
});
