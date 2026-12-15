// Indicadores calculados en la capa gold del lago de datos (python/construir_gold.py):
// public/data/gold/indicadores/<id>.json. El sitio los lee ya calculados, así la inflación o el PIB
// per cápita salen de un solo lugar, el mismo que usará el chatbot.
import { cleanSeries, goldLoader } from './loadGold';

const loaders = new Map();

// Serie [{date, value}] del indicador, o [] si no está (estado vacío, nunca datos de relleno).
export const loadIndicator = (id) => {
    if (!loaders.has(id)) {
        loaders.set(id, goldLoader(`indicadores/${id}.json`, (payload) => cleanSeries(payload?.datos), []));
    }
    return loaders.get(id)();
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
    pibCrecimiento: 'pib_crecimiento',
    pibPerCapita: 'pib_per_capita',
    pibPerCapitaRegion: (regionId) => `pib_per_capita_${regionId}`,
    // Variación % en 12 meses de una serie (clave del Banco Central o de EE.UU.), por fecha.
    var12m: (seriesKey) => `${seriesKey}_var12m`,
    // Composición del PIB (nominal): inversión total (FBKF + existencias), gasto de gobierno y el peso de
    // cada componente en el PIB.
    inversionTotal: 'inversion_total',
    gastoGobierno: 'gasto_gobierno',
    pesoPib: (componentKey) => `peso_pib_${componentKey}`,
    // Empleo del país como suma de las 16 regiones (miles de personas y %).
    fuerzaDeTrabajoRegiones: 'fuerza_de_trabajo_regiones',
    ocupadosRegiones: 'ocupados_regiones',
    desempleoRegiones: 'desempleo_regiones',
    // Tasas: bono en pesos de Chile − bono del Tesoro de EE.UU. al mismo plazo.
    rateSpread: (tenor) => `diferencial_tasas_${tenor}`,
    // Compensación inflacionaria: tasa nominal − tasa real al mismo plazo.
    breakevenChile: (tenor) => `compensacion_inflacion_chile_${tenor}`,
    breakevenUs: (tenor) => `compensacion_inflacion_eeuu_${tenor}`
};
