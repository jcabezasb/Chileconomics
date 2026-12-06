import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { INDICATORS } from './indicators';

const goldFile = (id) => new URL(`../../../public/data/gold/indicadores/${id}.json`, import.meta.url);

// Contrato con python/construir_gold.py: cada indicador que usa el sitio existe y trae datos.
describe('indicadores de gold', () => {
    const ids = [
        INDICATORS.inflacion, INDICATORS.inflacionSubyacente, INDICATORS.inflacionVolatil,
        INDICATORS.imacecVar12m, INDICATORS.pibPerCapita, INDICATORS.pibPerCapitaRegion('RM')
    ];

    it.each(ids)('%s tiene datos con fecha y valor', (id) => {
        const payload = JSON.parse(fs.readFileSync(goldFile(id), 'utf8'));
        expect(payload.id).toBe(id);
        expect(payload.datos.length).toBeGreaterThan(0);
        const last = payload.datos[payload.datos.length - 1];
        expect(last.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(Number.isFinite(last.value)).toBe(true);
    });
});
