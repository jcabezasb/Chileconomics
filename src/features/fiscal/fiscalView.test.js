import { describe, expect, it } from 'vitest';
import { avisoSinPib, buildHistory, buildTreeView, monthlyRows, nodeStats, periodoInicial, prepareFiscalData, treeCsv } from './fiscalView';
import { formatNumber } from '../../shared/utils/format';
import { formatPct, formatPesos } from './fiscalFormat';

// Dos años: 2025 completo y 2026 hasta junio. Cada mes: ingresos 10, gastos 12 (tributarios 8 + otros 2).
// Los totales por período, el % del PIB y la variación real vienen de gold (python/calculos.py).
const months = (count, value) => Array.from({ length: count }, () => value);
const stat = (value, pctPib = null, realChange = null) => ({ value, pct_pib: pctPib, real_change: realChange });
const payload = {
    start: '2025-01',
    last_period: '2026-06',
    tree: [
        { id: 'ingresos', label: 'Ingresos', children: [{ id: 'tributarios', label: 'Tributarios' }, { id: 'otros', label: 'Otros' }] },
        { id: 'gastos', label: 'Gastos' }
    ],
    series: {
        ingresos: months(18, 10),
        tributarios: months(18, 8),
        otros: months(18, 2),
        gastos: [...months(12, 12), ...months(6, 15)],
        balance: [...months(12, -2), ...months(6, 1)]
    },
    periods: [
        { id: '2026-ytd', year: 2026, months: 6, partial: true },
        { id: '2025', year: 2025, months: 12, partial: false }
    ],
    stats: {
        ingresos: { '2025': stat(120, 3), '2026-ytd': stat(60) },
        tributarios: { '2025': stat(96, 2.4), '2026-ytd': stat(48) },
        otros: { '2025': stat(24, 0.6), '2026-ytd': stat(12) },
        gastos: { '2025': stat(144, 3.6), '2026-ytd': stat(90, null, 13.6) }
    }
};
const data = prepareFiscalData(payload);

describe('fiscalView', () => {
    it('arma los textos del año en curso acumulado y de los años cerrados', () => {
        expect(data.periods.map((period) => period.id)).toEqual(['2026-ytd', '2025']);
        expect(data.periods[0]).toMatchObject({ year: 2026, months: 6, partial: true, label: '2026 (ene–jun)', short: 'ene–jun 2026' });
        expect(data.periods[1]).toMatchObject({ label: '2025', short: '2025' });
    });

    it('lee de gold el monto, el % del PIB y la variación real', () => {
        expect(nodeStats(data, 'gastos', data.periods[0])).toEqual({ value: 90, pctPib: null, realChange: 13.6 });
        // Una partida sin estadísticas queda vacía, sin inventar valores.
        expect(nodeStats(data, 'balance', data.periods[1])).toEqual({ value: null, pctPib: null, realChange: null });
    });

    it('arma el árbol con el peso de cada partida en su rama', () => {
        const [ingresos] = buildTreeView(data, data.periods[1]);
        expect(ingresos.share).toBe(100);
        expect(ingresos.children.map((child) => child.share)).toEqual([80, 20]);
        expect(ingresos.children[0].depth).toBe(1);
        const csv = treeCsv(buildTreeView(data, data.periods[1]), formatNumber).split('\n');
        expect(csv[0]).toBe('partida;monto_millones_pesos;porcentaje_pib;variacion_real_pct');
        expect(csv[1]).toBe('Ingresos;120;3,00;');
        expect(csv[2]).toBe('  Tributarios;96;2,40;');
    });

    it('arma la historia anual y la serie mensual', () => {
        const history = buildHistory(data, 'gastos', data.periods);
        expect(history.map((entry) => entry.label)).toEqual(['2025', '2026*']);
        expect(history[1].value).toBe(90);
        expect(monthlyRows(data, 'gastos')[12]).toEqual({ date: '2026-01-01', value: 15 });
    });

    it('abre en el último período con PIB y explica por qué falta el del más nuevo', () => {
        // La DIPRES publica semanas antes que el Banco Central: 2026 (ene–jun) aún no tiene PIB.
        expect(periodoInicial(data).id).toBe('2025');
        expect(avisoSinPib(data)).toBe('ene–jun 2026 aún no tiene % del PIB: el Banco Central todavía no publica el PIB del segundo trimestre.');

        const conPib = prepareFiscalData({
            ...payload,
            stats: { ...payload.stats, ingresos: { '2025': stat(120, 3), '2026-ytd': stat(60, 3.1) } }
        });
        expect(periodoInicial(conPib).id).toBe('2026-ytd');
        expect(avisoSinPib(conPib)).toBeNull();
    });

    it('formatea montos en millones con la unidad adecuada', () => {
        expect(formatPesos(72581123)).toBe('$72,6 billones');
        expect(formatPesos(895536)).toBe('$896 mil millones');
        expect(formatPesos(-1880)).toBe('−$1,9 mil millones');
        expect(formatPesos(450)).toBe('$450 millones');
        expect(formatPesos(null)).toBe('--');
        expect(formatPct(-1.43)).toBe('−1,4%');
        expect(formatPct(-0.01)).toBe('0,0%');
    });
});
