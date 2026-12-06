export const getTrendFromHistory = (history, fallback = 'up') => {
    if (!history || history.length < 2) return fallback;
    const first = history[0];
    const last = history[history.length - 1];
    if (first === null || last === null) return fallback;
    if (Number.isNaN(first) || Number.isNaN(last)) return fallback;
    return last >= first ? 'up' : 'down';
};

export const normalizeSeries = (series) => (
    (series || [])
        .filter(entry => entry && entry.value !== null && entry.value !== undefined)
        .map(entry => ({ ...entry, value: Number(entry.value) }))
        .filter(entry => !Number.isNaN(entry.value))
);

const getQuarterFromDate = (dateStr) => {
    if (!dateStr || dateStr.length < 7) return null;
    const month = Number(dateStr.slice(5, 7));
    if (month <= 3) return 'Q1';
    if (month <= 6) return 'Q2';
    if (month <= 9) return 'Q3';
    return 'Q4';
};

export const buildPeriods = (series) => {
    const valid = normalizeSeries(series);
    return valid
        .map(entry => {
            const year = entry.date ? entry.date.slice(0, 4) : '';
            const quarter = getQuarterFromDate(entry.date);
            return year && quarter ? { date: entry.date, year, quarter } : null;
        })
        .filter(Boolean)
        .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
};
