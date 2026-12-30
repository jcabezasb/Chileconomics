import { describe, expect, it } from 'vitest';
import { arbolConDatos, buscarNodo, filasMensuales, formatDolares, nombreMes } from './comercioView';

const resumen = {
    tree: {
        exportaciones: [{ id: 'expo_total', label: 'Bienes', children: [{ id: 'expo_cobre', label: 'Cobre' }, { id: 'expo_uva', label: 'Uva' }] }],
        importaciones: [{ id: 'impo_total', label: 'Bienes', children: [{ id: 'impo_consumo', label: 'Consumo' }] }, { id: 'impo_total_fob', label: 'Bienes (valor FOB)' }]
    },
    stats: {
        expo_total: { sum_12m: 1320, var_12m_sum: 10, share_total: null },
        expo_cobre: { sum_12m: 600, var_12m_sum: -2, share_total: 45.5 }
    }
};

describe('comercioView', () => {
    it('arma los dos árboles con sus datos, sin el total FOB suelto', () => {
        const arboles = arbolConDatos(resumen);
        expect(arboles.map(({ id, label }) => [id, label])).toEqual([['expo_total', 'Exportaciones'], ['impo_total', 'Importaciones']]);
        expect(buscarNodo(arboles, 'expo_cobre')).toEqual({ id: 'expo_cobre', label: 'Cobre', depth: 1, suma: 600, variacion: -2, share: 45.5, children: [] });
        expect(buscarNodo(arboles, 'expo_uva')).toMatchObject({ suma: null, variacion: null, share: null });
        expect(buscarNodo(arboles, 'impo_total_fob')).toBeNull();
    });

    it('fecha los meses y quita los extremos sin dato, no los huecos', () => {
        expect(filasMensuales('2025-11', { a: [null, 1, null, 3, null], b: [null, null, null, 4, null] })).toEqual([
            { date: '2025-12-01', a: 1, b: null }, { date: '2026-01-01', a: null, b: null }, { date: '2026-02-01', a: 3, b: 4 }
        ]);
        expect(filasMensuales('2025-11', { a: undefined })).toEqual([]);
        expect(filasMensuales('2025-11', { a: [null, null] })).toEqual([]);
    });

    it('escribe montos y meses', () => {
        expect(formatDolares(129009.1)).toBe('US$ 129,0 mil millones');
        expect(formatDolares(-45)).toBe('−US$ 45 millones');
        expect(formatDolares(null)).toBe('--');
        expect(nombreMes('2026-11')).toEqual({ corto: 'nov 2026', largo: 'noviembre de 2026' });
    });
});
