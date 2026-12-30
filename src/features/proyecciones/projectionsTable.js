import { formatGrowth } from './projectionsView';

// Tabla (y CSV) de lo que muestra el gráfico: por año, o las ediciones que proyectaron el año elegido.
export const projectionsTable = ({ view, rows, revisions, products, editions, targetYear }) => {
    if (view === 'revisiones') {
        const entries = revisions
            .flatMap((entry) => entry.points.map((point) => ({ ...point, product: entry.short })))
            .sort((a, b) => a.date.localeCompare(b.date) || a.product.localeCompare(b.product));
        return {
            title: `Proyecciones de crecimiento para ${targetYear}`,
            subtitle: 'Crecimiento anual del PIB proyectado en cada edición (%).',
            columns: [
                { key: 'label', label: 'Edición' },
                { key: 'product', label: 'Fuente', width: '5rem' },
                { key: 'value', label: 'Proyección', align: 'right', width: '8rem', emphasis: true }
            ],
            rows: entries.map((entry) => ({ id: `${entry.product}-${entry.date}`, label: entry.label, product: entry.product, value: formatGrowth(entry) })),
            csv: {
                columnas: ['fecha', 'fuente', 'edicion', 'minimo', 'maximo'],
                filas: entries.map((entry) => [entry.date, entry.product, entry.label, entry.low, entry.high])
            },
            filename: `proyecciones_pib_${targetYear}.csv`
        };
    }
    return {
        title: 'Crecimiento del PIB: efectivo y proyectado',
        subtitle: `Variación anual (%). Proyecciones: ${products.map((product) => editions[product.id]).join(', ')}.`,
        columns: [
            { key: 'year', label: 'Año', width: '4rem' },
            { key: 'actual', label: 'Efectivo', align: 'right' },
            ...products.map((product) => ({ key: product.id, label: product.short, align: 'right' }))
        ],
        rows: rows.map((row) => ({
            id: row.year,
            year: row.year,
            actual: formatGrowth(row.actual),
            ...Object.fromEntries(products.map((product) => [product.id, formatGrowth(row[`${product.id}Range`])]))
        })),
        csv: {
            columnas: ['anio', 'efectivo', ...products.flatMap((product) => [`${product.id}_min`, `${product.id}_max`])],
            filas: rows.map((row) => [
                row.year,
                row.actual,
                ...products.flatMap((product) => [row[`${product.id}Range`]?.low, row[`${product.id}Range`]?.high])
            ])
        },
        filename: 'proyecciones_pib.csv'
    };
};
