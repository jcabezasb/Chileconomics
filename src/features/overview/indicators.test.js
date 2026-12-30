import { describe, expect, it } from 'vitest';
import { INDICATORS, SERIES } from '../../data/seriesKeys';
import { buildCards } from './indicators';

const serie = (...valores) => valores.map((value, i) => ({ date: `2026-1${i}-01`, value }));
const tarjeta = (id, clave, ...valores) => buildCards({ [clave]: serie(...valores) }).find((card) => card.id === id);

describe('tarjetas de Indicadores', () => {
    it('el cambio de una tasa va en puntos porcentuales', () => {
        expect(tarjeta('ipc', INDICATORS.inflacion, 4.52, 4.83)).toMatchObject({ value: '4,8%', variation: '+0,3 pp', trend: 'up' });
        expect(tarjeta('desempleo', SERIES.desempleo, 8.6, 8.3)).toMatchObject({ variation: '-0,3 pp', trend: 'down' });
    });

    it('un cambio que se redondea a cero va sin signo y sin color', () => {
        expect(tarjeta('cobre', SERIES.cobre, 5.45, 5.45)).toMatchObject({ variation: '0,0%', trend: 'neutral' });
        expect(tarjeta('dolar', SERIES.dolar, 950.02, 950)).toMatchObject({ variation: '$0,0', trend: 'neutral' });
    });
});
