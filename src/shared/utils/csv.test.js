import { describe, expect, it } from 'vitest';
import { iedTable } from '../../features/ied/iedTable';
import { csvTable } from '../../features/overview/detail/tables';
import { projectionsTable } from '../../features/proyecciones/projectionsTable';
import { perCapitaRankingTable } from '../../features/regional/regionalTables';
import { aCsv } from './csv';

const lineas = (tabla) => {
    const csv = aCsv(tabla);
    expect(csv.startsWith('\uFEFF')).toBe(true); // marca UTF-8: Excel lee bien las tildes
    return csv.slice(1).trimEnd().split('\r\n');
};

// Todas las descargas usan el mismo formato y llevan el valor completo, aunque la pantalla lo redondee.
describe('CSV de cada sección', () => {
    it('Indicadores: el cobre no se redondea y un dato vacío queda en blanco', () => {
        const data = [{ date: '2026-12-28', value: 5.3735 }, { date: '2026-12-29', value: null }, { date: '2026-12-30', value: 12345.67 }];
        expect(lineas(csvTable(data, [{ key: 'value', header: 'valor' }])))
            .toEqual(['fecha;valor', '2026-12-28;5,3735', '2026-12-29;', '2026-12-30;12345,67']);
    });

    it('Proyecciones: separa con punto y coma, no con coma', () => {
        const products = [{ id: 'ipom', short: 'IPoM' }];
        const rows = [{ year: 2027, actual: null, ipomRange: { low: 1.25, high: 2.255 } }];
        expect(lineas(projectionsTable({ view: 'anio', rows, products, editions: { ipom: 'dic 2026' } }).csv))
            .toEqual(['anio;efectivo;ipom_min;ipom_max', '2027;;1,25;2,255']);
        const revisions = [{ short: 'IPoM', points: [{ date: '2026-12-01', label: 'IPoM "dic" 2026', low: 1, high: 2.5 }] }];
        expect(lineas(projectionsTable({ view: 'revisiones', revisions, targetYear: 2027 }).csv))
            .toEqual(['fecha;fuente;edicion;minimo;maximo', '2026-12-01;IPoM;"IPoM ""dic"" 2026";1;2,5']);
    });

    it('PIB per cápita por región', () => {
        const rows = [{ regionId: 'II', rank: 1, value: 40123456.78, ratio: 3.14159, growth: null }];
        expect(lineas(perCapitaRankingTable({ rows }).ranking.csv)[1]).toBe('1;Antofagasta;40123456,78;3,14159;');
    });

    it('Inversión extranjera: una columna por año', () => {
        const items = [{ id: 'c-a', label: 'Canadá', value: 2.345, share: 1, change: null, values: [1.234, 2.345] }];
        const { csv } = iedTable({
            direction: 'outward', year: 2025, countries: { items, total: 2.345, totalChange: null },
            countryData: { years: [2024, 2025], outward: { total: [1.234, 2.345] } }
        });
        expect(lineas(csv)).toEqual(['tipo;nombre;2024;2025', 'país;Canadá;1,234;2,345', 'país;Total;1,234;2,345']);
    });
});
