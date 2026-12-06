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

// Ids de los indicadores que usa el sitio (los define python/construir_gold.py).
export const INDICATORS = {
    inflacion: 'inflacion',
    inflacionSubyacente: 'inflacion_subyacente',
    inflacionVolatil: 'inflacion_volatil',
    imacecVar12m: 'imacec_var12m',
    pibPerCapita: 'pib_per_capita',
    pibPerCapitaRegion: (regionId) => `pib_per_capita_${regionId}`
};
