// Lectura de public/data/gold, lo único que lee el sitio (lo arma python/construir_gold.py).
// Cada archivo se pide una sola vez y lo comparten todas las secciones. Si no se pudo cargar se
// devuelve null (la sección muestra su estado vacío, nunca datos de relleno) y se reintenta la próxima vez.
import { expandir } from './compacto';

const files = new Map();

// Contenido de un archivo (por ejemplo 'proyecciones.json'), ya pasado por `transform`, o null.
export const loadGoldJson = (path, transform = (payload) => payload) => {
    if (!files.has(path)) {
        files.set(path, fetch(`/data/gold/${path}`)
            .then((response) => {
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                return response.json();
            })
            .then(transform)
            .catch((error) => {
                console.error(`No se pudo cargar ${path}:`, error);
                files.delete(path);
                return null;
            }));
    }
    return files.get(path);
};

const mapValues = (object, change) => Object.fromEntries(Object.entries(object).map(([key, value]) => [key, change(value)]));

// Las series de una sección, juntas (config/paquetes.yaml): { clave: [{ date, value }] }; {} si no se pudo cargar.
export const loadPaquete = async (name) => (
    await loadGoldJson(`paquetes/${name}.json`, (paquete) => mapValues(paquete, expandir)) || {}
);

// Series completas, una por archivo: { nombre: clave } -> { nombre: [{ date, value }] }; [] la que falte.
export const loadSeries = async (keysByName) => Object.fromEntries(await Promise.all(
    Object.entries(keysByName).map(async ([name, key]) => [name, await loadGoldJson(`series/${key}.json`, expandir) || []])
));

// Solo para pruebas.
export const resetGoldCache = () => files.clear();
