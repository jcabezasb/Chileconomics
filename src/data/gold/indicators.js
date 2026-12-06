// Indicadores calculados en la capa gold del lago de datos (python/construir_gold.py):
// public/data/gold/indicadores/<id>.json. El sitio los lee ya calculados, así la inflación o el PIB
// per cápita salen de un solo lugar, el mismo que usará el chatbot.
import { cleanSeries } from '../bcch/client';

const BASE_URL = '/data/gold/indicadores';
const pending = new Map();

// Serie [{date, value}] del indicador, o [] si no está (estado vacío, nunca datos de relleno).
export const loadIndicator = (id) => {
    if (!pending.has(id)) {
        pending.set(id, fetch(`${BASE_URL}/${id}.json`)
            .then((response) => {
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                return response.json();
            })
            .then((payload) => cleanSeries(payload?.datos))
            .catch((error) => {
                console.error(`No se pudo cargar el indicador ${id}:`, error);
                pending.delete(id);
                return [];
            }));
    }
    return pending.get(id);
};

// Varios indicadores a la vez: { nombre: id } -> Promise<{ nombre: serie }>.
export const loadIndicators = (ids) => {
    const entries = Object.entries(ids);
    return Promise.all(entries.map(([, id]) => loadIndicator(id)))
        .then((results) => Object.fromEntries(entries.map(([name], index) => [name, results[index]])));
};

// Ids de los indicadores que usa el sitio (los define python/construir_gold.py).
export const INDICATORS = {
    inflacion: 'inflacion',
    inflacionSubyacente: 'inflacion_subyacente',
    inflacionVolatil: 'inflacion_volatil',
    imacecVar12m: 'imacec_var12m',
    pibPerCapita: 'pib_per_capita',
    pibPerCapitaRegion: (regionId) => `pib_per_capita_${regionId}`,
    // Variación % en 12 meses de una serie (clave del Banco Central o de EE.UU.), por fecha.
    var12m: (seriesKey) => `${seriesKey}_var12m`,
    // Tasas: bono en pesos de Chile − bono del Tesoro de EE.UU. al mismo plazo.
    rateSpread: (tenor) => `diferencial_tasas_${tenor}`,
    // Compensación inflacionaria: tasa nominal − tasa real al mismo plazo.
    breakevenChile: (tenor) => `compensacion_inflacion_chile_${tenor}`,
    breakevenUs: (tenor) => `compensacion_inflacion_eeuu_${tenor}`
};
