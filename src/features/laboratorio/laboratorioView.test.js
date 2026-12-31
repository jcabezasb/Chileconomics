import { describe, expect, it } from 'vitest';
import { candidato, comparacion, fueraDeBanda, pasoDesdeHash, residuosLimpios, textoP } from './laboratorioView';

const datos = {
    candidatos: [
        { orden: [0, 0, 0], convergio: true, aic: 90, bic: 91, ljung_box: { pasa: false } },
        { orden: [1, 0, 0], convergio: true, aic: 50, bic: 40, ljung_box: { pasa: true } },
        { orden: [1, 0, 1], convergio: true, aic: 45, bic: 60, ljung_box: { pasa: false } },
        { orden: [0, 0, 1], convergio: false }
    ]
};

describe('laboratorio', () => {
    it('el paso sale de la dirección; vacío o desconocido abre el primero', () => {
        expect(pasoDesdeHash('#inflacion/elegir')).toBe('elegir');
        ['', '#inflacion', '#inflacion/otro', '#inflacion/toString'].forEach((hash) => expect(pasoDesdeHash(hash)).toBe('mirar'));
    });

    it('rezagos fuera de la banda, contados desde 1', () => {
        expect(fueraDeBanda([0.5, 0.05, -0.3], 0.1)).toEqual([1, 3]);
    });

    it('encuentra el modelo de esos rezagos', () => {
        expect(candidato(datos, 1, 1).aic).toBe(45);
        expect(candidato(datos, 6, 6)).toBeUndefined();
    });

    it('posición por AIC y BIC entre los que se pudieron estimar', () => {
        expect(comparacion(datos, 1, 1)).toEqual({ aic: 1, bic: 2, total: 3 });
        expect(comparacion(datos, 1, 0)).toEqual({ aic: 2, bic: 1, total: 3 });
        expect(comparacion(datos, 0, 1)).toBeNull();
    });

    it('cuenta los modelos con residuos limpios', () => {
        expect(residuosLimpios(datos)).toEqual({ pasan: 1, total: 3 });
    });

    it('un valor p muy chico no se muestra como cero', () => {
        expect(textoP(0)).toBe('p < 0,001');
        expect(textoP(0.0946)).toBe('p = 0,095');
    });
});
