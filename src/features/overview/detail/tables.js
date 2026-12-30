// Tablas y CSV de la vista de detalle.

// Props para SeriesTable: una serie (con columnas de variación) o varias en filas compartidas.
export const singleSeriesTable = (series, label, format, options = {}) => ({
    data: series,
    columns: [{ key: 'value', label, format }],
    ...options
});

export const multiSeriesTable = (data, seriesDefs, format, options = {}) => ({
    data,
    columns: seriesDefs.map((def) => ({ key: def.key, label: def.label, color: def.color, format })),
    ...options
});

// Tabla para el CSV (downloadCsv): la fecha y cada serie.
export const csvTable = (data, seriesDefs) => ({
    columnas: ['fecha', ...seriesDefs.map((def) => def.header || def.key)],
    filas: (data || []).map((row) => [row.date, ...seriesDefs.map((def) => row[def.key])])
});
