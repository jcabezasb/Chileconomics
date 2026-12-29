import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
    curvaDe, enlaceAPagina, estanterias, grosorDe, hashDeLibro, ideasCon, libroDesdeHash, lomoDe, pasaFiltro, resumenDe,
    textoDelDato, tramosDePaginas
} from './bibliotecaView';
import { expandir } from '../../data/gold/compacto';

const leerJson = (ruta) => JSON.parse(fs.readFileSync(new URL(`../../../public/data/gold/${ruta}`, import.meta.url), 'utf8'));
const biblioteca = leerJson('biblioteca.json');
const series = Object.fromEntries(Object.entries(leerJson('paquetes/linea.json')).map(([clave, serie]) => [clave, expandir(serie)]));

const documento = {
    id: 'informe-2026-03', nombre_corto: 'Informe de prueba, marzo 2026', titulo: 'Informe', institucion: 'Banco', fecha: '2026-03-10',
    paginas: 50, desfase_pdf: 1, enlace_pdf: 'https://ejemplo.cl/a.pdf',
    temas: {
        inflacion: [{ texto: 'La inflación bajó.', paginas: [4] }, { texto: 'El litio subió.', paginas: [5] }],
        riesgos: [{ texto: 'Hay riesgos.', paginas: [9, 10] }]
    }
};

describe('lomoDe', () => {
    it.each([
        ['IPoM diciembre 2026', 'IPoM', 'dic', '2026'],
        ['Boletín del IPC, noviembre 2026', 'Boletín del IPC', 'nov', '2026'],
        ['Boletín de empleo INE, agosto-octubre 2026', 'Boletín de empleo INE', 'ago-oct', '2026'],
        ['Informe de Finanzas Públicas, tercer trimestre 2026', 'Informe de Finanzas Públicas', 'tercer trim.', '2026'],
        ['Metas fiscales 2026-2030 (CFA), noviembre 2026', 'Metas fiscales 2026-2030', 'nov', '2026']
    ])('%s', (nombre, titulo, periodo, anio) => {
        expect(lomoDe({ nombre_corto: nombre, fecha: '2027-01-05' })).toEqual({ titulo, periodo, anio });
    });

    it('sin período en el nombre usa el mes de publicación', () => {
        expect(lomoDe({ nombre_corto: 'Estudio del cobre', fecha: '2025-08-01' })).toEqual({ titulo: 'Estudio del cobre', periodo: 'ago', anio: '2025' });
    });

    it('un documento con más páginas tiene un lomo más grueso', () => {
        const lomo = { titulo: 'IPoM', periodo: 'dic' };
        expect(grosorDe({ paginas: 200 }, lomo)).toBeGreaterThan(grosorDe({ paginas: 40 }, lomo));
    });
});

describe('estanterias', () => {
    const estantes = estanterias(biblioteca, series);

    it('todos los documentos están en una estantería, del más antiguo al más nuevo', () => {
        expect(estantes.flatMap(({ libros }) => libros)).toHaveLength(biblioteca.documentos.length);
        estantes.forEach(({ libros }) => {
            const fechas = libros.map((libro) => libro.documento.fecha);
            expect(fechas).toEqual([...fechas].sort());
        });
        const cantidades = estantes.map(({ libros }) => libros.length);
        expect(cantidades).toEqual([...cantidades].sort((a, b) => b - a));
    });

    it('la trama de los IPoM sube con la inflación de su momento, y el más alto llega a 1', () => {
        const [banco] = estantes;
        const niveles = banco.libros.map(({ nivel }) => nivel);
        expect(Math.max(...niveles)).toBe(1);
        expect(Math.min(...niveles)).toBeGreaterThanOrEqual(0);
        expect(banco.maximo.curva.clave).toBe('inflacion');
    });

    it('sin las series, los libros igual aparecen, sin trama', () => {
        const [banco] = estanterias(biblioteca, {});
        expect(banco.libros[0].nivel).toBeUndefined();
        expect(banco.libros[0].curva).toBeNull();
    });
});

describe('el dato de un documento', () => {
    const datos = { inflacion: ['2026-01-01', '2026-02-01', '2026-03-01'].map((date, i) => ({ date, value: i + 1.5 })) };

    it('llega hasta el mes anterior a su publicación', () => {
        const curva = curvaDe(documento, { inflacion: 'inflacion' }, datos);
        expect(curva.puntos.map(({ value }) => value)).toEqual([1.5, 2.5]);
        expect(textoDelDato(curva)).toEqual({ valor: '2,5%', cuando: 'febrero de 2026' });
    });

    it('sin una serie para su tema no hay curva', () => {
        expect(curvaDe(documento, {}, datos)).toBeNull();
    });
});

describe('buscar', () => {
    it('encuentra por idea, por nombre y por tema, sin importar tildes', () => {
        expect(pasaFiltro(documento, { busqueda: 'LITIO' })).toBe(true);
        expect(pasaFiltro(documento, { busqueda: 'inflacion bajo' })).toBe(true);
        expect(pasaFiltro(documento, { busqueda: 'marzo' })).toBe(true);
        expect(pasaFiltro(documento, { busqueda: 'litio', tema: 'riesgos' })).toBe(false);
        expect(pasaFiltro(documento, { tema: 'empleo' })).toBe(false);
        expect(ideasCon(documento, 'litio')).toEqual([{ tema: 'inflacion', texto: 'El litio subió.', paginas: [5] }]);
    });
});

describe('resumen, páginas y enlaces', () => {
    it('el resumen es la primera idea de cada tema', () => {
        expect(resumenDe(documento).map(({ tema, texto }) => [tema, texto])).toEqual([['inflacion', 'La inflación bajó.'], ['riesgos', 'Hay riesgos.']]);
    });

    it('junta las páginas seguidas y enlaza a la página del PDF', () => {
        expect(tramosDePaginas([4, 31, 32, 33])).toEqual([{ pagina: 4, texto: '4' }, { pagina: 31, texto: '31-33' }]);
        expect(enlaceAPagina(documento, 4)).toBe('https://ejemplo.cl/a.pdf#page=5');
        expect(enlaceAPagina({ desfase_pdf: 1 }, 4)).toBeNull();
    });

    it('cada libro tiene su dirección', () => {
        expect(libroDesdeHash(hashDeLibro('ipom-2026-12'))).toBe('ipom-2026-12');
        expect(libroDesdeHash(hashDeLibro())).toBe('');
        expect(libroDesdeHash('#lago/silver/bcch/dolar')).toBe('');
    });

    it('cada serie de un documento tiene nombre y su tabla en el lago', () => {
        const tablas = new Set(leerJson('lago.json').tablas.map(({ id }) => id));
        biblioteca.documentos.flatMap((uno) => uno.series).forEach((clave) => {
            expect(biblioteca.series[clave], clave).toBeTruthy();
            expect(tablas.has(`gold/series/${clave}`), clave).toBe(true);
        });
    });
});
