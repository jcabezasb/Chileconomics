// Series de gold en formato compacto (lo escribe python/lago/gold.py): la primera fecha, el paso ('1d', '1m',
// '3m', '12m') y los valores, con null donde no hay dato. También lo usa el chat (api/_lib/datos.js).

const DIA = 86400000;

// { desde, paso, valores } -> [{ date: 'YYYY-MM-DD', value }], solo los puntos con valor.
export const expandir = ({ desde, paso, valores }) => {
    const salto = Number(paso.slice(0, -1));
    const inicio = Date.parse(desde);
    const mes = Number(desde.slice(0, 4)) * 12 + Number(desde.slice(5, 7)) - 1;
    const fecha = paso.endsWith('m')
        ? (i) => `${Math.floor((mes + i * salto) / 12)}-${String(((mes + i * salto) % 12) + 1).padStart(2, '0')}-01`
        : (i) => new Date(inicio + i * salto * DIA).toISOString().slice(0, 10);
    const puntos = [];
    valores.forEach((value, i) => {
        if (value !== null) puntos.push({ date: fecha(i), value });
    });
    return puntos;
};
