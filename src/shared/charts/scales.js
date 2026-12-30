// Cálculos de los gráficos (funciones puras, probadas en scales.test.js).

// Marcas de un eje en números redondos (pasos de 1, 2, 2,5 o 5 por potencia de 10) que cubren todos los valores.
// Con `zero` el eje siempre incluye el cero. undefined si no hay valores.
export const niceTicks = (values, { count = 5, zero = true } = {}) => {
    const finite = values.filter(Number.isFinite);
    if (!finite.length) return undefined;
    // Con reduce y no Math.min(...): una serie diaria larga no cabe como argumentos en todos los navegadores.
    const min = finite.reduce((low, value) => Math.min(low, value), zero ? 0 : finite[0]);
    const max = finite.reduce((high, value) => Math.max(high, value), zero ? 0 : finite[0]);
    const raw = (max - min || Math.abs(max) * 0.1 || 1) / count;
    const power = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map((factor) => factor * power).find((candidate) => candidate >= raw * (1 - 1e-9));
    const first = Math.floor(min / step + 1e-9);
    const last = Math.max(Math.ceil(max / step - 1e-9), first + 1);
    return Array.from({ length: last - first + 1 }, (_, i) => Number(((first + i) * step).toFixed(10)));
};

// Decimales que necesita el texto de un eje para que cada marca se lea exacta: 0 si van de 5 en 5, 1 si van de 2,5 en 2,5.
// `divisor`: si el eje se muestra en otra unidad (1000: miles de lo que viene en los datos).
export const tickDecimals = ([first, second], divisor = 1) => {
    const step = (second - first) / divisor;
    let decimals = 0;
    while (decimals < 10 && Math.abs(step * 10 ** decimals - Math.round(step * 10 ** decimals)) > 1e-6) decimals += 1;
    return decimals;
};

const TICK_GAP = 10;

// Ancho aproximado de un texto de los ejes (11 px), en píxeles.
export const textWidth = (text) => String(text).length * 6.6;

// Las marcas que caben sin tocarse, partiendo por la última (la fecha más reciente siempre se ve).
export const fitTicks = (ticks, x) => {
    let limit = Infinity;
    return [...ticks].reverse().filter((tick) => {
        const half = textWidth(tick.label) / 2;
        const center = x(tick.at);
        if (center + half > limit) return false;
        limit = center - half - TICK_GAP;
        return true;
    }).reverse();
};

// Índice del objetivo más cercano a un punto en píxeles: por la horizontal o, si tiene `y`, por distancia.
export const nearestTarget = (targets, area, point) => {
    let best = 0;
    let shortest = Infinity;
    targets.forEach((target, index) => {
        const distance = Math.hypot(area.x(target.x) - point.x, target.y === undefined ? 0 : area.y(target.y) - point.y);
        if (distance < shortest) {
            shortest = distance;
            best = index;
        }
    });
    return best;
};

// Una marca por período: la primera fila de cada año, bimestre... (periodOf(fecha) dice en cuál está).
export const periodTicks = (rows, periodOf, format) => rows.flatMap((row, at) => (
    at > 0 && periodOf(row.date) !== periodOf(rows[at - 1].date) ? [{ at, label: format(row.date) }] : []
));
