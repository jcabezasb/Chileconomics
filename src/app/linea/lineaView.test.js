import { describe, expect, it } from 'vitest';
import { MUESTRAS, alturas, formatearCifra, hayPunto, indiceEn, periodo, transicion, valorEn } from './lineaView';

const INFLACION = {
    frase: 'la inflación',
    frecuencia: 'M',
    despues: '%',
    decimales: 1,
    puntos: [
        { date: '2020-05-01', value: 2.8 },
        { date: '2021-05-01', value: 3.6 },
        { date: '2022-08-01', value: 14.1 }
    ]
};

describe('la curva', () => {
    it('lleva cualquier serie al mismo largo, de 0 (mínimo) a 1 (máximo)', () => {
        const curva = alturas(INFLACION.puntos);
        expect(curva).toHaveLength(MUESTRAS);
        expect(curva[0]).toBe(0);
        expect(curva.at(-1)).toBe(1);
    });

    it('sin datos, o con un valor que no cambia, no falla', () => {
        expect(new Set(alturas([])).size).toBe(1);
        expect(alturas([{ value: 5 }, { value: 5 }]).every((altura) => altura === 0)).toBe(true);
    });

    it('lee valores intermedios y no se sale de la lista', () => {
        expect(valorEn([10, 20], 0.5)).toBe(15);
        expect(valorEn([10, 20], 2)).toBe(20);
        expect(indiceEn(-1, 5)).toBe(0);
        expect(indiceEn(0.5, 5)).toBe(2);
        expect(indiceEn(9, 5)).toBe(4);
    });

    it('pasa de una serie a otra de izquierda a derecha y termina exacta', () => {
        const desde = [0, 0, 0];
        const hasta = [1, 1, 1];
        expect(transicion(desde, hasta, 0)).toEqual({ curva: desde, lista: false });
        const [primero, , ultimo] = transicion(desde, hasta, 100).curva;
        expect(primero).toBeGreaterThan(ultimo);
        expect(transicion(desde, hasta, Infinity)).toEqual({ curva: hasta, lista: true });
    });

    it('la trama va de vacía a llena', () => {
        const celdas = Array.from({ length: 64 }, (_, i) => [i % 8, Math.floor(i / 8)]);
        const pintados = (densidad) => celdas.filter(([x, y]) => hayPunto(densidad, x, y)).length;
        expect([pintados(0), pintados(0.5), pintados(1)]).toEqual([0, 32, 64]);
    });
});

describe('los textos', () => {
    it('da formato con la unidad y el signo menos', () => {
        expect(formatearCifra({ despues: '%', decimales: 1 }, -1.74)).toBe('−1,7%');
        expect(formatearCifra({ antes: '$', decimales: 0 }, 1015.2)).toBe('$1.015');
    });

    it('el período muestra los dos valores y arma la pregunta, sin importar el sentido del arrastre', () => {
        const esperado = {
            valores: '2,8% → 14,1%',
            pregunta: '¿Qué pasó con la inflación entre may 2020 y ago 2022?'
        };
        expect(periodo(INFLACION, 0, 2)).toEqual(esperado);
        expect(periodo(INFLACION, 2, 0)).toEqual(esperado);
    });
});
