// Preguntas reales y lo que el asistente reúne antes de llamar al modelo: de qué indicador y de qué fechas. Usa las palabras
// publicadas (gold expedientes.json) con series de ejemplo, así no depende de los datos del día.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { crearFuente } from './datos';
import { armarExpediente } from './expediente';
import { sumarMeses } from './periodo';

const { indicadores, otros_paises: otrosPaises } = JSON.parse(readFileSync('public/data/gold/expedientes.json', 'utf8'));
const FRECUENCIAS = { inflacion: 'M', imacec_var12m: 'M', desempleo: 'M', pib_crecimiento: 'T', balance_fiscal_pib: 'A' };
const PASO = { M: 1, T: 3, A: 12 };

// Gold de ejemplo en un día: diarias hasta ayer, y las demás hasta el último dato que habría ese día.
const fuenteDe = ({ hoy, M, T, A }) => {
    const ultimos = { M, T, A };
    const meses = (desde, hasta) => (Number(hasta.slice(0, 4)) - Number(desde.slice(0, 4))) * 12 + Number(hasta.slice(5, 7)) - Number(desde.slice(5, 7));
    const series = {};
    const catalogo = Object.keys(indicadores).map((clave) => {
        const frecuencia = FRECUENCIAS[clave] || 'D';
        const largo = frecuencia === 'D' ? (Date.parse(hoy) - Date.parse('2015-01-01')) / 86400000 : meses('2005-01-01', ultimos[frecuencia]) / PASO[frecuencia] + 1;
        series[`series/${clave}.json`] = { desde: frecuencia === 'D' ? '2015-01-01' : '2005-01-01', paso: frecuencia === 'D' ? '1d' : `${PASO[frecuencia]}m`, valores: Array.from({ length: largo }, (_, i) => 2 + (i % 7)) };
        return { id: clave, nombre: clave, unidad: '%', frecuencia, tipo_variacion: 'diferencia' };
    });
    const gold = {
        ...series,
        'catalogo.json': { indicadores: catalogo, series: [
            { clave: 'pob_total', tipo: 'serie', nombre: 'Población', unidad: 'personas', frecuencia: 'A', tipo_variacion: 'porcentual' },
            { clave: 'labor_des_reg_V', tipo: 'serie', nombre: 'Tasa de desempleo, Valparaíso', unidad: '%', frecuencia: 'M', tipo_variacion: 'diferencia' },
            { clave: 'pib_reg_V_var12m', tipo: 'serie', nombre: 'PIB, Valparaíso', unidad: '%', frecuencia: 'T', tipo_variacion: 'diferencia' }] },
        'series/pob_total.json': { desde: '2010-01-01', paso: '12m', valores: Array.from({ length: 40 }, (_, i) => 17 + i / 10) },
        'series/labor_des_reg_V.json': { desde: '2020-01-01', paso: '1m', valores: [8, 9] },
        'series/pib_reg_V_var12m.json': { desde: '2020-01-01', paso: '3m', valores: [1, 2] },
        'proyecciones.json': { ipom: { vintages: [{ date: '2026-12-16', label: 'IPoM', values: { 2026: [0, 1], 2027: [1, 2], 2028: [2, 3] } }] } },
        'semaforo.json': { nota: '', items: [] },
        'expedientes.json': { otros_paises: otrosPaises, indicadores: Object.fromEntries(Object.entries(indicadores).map(([k, e]) => [k, { ...e, partes: {}, acompanan: [], anios: {} }])) },
        'biblioteca.json': { documentos: [] }
    };
    return crearFuente((nombre) => gold[nombre] ?? null);
};

// "dolar 2024-12-31 2025-12-31", "proyecciones_crecimiento 2027" o null si lo decide el modelo.
const reunir = (dia) => {
    const fuente = fuenteDe(dia);
    return (...preguntas) => {
        const expediente = armarExpediente(preguntas.map((content) => ({ role: 'user', content })), fuente, dia.hoy);
        return expediente?.consultas.map(({ herramienta, entrada }) => [herramienta === 'expediente' ? [] : herramienta, Object.values(entrada)].flat(2).join(' ')).join(' + ') ?? null;
    };
};
const FIN_DE_2026 = { hoy: '2026-12-30', M: '2026-11-01', T: '2026-07-01', A: '2025-01-01' };
const INICIO_DE_2027 = { hoy: '2027-01-02', M: '2026-11-01', T: '2026-07-01', A: '2025-01-01' };
const JULIO_DE_2027 = { hoy: '2027-07-15', M: '2027-05-01', T: '2027-01-01', A: '2026-01-01' };

