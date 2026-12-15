// Lectura de public/data/gold, lo único que lee el sitio (lo arman los scripts de python/).
// Cada archivo se pide una sola vez y lo comparten todas las secciones. Si no se pudo cargar se
// devuelve null (la sección muestra su estado vacío, nunca datos de relleno) y se reintenta la próxima vez.

const BASE_URL = '/data/gold';
const files = new Map();

// Contenido del archivo (por ejemplo 'bcch_series.json' o 'indicadores/inflacion.json'), o null.
export const loadGoldJson = (path) => {
    if (!files.has(path)) {
        files.set(path, fetch(`${BASE_URL}/${path}`)
            .then((response) => {
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                return response.json();
            })
            .catch((error) => {
                console.error(`No se pudo cargar ${path}:`, error);
                files.delete(path);
                return null;
            }));
    }
    return files.get(path);
};

// Cargador de un archivo que se transforma una sola vez (por ejemplo, limpiar todas sus series).
// Devuelve `empty` si el archivo no se pudo cargar.
export const goldLoader = (path, transform = (payload) => payload, empty = null) => {
    const results = new WeakMap();
    return async () => {
        const payload = await loadGoldJson(path);
        if (payload === null || typeof payload !== 'object') return empty;
        if (!results.has(payload)) results.set(payload, transform(payload));
        return results.get(payload);
    };
};

// Deja solo puntos con fecha y valor numérico, en el orden en que vienen (gold ya los trae ordenados).
export const cleanSeries = (series) => (
    (Array.isArray(series) ? series : [])
        .filter((entry) => entry?.date && entry.value !== null && entry.value !== undefined)
        .map((entry) => ({ date: entry.date, value: Number(entry.value) }))
        .filter((entry) => Number.isFinite(entry.value))
);

// Solo para pruebas.
export const resetGoldCache = () => files.clear();
