import { curveStepAfter } from 'd3-shape';
import Plot from '../../shared/charts/Plot';
import { LineMark, RuleMark, Tip } from '../../shared/charts/marks';
import { niceTicks, periodTicks } from '../../shared/charts/scales';
import { formatNumber } from '../../shared/utils/format';
import { buildSparklinePaths } from '../../shared/utils/sparkline';
import { COUNTRY_COLOR, formatDay, formatMonthTick, formatPoints, formatRate } from './mercadosFormat';
import { TENOR_YEARS } from './mercadosView';

const oneDecimal = (value) => formatNumber(value, 1);
const yearOf = (date) => date.slice(0, 4);
const twoMonthsOf = (date) => `${yearOf(date)}-${Math.floor((Number(date.slice(5, 7)) - 1) / 2)}`;

// Lo común a los dos gráficos: una línea por país (o diferencial) y el tooltip con el valor de cada una.
const LinesPlot = ({ rows, lines, xOf, title, format = formatRate, zero = false, curve, marker, height = 240, ...axes }) => (
    <div className="mk-chart" style={{ height }}>
        <Plot
            label={`Gráfico de ${lines.map((line) => line.label).join(' y ')}. Usa las flechas izquierda y derecha para recorrerlo.`}
            yTicks={niceTicks(rows.flatMap((row) => lines.map((line) => row[line.key])), { zero })}
            formatY={oneDecimal}
            targets={rows.map((row, index) => ({ x: xOf(row, index) }))}
            dots={(index) => lines.map((line) => ({ y: rows[index][line.key], color: line.color }))}
            tooltip={(index) => (
                <Tip
                    title={title(rows[index])}
                    rows={lines.filter((line) => Number.isFinite(rows[index][line.key]))
                        .map((line) => ({ label: line.label, swatch: line.color, value: format(rows[index][line.key]) }))}
                />
            )}
            {...axes}
        >
            {({ x, y, width }) => (
                <>
                    {zero ? <RuleMark y={y(0)} width={width} /> : null}
                    {lines.map((line) => {
                        const points = rows.map((row, index) => [x(xOf(row, index)), row[line.key]])
                            .filter(([, value]) => Number.isFinite(value))
                            .map(([left, value]) => [left, y(value)]);
                        return (
                            <g key={line.key} className="plot-draw">
                                <LineMark points={points} curve={curve} stroke={line.color} />
                                {marker ? points.map(([cx, cy]) => <circle key={cx} className="plot-dot" cx={cx} cy={cy} r={4} fill={line.color} />) : null}
                            </g>
                        );
                    })}
                </>
            )}
        </Plot>
    </div>
);

// Líneas en el tiempo (semanales). lines: [{ key, label, color }]; unit: 'pct' o 'pp' (puntos).
export const TimeChart = ({ rows, lines, unit = 'pct', zero = false, step = false, height }) => {
    if (!rows.length) return null;
    const byYear = Number(yearOf(rows[rows.length - 1].date)) - Number(yearOf(rows[0].date)) >= 2;
    return (
        <LinesPlot
            rows={rows}
            lines={lines}
            xOf={(_, index) => index}
            xDomain={[0, rows.length - 1]}
            xTicks={byYear ? periodTicks(rows, yearOf, yearOf) : periodTicks(rows, twoMonthsOf, formatMonthTick)}
            title={(row) => `Semana del ${formatDay(row.date)}`}
            format={unit === 'pp' ? formatPoints : formatRate}
            zero={zero}
            curve={step ? curveStepAfter : undefined}
            height={height}
        />
    );
};

const TENORS = Object.values(TENOR_YEARS).sort((a, b) => a - b);
const COUNTRIES = [{ key: 'chile', label: 'Chile', color: COUNTRY_COLOR.chile }, { key: 'us', label: 'EE.UU.', color: COUNTRY_COLOR.us }];
const tenorLabel = (years) => (years === 0 ? 'Política' : `${years} ${years === 1 ? 'año' : 'años'}`);

// Curvas del día: el eje es el plazo (en raíz cuadrada, para que 1 a 3 años no queden apretados).
// Cada país une solo los plazos que publica; los que no tiene quedan sin punto.
export const CurveChart = ({ curves }) => (
    <LinesPlot
        rows={TENORS.map((years) => ({
            years,
            chile: curves.chile.find((point) => point.years === years)?.value,
            us: curves.us.find((point) => point.years === years)?.value
        }))}
        lines={COUNTRIES}
        xOf={(row) => Math.sqrt(row.years)}
        xDomain={[0, Math.sqrt(10)]}
        xTicks={TENORS.map((years) => ({ at: Math.sqrt(years), label: years === 0 ? 'Política' : `${years}a` }))}
        title={(row) => tenorLabel(row.years)}
        marker
    />
);

// Minigráfico de las tarjetas de mercados (últimos dos años).
export const Sparkline = ({ points }) => {
    if (points.length < 2) return null;
    const { linePath } = buildSparklinePaths(points.map((point) => point.value), 200, 40);
    return (
        <svg className="mk-spark" viewBox="0 -2 200 44" preserveAspectRatio="none" aria-hidden="true">
            <path d={linePath} />
        </svg>
    );
};
