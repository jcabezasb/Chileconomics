import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { formatearPeriodo, formatearValor, prepararSemaforo } from './semaforoView';

const ITEM = {
    id: 'inflacion', nombre: 'Inflación', color: 'amarillo', valor: 4.83, unidad: '%', fecha: '2026-11-01',
    frecuencia: 'M', maximo_dias: 120, resumen: 'último dato', medida: 'Inflación anual (IPC)', ficha: 'ipc',
    regla: 'Verde entre 2% y 4%; amarillo entre 1% y 5%; rojo fuera de esos rangos.', fundamento: 'Meta de 3%.'
};

describe('formatearValor', () => {
    it('usa el formato chileno y la unidad del indicador', () => {
        expect(formatearValor(4.83, '%')).toBe('4,8%');
        expect(formatearValor(-2.8, '%')).toBe('-2,8%');
        expect(formatearValor(1.53, 'puntos porcentuales')).toBe('+1,5 pp');
        expect(formatearValor(-0.4, 'puntos porcentuales')).toBe('-0,4 pp');
    });

    it('sin valor no inventa uno', () => {
        expect(formatearValor(null, '%')).toBeNull();
        expect(formatearValor(Number.NaN, '%')).toBeNull();
    });
});

describe('formatearPeriodo', () => {
    it('muestra la fecha según la frecuencia del dato', () => {
        expect(formatearPeriodo('2026-12-16', 'D')).toBe('16 dic 2026');
        expect(formatearPeriodo('2026-11-01', 'M')).toBe('nov 2026');
        expect(formatearPeriodo('2026-07-01', 'T')).toBe('T3 2026');
        expect(formatearPeriodo('2025-01-01', 'A')).toBe('2025');
        expect(formatearPeriodo(null, 'M')).toBe('');
    });
});

describe('prepararSemaforo', () => {
    it('arma lo que se muestra de cada criterio', () => {
        const { items, nota } = prepararSemaforo({ nota: 'Propuesta', items: [ITEM] }, new Date(2026, 11, 16));
        expect(nota).toBe('Propuesta');
        expect(items[0]).toMatchObject({
            id: 'inflacion', nombre: 'Inflación', color: 'amarillo', estado: 'En observación', valor: '4,8%',
            periodo: 'nov 2026', medida: 'Inflación anual (IPC)', atrasado: false, enlace: '/datos#ipc'
        });
    });

    it('sin dato muestra "Sin datos", nunca un color', () => {
        const { items } = prepararSemaforo({ items: [{ ...ITEM, color: 'sin_datos', valor: null, fecha: null }] });
        expect(items[0]).toMatchObject({ color: 'sin_datos', estado: 'Sin datos', valor: null, periodo: '' });
    });

    it('un color desconocido o un dato que no es número cuentan como sin datos', () => {
        expect(prepararSemaforo({ items: [{ ...ITEM, color: 'morado' }] }).items[0].color).toBe('sin_datos');
        expect(prepararSemaforo({ items: [{ ...ITEM, valor: 'x' }] }).items[0].color).toBe('sin_datos');
    });

    it('no enlaza a una ficha que el sitio no tiene', () => {
        expect(prepararSemaforo({ items: [{ ...ITEM, ficha: 'inventada' }] }).items[0].enlace).toBeNull();
        expect(prepararSemaforo({ items: [{ ...ITEM, ficha: 'fiscal' }] }).items[0].enlace).toBe('/datos#fiscal');
    });

    // El plazo viene de gold y se compara con la fecha de hoy, así el aviso no depende de que la
    // sincronización haya vuelto a armar gold.
    it('marca el dato atrasado cuando pasa el plazo', () => {
        const hoy = new Date(2026, 11, 16);
        const conFecha = (fecha) => prepararSemaforo({ items: [{ ...ITEM, fecha }] }, hoy).items[0].atrasado;
        expect(conFecha('2026-11-01')).toBe(false);
        expect(conFecha('2026-08-18')).toBe(false); // 120 días justos
        expect(conFecha('2026-08-17')).toBe(true);
        expect(prepararSemaforo({ items: [{ ...ITEM, fecha: '2020-01-01', maximo_dias: null }] }, hoy).items[0].atrasado)
            .toBe(false);
    });

    it('un archivo mal formado no se muestra', () => {
        expect(prepararSemaforo(null)).toBeNull();
        expect(prepararSemaforo({ items: 'x' })).toBeNull();
        expect(prepararSemaforo({ items: [{ nombre: 'sin id' }] })).toBeNull();
    });

    // Contrato con python/semaforo.py: el archivo publicado se puede mostrar completo.
    it('el semaforo.json de gold trae color, valor y ficha en cada criterio', () => {
        const ruta = new URL('../../../public/data/gold/semaforo.json', import.meta.url);
        const semaforo = prepararSemaforo(JSON.parse(fs.readFileSync(ruta, 'utf8')));
        expect(semaforo.items.length).toBeGreaterThan(0);
        for (const item of semaforo.items) {
            expect(item.enlace, item.id).toMatch(/^\/datos#/);
            expect(item.periodo, item.id).not.toBe('');
        }
    });
});
