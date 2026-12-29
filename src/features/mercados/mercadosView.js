// Cálculos de presentación de la sección Mercados (funciones puras, probadas en mercadosView.test.js).
// Los diferenciales, la compensación inflacionaria y las variaciones en 12 meses vienen de gold.
// Series como [{ date: 'YYYY-MM-DD', value }] ordenadas por fecha.

export const RANGES = [
    { id: '1', label: '1A' },
    { id: '5', label: '5A' },
    { id: '10', label: '10A' }
];

// Plazos comparables: los que publican ambos países (Chile no tiene bonos a 1 ni 3 años).
export const SPREAD_TENORS = ['2', '5', '10'];
export const REAL_TENORS = ['5', '10'];

// Plazo en años de cada punto de la curva ('policy' es la tasa de política, plazo 0).
export const TENOR_YEARS = { policy: 0, 1: 1, 2: 2, 3: 3, 5: 5, 10: 10 };

export const lastPoint = (series) => (series?.length ? series[series.length - 1] : null);

// Último dato con fecha <= date (o null si no hay).
const pointOn = (series, date) => {
    if (!series?.length || !date) return null;
    for (let i = series.length - 1; i >= 0; i -= 1) {
        if (series[i].date <= date) return series[i];
    }
    return null;
};
export const valueOn = (series, date) => pointOn(series, date)?.value ?? null;

const shiftYears = (date, years) => `${Number(date.slice(0, 4)) - years}${date.slice(4)}`;

// Los últimos `years` años de una serie, contados desde su último dato.
export const lastYears = (series, years) => {
    const last = lastPoint(series);
    if (!last) return [];
    const from = shiftYears(last.date, Number(years));
    return series.filter((point) => point.date >= from);
};

// Lunes de la semana (lunes a domingo) de una fecha.
const mondayOf = (date) => {
    const day = new Date(`${date}T00:00:00Z`);
    day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
    return day.toISOString().slice(0, 10);
};

// Último dato de cada semana: aliviana los gráficos de series diarias.
export const weekly = (series) => (
    Array.from(new Map((series || []).map((point) => [mondayOf(point.date), point])).values())
);

// Variación en 12 meses del último dato, desde la serie ya calculada en gold (var12m). Solo si es del
// mismo día que el último dato de la serie (si no, null: no se muestra una variación de otra fecha).
export const lastChange = (series, var12m) => {
    const last = lastPoint(series);
    const change = lastPoint(var12m);
    return last && change && change.date === last.date ? change.value : null;
};

// Curvas del día: la fecha es la más reciente que tienen ambos países en sus bonos, y cada punto
// toma su último valor hasta esa fecha, con el día al que corresponde. points: { [plazo]: serie }. Plazos sin
// dato quedan fuera.
export const yieldCurves = (chile, us) => {
    const lastOf = (points) => Object.entries(points)
        .filter(([tenor]) => tenor !== 'policy')
        .map(([, series]) => lastPoint(series)?.date)
        .filter(Boolean)
        .sort()
        .pop();
    const date = [lastOf(chile), lastOf(us)].filter(Boolean).sort()[0] || null;
    const curve = (points) => Object.entries(points)
        .map(([tenor, series]) => ({ tenor, years: TENOR_YEARS[tenor], ...pointOn(series, date) }))
        .filter((point) => Number.isFinite(point.value))
        .sort((p, q) => p.years - q.years);
    return { date, chile: date ? curve(chile) : [], us: date ? curve(us) : [] };
};

// Bonos de la curva sin tasa el día de la curva: muestran la última que tuvieron, y hay que decir de cuándo es.
export const staleBonds = (curves) => (
    [['Chile', curves.chile], ['EE.UU.', curves.us]].flatMap(([country, points]) => points
        .filter((point) => point.tenor !== 'policy' && point.date < curves.date)
        .map(({ tenor, date }) => ({ country, tenor, date })))
);

// Filas para un gráfico de varias líneas: { clave: serie } -> [{ date, clave1, clave2 }], semanal y
// dentro del rango. Se juntan por semana, no por día: un feriado en un solo país no parte la fila en dos.
export const chartRows = (seriesByKey, years) => {
    const rows = new Map();
    Object.entries(seriesByKey).forEach(([key, series]) => {
        weekly(lastYears(series, years)).forEach((point) => {
            const week = mondayOf(point.date);
            const row = rows.get(week);
            const date = row?.date > point.date ? row.date : point.date;
            rows.set(week, { ...row, date, [key]: point.value });
        });
    });
    return Array.from(rows.values()).sort((a, b) => a.date.localeCompare(b.date));
};
