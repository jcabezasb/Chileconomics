// Mercados de EE.UU.: public/data/gold/mercados_eeuu.json (lo genera python/import_mercados_eeuu.py): tasas y
// precios de mercado de EE.UU., con el mismo formato de series que bcch_series.json.
import { cleanSeries, goldLoader } from '../gold/loadGold';

// Claves de las series dentro del JSON (las mismas que escribe el importador).
export const US_SERIES = {
    treasury: (tenor) => `ust_${tenor}`,
    tips: (tenor) => `tips_${tenor}`,
    effr: 'effr',
    fedLow: 'fed_low',
    fedHigh: 'fed_high',
    dollarIndex: 'dolar_global',
    vix: 'vix'
};

// { sources: { treasury | nyfed | fred: { name, url, checked_at, series } }, series: { clave: [{ date, value }] } }
// o null si el archivo no se pudo cargar.
export const loadUsMarkets = goldLoader('mercados_eeuu.json', (payload) => ({
    sources: payload?.sources || {},
    series: Object.fromEntries(Object.entries(payload?.series || {}).map(([key, entry]) => [key, cleanSeries(entry?.data)]))
}));
