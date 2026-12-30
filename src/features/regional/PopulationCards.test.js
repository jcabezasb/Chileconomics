import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PopulationCards from './PopulationCards';

const serie = (desde, hasta) => Array.from({ length: hasta - desde + 1 }, (_, i) => ({ date: `${desde + i}-01-01`, value: desde + i }));
const dibujar = (population) => renderToStaticMarkup(createElement(PopulationCards, { population }));

describe('PopulationCards', () => {
    afterEach(() => vi.useRealTimers());

    it('muestra la población del año en curso, no la proyectada para 2070', () => {
        vi.useFakeTimers({ now: new Date('2026-12-30T12:00:00Z') });
        const html = dibujar({ total: serie(2017, 2070), hombres: serie(2017, 2070), mujeres: serie(2017, 2035) });
        expect(html).toContain('Año 2026');
        expect(html.match(/2\.026/g)).toHaveLength(3);
        expect(html).not.toContain('2.070');
    });

    it('sin datos hasta hoy no usa los de un año futuro', () => {
        vi.useFakeTimers({ now: new Date('2026-12-30T12:00:00Z') });
        const html = dibujar({ total: serie(2030, 2070) });
        expect(html).toContain('...');
        expect(html).not.toContain('Año');
    });
});
