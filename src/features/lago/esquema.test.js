import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { descripcionDe, esquemaDe, unirTablas } from './esquema';
import { formatoDe } from './lagoView';
import { decodificar, tablaDesdeTexto } from './tablas';

const RAIZ = new URL('../../../', import.meta.url);
const lago = JSON.parse(fs.readFileSync(new URL('public/data/gold/lago.json', RAIZ), 'utf8'));

describe('esquema', () => {
    const tabla = {
        columnas: ['date', 'value', 'nota', 'crudo'],
        filas: [['2026-01-01', 3, null, '1.5'], ['2026-02-01', null, null, 'NaN'], ['2026-03-01', -1, null, '10']],
        claves: ['date']
    };

    it('tipo, contenido y datos faltantes de cada columna', () => {
        const [fecha, valor, nota, crudo] = esquemaDe(tabla, { value: 'El dato' });
        expect(fecha).toMatchObject({ tipo: 'fecha', esClave: true, conDato: 3, rango: ['2026-01-01', '2026-03-01'] });
        expect(valor).toMatchObject({ tipo: 'número', descripcion: 'El dato', conDato: 2, total: 3, rango: [-1, 3], ejemplo: -1 });
        expect(nota).toMatchObject({ tipo: 'vacía', conDato: 0, rango: null, ejemplo: null });
        expect(crudo).toMatchObject({ tipo: 'número guardado como texto', conDato: 2, rango: [1.5, 10] });
    });

    it('una fecha con el día primero no se ordena como texto', () => {
        expect(esquemaDe({ columnas: ['f'], filas: [['15-07-2004'], ['01-02-2026']], claves: ['f'] })[0]).toMatchObject({ tipo: 'fecha', rango: null });
    });

    it('la descripción exacta va antes que un patrón', () => {
        expect(descripcionDe('10 Yr', { '* Yr': 'plazo' })).toBe('plazo');
        expect(descripcionDe('10 Yr', { '* Yr': 'plazo', '10 Yr': 'diez' })).toBe('diez');
        expect(descripcionDe('otra', { '* Yr': 'plazo' })).toBeUndefined();
    });

    // Convierte en tabla todos los archivos del lago (más de 1.400, unos 60 MB): menos de 2 s con el equipo libre, pero
    // con la CPU ocupada pasaba los 5 s que Vitest da a cada prueba. Por eso tiene su propio plazo.
    // Si falla: agregar la columna en config/lago.yaml (columnas) y correr npm run lago:publicar.
    it('todas las columnas del lago están descritas', () => {
        const faltan = new Set();
        lago.tablas.filter(({ archivo }) => formatoDe(archivo) !== 'xlsx').forEach(({ id, archivo }) => {
            const { columnas } = tablaDesdeTexto(decodificar(new Uint8Array(fs.readFileSync(new URL(archivo, RAIZ)))), formatoDe(archivo));
            columnas.filter((columna) => !descripcionDe(columna, lago.columnas)).forEach((columna) => faltan.add(`${columna} (${id})`));
        });
        expect([...faltan]).toEqual([]);
    }, 30000);
});

describe('varias tablas en una', () => {
    const serie = (...filas) => ({ columnas: ['date', 'value'], filas, claves: ['date'] });

    it('las series quedan una al lado de la otra, por fecha', () => {
        const { tabla, otras } = unirTablas([
            { id: 'silver/a', tabla: serie(['2026-02-01', 2], ['2026-03-01', 3]) },
            { id: 'silver/b', tabla: serie(['2026-01-01', 9], ['2026-02-01', 8]) },
            { id: 'silver/c', tabla: { columnas: ['pais'], filas: [['CHL']], claves: ['pais'] } }
        ]);
        expect(tabla).toEqual({
            columnas: ['date', 'a', 'b'], filas: [['2026-01-01', null, 9], ['2026-02-01', 2, 8], ['2026-03-01', 3, null]], claves: ['date']
        });
        expect(otras).toEqual(['silver/c']);
    });

    it('las copias de la fuente quedan una bajo la otra, con su archivo', () => {
        const { tabla, otras } = unirTablas([
            { id: 'bronze/x', tabla: { columnas: ['f', 'v'], filas: [['1', 'a']], claves: ['f'] } },
            { id: 'bronze/y', tabla: { columnas: ['f', 'w'], filas: [['2', 'b']], claves: ['f'] } }
        ]);
        expect(tabla).toEqual({ columnas: ['tabla', 'f', 'v', 'w'], filas: [['x', '1', 'a', null], ['y', '2', null, 'b']], claves: ['tabla', 'f'] });
        expect(otras).toEqual([]);
    });
});