describe('preguntas del 30 de diciembre de 2026', () => {
    const que = reunir(FIN_DE_2026);

    it.each([
        ['¿Cómo va la inflación?', 'inflacion'],
        ['¿Por qué suben los precios?', 'inflacion'],
        ['¿Por qué subieron los precios de los alimentos?', 'inflacion'],
        ['¿Cómo está la economía de Chile?', 'imacec_var12m'],
        ['¿Por qué cayó el Imacec?', 'imacec_var12m'],
        ['crecimiento del PIB', 'imacec_var12m + pib_crecimiento'],
        ['¿Cuál es el PIB de Chile?', 'pib_crecimiento'],
        ['¿Cómo está el desempleo?', 'desempleo'],
        ['¿A cuánto está el dólar hoy?', 'dolar'],
        ['¿Cuál es el tipo de cambio hoy?', 'dolar'],
        ['¿En cuánto está la tasa de interés?', 'tpm'],
        ['¿Cómo está el déficit fiscal?', 'balance_fiscal_pib'],
        ['balance fiscal como % del PIB', 'balance_fiscal_pib'],
        ['precios del cobre', 'cobre'],
        ['¿Cómo afecta China al precio del cobre?', 'cobre'],
        ['¿Por qué subió el petróleo?', 'petroleo_wti'],
        ['¿Cuánta gente vive en Chile?', 'ultimo_dato pob_total'],
        ['¿Qué región tiene más desempleo?', 'comparar_regiones desempleo'],
        ['¿Qué región creció más este año?', 'comparar_regiones crecimiento_pib'],
        ['¿Cómo está el semáforo?', 'semaforo']
    ])('%s -> %s', (pregunta, esperado) => {
        expect(que(pregunta)).toBe(esperado);
    });

    it.each([
        '¿Cuál es la inflación de Argentina?', '¿Cuál es el PIB de Perú?', 'desempleo en Estados Unidos', 'inflación en EE.UU.', 'economía de China',
        '¿Qué hizo la Fed con la tasa de interés?', 'inflación mundial', 'población de Argentina', '¿Cuánto crecerá Perú el próximo año?',
        'déficit de cuenta corriente', 'déficit comercial', 'tasa de interés hipotecaria', 'PIB per cápita de Chile', '¿Cuánto creció el consumo?',
        '¿Cuánto creció la inversión el año pasado?', 'deuda como porcentaje del PIB', 'desempleo juvenil', 'desempleo de las mujeres', 'inflación subyacente',
        'tipo de cambio real', '¿Cuánto crecerá la inflación?', '¿Cuánto crecerá el consumo?'
    ])('de otro país o de otro dato, decide el modelo: %s', (pregunta) => {
        expect(que(pregunta)).toBeNull();
    });

    it('una repregunta por otro país u otro dato no sigue con el indicador anterior', () => {
        expect(que('¿Cómo va la inflación?', '¿y en 2021?')).toBe('inflacion 2020-12-01 2021-12-01');
        expect(que('¿Cómo va la inflación?', '¿y en Argentina?')).toBeNull();
        expect(que('¿Cuál es la inflación de Argentina?', '¿y en 2021?')).toBeNull();
        expect(que('¿Cómo está el déficit fiscal?', '¿y el déficit comercial?')).toBeNull();
    });

    it.each([
        ['¿Cuánto subió el dólar el año pasado?', 'dolar 2024-12-31 2025-12-31'],
        ['¿Cuánto ha subido el dólar este año?', 'dolar 2025-12-31 2026-12-29'],
        ['¿Cuánto subió el dólar desde el año pasado?', 'dolar 2025-01-01 2026-12-29'],
        ['¿El dólar está más caro que el año pasado?', 'dolar'],
        ['¿Cuánto subió el dólar entre 2019 y hoy?', 'dolar 2019-01-01 2026-12-29'],
        ['dólar de 2019 a la fecha', 'dolar 2019-01-01 2026-12-29'],
        ['¿Por qué subió el dólar en marzo?', 'dolar 2026-02-28 2026-03-31'],
        ['dólar desde marzo', 'dolar 2026-03-01 2026-12-29'],
        ['dólar entre octubre y marzo', 'dolar 2025-10-01 2026-03-31'],
        ['dólar en marzo del año pasado', 'dolar 2025-02-28 2025-03-31'],
        ['dólar hace 5 años', 'dolar 2021-12-29 2026-12-29'],
        ['¿Cómo ha cambiado el dólar en los últimos meses?', 'dolar'],
        ['¿Cuánto subió el dólar el mes pasado?', 'dolar 2026-10-31 2026-11-30'],
        ['inflación en noviembre', 'inflacion 2025-11-01 2026-11-01'],
        ['¿Cuál fue la inflación en 2022?', 'inflacion 2021-12-01 2022-12-01'],
        ['inflación en agosto de 2022', 'inflacion 2021-08-01 2022-08-01'],
        ['inflación en la década de 2010', 'inflacion 2010-01-01 2019-12-01'],
        ['inflación entre los años 2010 y 2020', 'inflacion 2010-01-01 2020-12-01'],
        ['inflación en el primer semestre de 2022', 'inflacion 2021-12-01 2022-06-01'],
        ['PIB 1T 2023', 'pib_crecimiento 2022-01-01 2023-01-01'],
        ['PIB del último trimestre de 2022', 'pib_crecimiento 2021-10-01 2022-10-01'],
        ['¿Cuánto crecerá Chile este año?', 'proyecciones_crecimiento 2026'],
        ['¿Cuánto crecerá Chile el próximo año?', 'proyecciones_crecimiento 2027'],
        ['¿Cuánto crecerá Chile?', 'proyecciones_crecimiento 2027'],
        ['proyección de crecimiento 2028', 'proyecciones_crecimiento 2028']
    ])('%s -> %s', (pregunta, esperado) => {
        expect(que(pregunta)).toBe(esperado);
    });

    it.each([
        'inflación hasta 2019', 'dólar antes de 2020', '¿Por qué subió el dólar ayer?', '¿Por qué subió tanto el dólar hoy?', 'dólar esta semana',
        '¿A cuánto estaba el dólar el 11 de marzo de 2022?', 'dólar 11/03/2022', 'dólar 2022-03-11', '¿Cuánto subió la inflación desde la pandemia?',
        '¿Cómo ha evolucionado la inflación en los últimos años?', '¿Cuándo fue la inflación más alta?', '¿Cuánto estará el dólar el próximo año?',
        'inflación a principios de 2022', 'inflación en los últimos 3 meses de 2022', 'inflación en diciembre', 'inflación en 2050', 'balance fiscal en marzo de 2022',
        'desempleo en Valparaíso el año pasado', 'proyección del PIB 2027 y 2028', '¿Cuánto crecerá Chile en los próximos años?', '¿Cuánto crecerá Chile este año y el próximo?'
    ])('un tiempo que no se entiende o sin datos lo busca el modelo: %s', (pregunta) => {
        expect(que(pregunta)).toBeNull();
    });
});

