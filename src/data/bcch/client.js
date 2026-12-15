// Series del Banco Central: public/data/gold/bcch_series.json (lo genera python/sync_bcch_data.py).
// En producción no hay llamadas a la API del Banco Central: todo sale de este JSON estático.
import { cleanSeries, goldLoader } from '../gold/loadGold';

export { cleanSeries };

const normalizePayload = (payload) => {
    const series = {};
    Object.entries(payload?.series || {}).forEach(([key, entry]) => {
        series[key] = cleanSeries(Array.isArray(entry) ? entry : entry?.data);
    });
    return { lastUpdate: payload?.last_update || null, series };
};

// { lastUpdate, series: { clave: [{ date, value }] } }; sin series si el archivo no se pudo cargar.
export const loadBcchData = goldLoader('bcch_series.json', normalizePayload, { lastUpdate: null, series: {} });

// Serie por clave (ver seriesKeys.js). Devuelve [] si no existe.
export const getSeries = async (key) => {
    const data = await loadBcchData();
    return data.series[key] || [];
};

export const getSeriesMap = async (keysByName) => {
    const data = await loadBcchData();
    return Object.fromEntries(
        Object.entries(keysByName).map(([name, key]) => [name, data.series[key] || []])
    );
};
