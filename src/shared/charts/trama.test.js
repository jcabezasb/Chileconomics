import { describe, expect, it } from 'vitest';
import { densidadEn, hayPunto, tramaBajo, tramaBarra } from './trama';

const puntosDe = (trazo) => [...trazo.matchAll(/M([\d.-]+),([\d.-]+)h/g)].map(([, x, y]) => [Number(x), Number(y)]);

describe('trama de los gráficos', () => {
    it('pinta más puntos mientras más densa', () => {
        const pintados = (densidad) => Array.from({ length: 64 }, (_, i) => hayPunto(densidad, i % 8, i >> 3)).filter(Boolean).length;
        expect([pintados(0), pintados(0.5), pintados(1)]).toEqual([0, 32, 64]);
        expect(densidadEn(0)).toBeGreaterThan(densidadEn(0.5));
        expect(densidadEn(3)).toBe(0);
    });

    it('queda siempre bajo la línea y sobre la base', () => {
        const linea = [[0, 10], [50, 60], [100, 20]];
        const alturaEn = (x) => (x <= 50 ? 10 + x : 60 - (x - 50) * 0.8);
        const puntos = puntosDe(tramaBajo(linea, 100, 100));
        expect(puntos.length).toBeGreaterThan(50);
        expect(puntos.every(([x, y]) => y > alturaEn(x) && y < 100)).toBe(true);
    });

    it('en una línea escalonada mantiene el valor hasta el dato siguiente', () => {
        const puntos = puntosDe(tramaBajo([[0, 80], [100, 0]], 100, 100, true));
        expect(puntos.every(([, y]) => y > 80)).toBe(true);
    });

    it('no dibuja nada sin datos', () => {
        expect(tramaBajo([], 100, 100)).toBe('');
    });

    it('llena una barra positiva o negativa sin salirse de ella', () => {
        const positiva = puntosDe(tramaBarra(20, 30, 100, 40));
        const negativa = puntosDe(tramaBarra(20, 30, 100, 160));
        expect(positiva.length).toBeGreaterThan(10);
        expect(positiva.every(([x, y]) => x >= 20 && x <= 50 && y > 40 && y < 100)).toBe(true);
        expect(negativa.every(([x, y]) => x >= 20 && x <= 50 && y > 100 && y < 160)).toBe(true);
    });
});