describe('las mismas preguntas en otras fechas', () => {
    it.each([
        ['¿Cuánto subió el dólar el año pasado?', 'dolar 2025-12-31 2026-12-31'],
        ['¿Cuál fue la inflación el año pasado?', 'inflacion 2025-12-01 2026-11-01'],
        ['¿Cuál fue la inflación en 2026?', 'inflacion 2025-12-01 2026-11-01'],
        ['¿Cuánto subió el dólar en diciembre?', 'dolar 2026-11-30 2026-12-31'],
        ['¿Cómo va la inflación?', 'inflacion'],
        ['inflación este año', null], ['inflación en 2027', null], ['inflación en diciembre', null],
        ['¿Cuánto crecerá Chile este año?', 'proyecciones_crecimiento 2027'],
        ['¿Cuánto crecerá Chile el próximo año?', 'proyecciones_crecimiento 2028']
    ])('2 de enero de 2027: %s -> %s', (pregunta, esperado) => {
        expect(reunir(INICIO_DE_2027)(pregunta)).toBe(esperado);
    });

    it.each([
        ['¿Cuánto subió el dólar el año pasado?', 'dolar 2025-12-31 2026-12-31'],
        ['inflación en 2027', 'inflacion 2026-12-01 2027-05-01'],
        ['inflación este año', 'inflacion 2026-12-01 2027-05-01'],
        ['dólar en diciembre', 'dolar 2026-11-30 2026-12-31'],
        ['inflación en julio', null],
        ['¿Cuánto crecerá Chile este año?', 'proyecciones_crecimiento 2027'],
        ['¿Cuánto crecerá Chile el próximo año?', 'proyecciones_crecimiento 2028']
    ])('15 de julio de 2027: %s -> %s', (pregunta, esperado) => {
        expect(reunir(JULIO_DE_2027)(pregunta)).toBe(esperado);
    });
});

it('sumarMeses cruza el año en los dos sentidos', () => {
    expect([sumarMeses('2027-01-02', -1), sumarMeses('2026-12-31', 1)]).toEqual(['2026-12-02', '2027-01-31']);
});
