import { describe, expect, it } from 'vitest';
import { buildSourceGroups, daysSince, formatDay, formatPeriod, latestDate } from './sourcesView';

const FUENTES = {
    maximo_dias_sin_revisar: 3,
    fuentes: [
        { fuente: 'bcch', revisada: '2026-10-19' },
        { fuente: 'dipres', revisada: '2026-10-19' },
        { fuente: 'ied_paises', revisada: '2026-10-18' },
        { fuente: 'proyecciones_ipom', revisada: null },
        { fuente: 'proyecciones_fmi', revisada: '2026-10-19' },
        { fuente: 'mercados_eeuu_treasury', revisada: '2026-10-19' }
    ],
    ultimo_dato: {
        imacec: '2026-08-01',
        imacec_no_minero: '2026-07-01',
        dolar: '2026-10-19',
        pib_total: '2026-04-01',
        pob_total: '2070-01-01',
        ied_total: '2025-01-01',
        eee_pib_2026: '2026-10-01',
        eee_pib_2027: '2026-10-01',
        dipres_balance: '2026-06-01',
        ied_paises: '2025-01-01',
        proyecciones_ipom: '2026-09-01',
        proyecciones_fmi: '2026-10-01',
        ust_10: '2026-10-16',
        tips_5: '2026-10-15'
    }
};

const rowsById = (groups) => Object.fromEntries(groups.flatMap((group) => group.rows).map((row) => [row.id, row]));

describe('formatos de fecha', () => {
    it('formatDay acepta fecha o fecha y hora', () => {
        expect(formatDay('2026-10-19')).toBe('19 oct 2026');
        expect(formatDay('2026-01-05 04:22:24')).toBe('5 ene 2026');
        expect(formatDay(null)).toBeNull();
    });

    it('formatPeriod según la frecuencia', () => {
        expect(formatPeriod('2026-10-19', 'D')).toBe('19 oct 2026');
        expect(formatPeriod('2026-08-01', 'M')).toBe('ago 2026');
        expect(formatPeriod('2026-04-01', 'T')).toBe('T2-2026');
        expect(formatPeriod('2025-01-01', 'A')).toBe('2025');
        expect(formatPeriod(null, 'M')).toBeNull();
    });
});

describe('latestDate', () => {
    it('toma la fecha más reciente e ignora series que no están', () => {
        expect(latestDate(FUENTES.ultimo_dato, ['imacec_no_minero', 'imacec', 'no_existe'])).toBe('2026-08-01');
        expect(latestDate(FUENTES.ultimo_dato, ['no_existe'])).toBeNull();
        expect(latestDate(undefined, ['imacec'])).toBeNull();
    });
});

describe('buildSourceGroups', () => {
    const rows = rowsById(buildSourceGroups(FUENTES, new Date(2026, 9, 19)));

    it('lee el último dato y la revisión de las series del Banco Central', () => {
        expect(rows.imacec).toMatchObject({ lastData: 'ago 2026', checked: '19 oct 2026', sectionLabel: 'Indicadores' });
        expect(rows.monedas.lastData).toBe('19 oct 2026');
        expect(rows.cuentas.lastData).toBe('T2-2026');
        expect(rows['ied-region'].lastData).toBe('2025');
        expect(rows.eee.lastData).toBe('oct 2026');
    });

    it('marca las proyecciones de población', () => {
        expect(rows.poblacion.lastData).toBe('Proyección hasta 2070');
    });

    it('lee DIPRES, IED por país y proyecciones', () => {
        expect(rows.ejecucion).toMatchObject({ lastData: 'jun 2026', checked: '19 oct 2026', sectionLabel: 'Finanzas públicas' });
        expect(rows['ied-pais']).toMatchObject({ lastData: '2025', checked: '18 oct 2026' });
        expect(rows.weo).toMatchObject({ lastData: 'oct 2026', checked: '19 oct 2026' });
    });

    it('lee las fuentes de EE.UU.', () => {
        expect(rows.tesoro).toMatchObject({ lastData: '16 oct 2026', checked: '19 oct 2026', sectionLabel: 'Tasas y mercados' });
        expect(rows.fed).toMatchObject({ lastData: null, checked: null });
    });

    it('deja vacío lo que falta, sin inventar fechas', () => {
        expect(rows.ipom).toMatchObject({ lastData: 'sep 2026', checked: null });
        expect(rows.tcr.lastData).toBeNull();
        const empty = rowsById(buildSourceGroups(null, new Date(2026, 9, 19)));
        expect(empty.imacec).toMatchObject({ lastData: null, checked: null });
        expect(empty.ejecucion).toMatchObject({ lastData: null, checked: null });
    });

    it('marca como atrasada una fuente con más de 3 días sin revisarse', () => {
        const late = rowsById(buildSourceGroups(FUENTES, new Date(2026, 9, 22)));
        expect(late['ied-pais'].stale).toBe(true); // revisada el 18 oct: 4 días
        expect(late.imacec.stale).toBe(false); // revisada el 19 oct: 3 días
        expect(late.ipom.stale).toBe(false); // sin fecha: no se marca
        const sinUmbral = rowsById(buildSourceGroups({ ...FUENTES, maximo_dias_sin_revisar: null }, new Date(2026, 9, 22)));
        expect(sinUmbral['ied-pais'].stale).toBe(false); // sin el umbral no se marca nada
    });
});

describe('daysSince', () => {
    it('cuenta días completos, con o sin hora', () => {
        expect(daysSince('2026-10-19 04:22:24', new Date(2026, 9, 22, 23, 0))).toBe(3);
        expect(daysSince('2026-12-31', new Date(2027, 0, 1))).toBe(1);
        expect(daysSince(null)).toBeNull();
    });
});
