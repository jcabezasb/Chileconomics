// Contrato entre python/construir_gold.py y el frontend: toda clave que usa el sitio existe en gold y está en el
// paquete de la sección que la muestra (config/paquetes.yaml). Si falla, se renombró o eliminó una serie en Python
// sin actualizar src/data/seriesKeys.js, o falta agregarla al paquete.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { INDICADORES_PORTADA, SERIE_DE_PAGINA } from '../app/linea/series';
import { IED_ITEMS } from '../features/ied/iedGroups';
import { viewKeys } from '../features/regional/useRegionalView';
import { REGION_IDS } from '../shared/constants/regions';
import { expandir } from './gold/compacto';
import { INDICATORS, SERIES, US_SERIES, iedKey, regionalKey } from './seriesKeys';

const GOLD = new URL('../../public/data/gold/', import.meta.url);
const leer = (archivo) => JSON.parse(fs.readFileSync(new URL(archivo, GOLD), 'utf8'));
const faltan = (claves, disponibles) => claves.filter((clave) => !disponibles.includes(clave));

describe('gold/series', () => {
    const disponibles = fs.readdirSync(new URL('series', GOLD)).map((archivo) => archivo.replace('.json', ''));

    it('tiene todas las series e indicadores que usa el sitio', () => {
        const fijas = (claves) => Object.values(claves).filter((clave) => typeof clave === 'string');
        const detalle = ['imacec', 'imacec_bienes', 'imacec_mineria', 'imacec_industria', 'imacec_resto_bienes', 'imacec_comercio',
            'imacec_servicios', 'imacec_no_minero', 'dolar', 'cobre', 'tc_cny', 'tc_eur', 'tc_ars', 'tc_jpy', 'tcr', 'tcr_5'
        ].map(INDICATORS.var12m);
        expect(faltan([...fijas(SERIES), ...fijas(US_SERIES), ...fijas(INDICATORS), ...detalle], disponibles)).toEqual([]);
    });
});

describe('gold/paquetes', () => {
    const CHILE = [SERIES.bcp2, SERIES.bcp5, SERIES.bcp10, SERIES.bcu5, SERIES.bcu10];
    const MERCADOS = [SERIES.dolar, SERIES.cobre, SERIES.wti, US_SERIES.dollarIndex, US_SERIES.vix];
    const GASTO = [SERIES.consumo, INDICATORS.inversionTotal, INDICATORS.gastoGobierno, SERIES.exportaciones, SERIES.importaciones];
    const PAQUETES = {
        linea: [...INDICADORES_PORTADA, ...Object.values(SERIE_DE_PAGINA)].map((serie) => serie.clave),
        indicadores: [SERIES.imacec, INDICATORS.imacecVar12m, INDICATORS.inflacion, SERIES.dolar, SERIES.cobre, SERIES.desempleo],
        mercados: [
            SERIES.tpm, ...CHILE, US_SERIES.effr, US_SERIES.fedLow, US_SERIES.fedHigh, ...[1, 2, 3, 5, 10].map(US_SERIES.treasury),
            ...[2, 5, 10].map(INDICATORS.rateSpread),
            ...[5, 10].flatMap((t) => [US_SERIES.tips(t), INDICATORS.breakevenChile(t), INDICATORS.breakevenUs(t)]),
            ...MERCADOS.flatMap((clave) => [clave, INDICATORS.var12m(clave)])
        ],
        proyecciones: [SERIES.pibReal, `eee_pib_${new Date().getFullYear()}`],
        regiones: Object.values(viewKeys(null)),
        ied: [iedKey.total, ...IED_ITEMS.map((item) => iedKey.group(item.id))],
        pib: [SERIES.pibNominal, INDICATORS.var12m(SERIES.pibNominal),
            ...GASTO.flatMap((clave) => [clave, INDICATORS.var12m(clave), INDICATORS.pesoPib(clave)])],
        ...Object.fromEntries(REGION_IDS.map((id) => [`region_${id}`, [...Object.values(viewKeys(id)), regionalKey.pibActivity(id, 'bienes')]]))
    };

    it.each(Object.entries(PAQUETES))('%s trae las series de su sección, ordenadas y con datos', (nombre, claves) => {
        const paquete = leer(`paquetes/${nombre}.json`);
        expect(faltan(claves, Object.keys(paquete))).toEqual([]);
        Object.entries(paquete).forEach(([clave, serie]) => {
            const fechas = expandir(serie).map((punto) => punto.date);
            expect(fechas.length, clave).toBeGreaterThan(0);
            expect([...fechas].sort(), clave).toEqual(fechas);
            expect(fechas.every((fecha) => /^\d{4}-\d{2}-\d{2}$/.test(fecha)), clave).toBe(true);
        });
    });
});

// public/data/gold/proyecciones.json (python/import_proyecciones.py): ediciones del IPoM y del FMI.
const projections = leer('proyecciones.json');

describe('proyecciones.json', () => {
    it.each(['ipom', 'weo'])('%s trae ediciones ordenadas con fecha, nombre y valores por año', (key) => {
        const vintages = projections[key]?.vintages || [];
        expect(vintages.length).toBeGreaterThan(0);
        const dates = vintages.map((vintage) => vintage.date);
        expect([...dates].sort()).toEqual(dates);
        vintages.forEach((vintage) => {
            expect(vintage.date).toMatch(/^\d{4}-\d{2}-01$/);
            expect(vintage.label).toBeTruthy();
            Object.entries(vintage.values).forEach(([year, value]) => {
                expect(year).toMatch(/^\d{4}$/);
                const numbers = key === 'ipom' ? value : [value];
                expect(numbers.every(Number.isFinite), `${vintage.label} ${year}`).toBe(true);
            });
        });
    });
});
