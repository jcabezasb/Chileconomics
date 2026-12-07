// public/data/gold/pib_per_capita.json -> forma que usan las fichas de Regiones. Los valores (año móvil,
// variación real, puesto y veces el promedio) vienen calculados de gold; aquí solo se renombran.
const toRow = (entry) => ({
    regionId: entry.region,
    date: entry.fecha,
    value: entry.valor,
    growth: entry.crecimiento,
    rank: entry.puesto,
    ratio: entry.veces_promedio
});

export const EMPTY_PER_CAPITA = { national: null, ranking: { rows: [], average: null, byId: {} } };

export const perCapitaFromGold = (payload) => {
    if (!payload) return EMPTY_PER_CAPITA;
    const rows = (payload.regiones?.filas || []).map(toRow).sort((a, b) => a.rank - b.rank);
    const national = payload.nacional
        ? { date: payload.nacional.fecha, value: payload.nacional.valor, growth: payload.nacional.crecimiento }
        : null;
    return {
        national,
        ranking: {
            rows,
            average: payload.regiones?.promedio ?? null,
            byId: Object.fromEntries(rows.map((row) => [row.regionId, row]))
        }
    };
};

// Valor de una serie [{date, value}] en una fecha (null si no está).
export const valueAt = (series, date) => (series || []).find((entry) => entry.date === date)?.value ?? null;
