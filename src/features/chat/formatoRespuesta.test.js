import { describe, expect, it } from 'vitest';
import { datosConsultados, formatoRespuesta, referenciasDe } from './formatoRespuesta';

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

    it('convierte las citas en enlaces: al PDF en su página, o a la página del documento', () => {
        const documentos = [
            { id: 'ipom-2026-12', nombre_corto: 'IPoM diciembre 2026', enlace: 'https://b.cl/dic', enlace_pdf: 'https://b.cl/dic.pdf?t=1', desfase_pdf: 1 },
            { id: 'ipom-2026-09', nombre_corto: 'IPoM septiembre 2026', enlace: 'https://b.cl/sep' }
        ];
        const bloques = formatoRespuesta('Subió **a 4,8%** [ipom-2026-12, p. 4, 48] y [ipom-2026-09].\n- Otra vez [ipom-2026-12, p. 4, 48].', documentos);
        const dic = { cita: 1, detalle: 'IPoM diciembre 2026, p. 4, 48', enlace: 'https://b.cl/dic.pdf?t=1#page=5' };
        const sep = { cita: 2, detalle: 'IPoM septiembre 2026', enlace: 'https://b.cl/sep' };
        expect(bloques[0].partes.filter((p) => p.cita)).toEqual([dic, sep]);
        expect(bloques[0].partes[1]).toEqual({ texto: 'a 4,8%', negrita: true });
        expect(bloques[1].items[0].filter((p) => p.cita)).toEqual([dic]);
        expect(referenciasDe(bloques)).toEqual([dic, sep]);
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
            { herramienta: 'buscar_contexto', entrada: { tema: 'inflacion' }, ok: true },
            { herramienta: 'semaforo', entrada: {}, ok: true }
        ])).toEqual(['inflacion', 'semaforo']);
    });

    it('sin consultas devuelve una lista vacía', () => {
        expect(datosConsultados([])).toEqual([]);
        expect(datosConsultados(undefined)).toEqual([]);
    });
});
