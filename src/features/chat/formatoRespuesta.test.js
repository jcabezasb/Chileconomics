import { describe, expect, it } from 'vitest';
import { datosConsultados, formatoRespuesta } from './formatoRespuesta';

describe('formatoRespuesta', () => {
    it('separa párrafos y listas y marca las negritas', () => {
        expect(formatoRespuesta('La inflación es **4,5%**.\n\n- Meta: 3%\n- Rango: 2% a 4%\nFin')).toEqual([
            { tipo: 'parrafo', partes: [{ texto: 'La inflación es ', negrita: false }, { texto: '4,5%', negrita: true }, { texto: '.', negrita: false }] },
            { tipo: 'lista', items: [[{ texto: 'Meta: 3%', negrita: false }], [{ texto: 'Rango: 2% a 4%', negrita: false }]] },
            { tipo: 'parrafo', partes: [{ texto: 'Fin', negrita: false }] }
        ]);
    });

    it('no interpreta HTML: queda como texto', () => {
        expect(formatoRespuesta('<b>hola</b>')[0].partes[0].texto).toBe('<b>hola</b>');
    });

    it('sin texto no hay bloques', () => {
        expect(formatoRespuesta('')).toEqual([]);
        expect(formatoRespuesta(undefined)).toEqual([]);
    });
});

describe('datosConsultados', () => {
    it('lista las claves usadas, sin búsquedas ni errores', () => {
        expect(datosConsultados([
            { herramienta: 'buscar_datos', entrada: { texto: 'x' }, ok: true },
            { herramienta: 'ultimo_dato', entrada: { clave: 'inflacion' }, ok: true },
            { herramienta: 'variacion', entrada: { clave: 'inflacion' }, ok: true },
            { herramienta: 'ultimo_dato', entrada: { clave: 'malo' }, ok: false },
            { herramienta: 'semaforo', entrada: {}, ok: true }
        ])).toEqual(['inflacion', 'semaforo']);
    });

    it('sin consultas devuelve una lista vacía', () => {
        expect(datosConsultados([])).toEqual([]);
        expect(datosConsultados(undefined)).toEqual([]);
    });
});
