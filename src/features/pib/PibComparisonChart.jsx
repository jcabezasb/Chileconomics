import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts';
import { colorDeTexto } from '../../shared/utils/chartColors';
import { PIB_COMPONENT_COLORS } from './pibColors';
import { formatPibAxis, pibAxisWidth } from './pibFormat';

// Tooltip del gráfico (fuera del componente para que React no lo cree de nuevo en cada render).
const CustomTooltip = ({ active, payload }) => {
    if (active && payload && payload.length) {
        return (
            <div style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--border)',
                borderRadius: '8px',
                padding: '0.75rem',
                boxShadow: 'var(--shadow-lg)',
                minWidth: '200px'
            }}>
                <p style={{ fontWeight: 700, margin: '0 0 0.5rem 0', color: 'var(--text-primary)' }}>
                    Composición
                </p>
                {payload.map((entry, index) => (
                    <div key={index} style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', fontSize: '0.8rem', whiteSpace: 'nowrap' }}>
                        <span style={{ color: colorDeTexto(entry.color) }}>{entry.name}:</span>
                        <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                            {new Intl.NumberFormat('es-CL', {
                                minimumFractionDigits: 1,
                                maximumFractionDigits: 1
                            }).format(Math.abs(entry.value))} MM CLP
                        </span>
                    </div>
                ))}
            </div>
        );
    }
    return null;
};

const PibComparisonChart = ({ data }) => {
    // data format: { name: 'PIB Structural', total: 51880, consumo: 31000, inversion: 11000, gasto: 7000, export: 16000, import: -13120 }

    const colors = PIB_COMPONENT_COLORS;

    const normalizeEntry = (entry) => {
        const importValue = entry.import < 0 ? entry.import : -Math.abs(entry.import || 0);
        return {
            name: entry.name || '',
            consumo: entry.consumo,
            inversion: entry.inversion,
            gasto: entry.gasto,
            export: entry.export,
            import: importValue
        };
    };

    const chartData = Array.isArray(data)
        ? data.map(normalizeEntry)
        : [normalizeEntry(data)];

    const barSize = chartData.length > 1
        ? Math.max(28, Math.min(70, Math.round(320 / chartData.length)))
        : 120;

    // Ancho del eje según las cifras más grandes (positivas y negativas) de los datos.
    const axisWidth = pibAxisWidth(chartData.flatMap((entry) => [
        (entry.consumo || 0) + (entry.inversion || 0) + (entry.gasto || 0) + (entry.export || 0),
        entry.import || 0
    ]));

    return (
        <div style={{ width: '100%', height: '100%', minHeight: '340px' }}>
            <ResponsiveContainer width="100%" height="100%">
                <BarChart
                    data={chartData}
                    margin={{ top: 20, right: 30, left: 10, bottom: 20 }}
                    maxBarSize={barSize}
                    stackOffset="sign"
                >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" opacity={0.4} />
                    <XAxis
                        dataKey="name"
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: 'var(--text-secondary)', fontSize: 13, fontWeight: 700 }}
                        dy={10}
                    />
                    <YAxis
                        tickFormatter={formatPibAxis}
                        axisLine={false}
                        tickLine={false}
                        width={axisWidth}
                        tickMargin={4}
                        domain={['auto', 'auto']} // Allows negative values to be shown
                        tick={{ fill: 'var(--text-secondary)', fontSize: 11 }}
                    />
                    <Tooltip content={<CustomTooltip />} cursor={{ fill: 'transparent' }} />
                    <ReferenceLine y={0} stroke="var(--text-secondary)" strokeWidth={2} />

                    {/* Components - Recharts stacks positives on top and negatives on bottom automatically */}
                    <Bar dataKey="consumo" stackId="pib" name="Consumo" fill={colors.consumo} stroke={colors.consumo} strokeWidth={0.8} />
                    <Bar dataKey="inversion" stackId="pib" name="Inversión" fill={colors.inversion} stroke={colors.inversion} strokeWidth={0.8} />
                    <Bar dataKey="gasto" stackId="pib" name="Gasto Gob." fill={colors.gasto} stroke={colors.gasto} strokeWidth={0.8} />
                    <Bar dataKey="export" stackId="pib" name="Exportaciones" fill={colors.export} stroke={colors.export} strokeWidth={0.8} />
                    <Bar dataKey="import" stackId="pib" name="Importaciones" fill={colors.import} stroke={colors.import} strokeWidth={0.8} />
                </BarChart>
            </ResponsiveContainer>
        </div>
    );
};

export default PibComparisonChart;
