// Acceso a la capa gold (public/data/gold) para el chatbot: los mismos archivos que lee el sitio.
// Las carpetas que empiezan con "_" dentro de api/ no son rutas de Vercel: aquí solo hay código de apoyo.
//
// `crearFuente(leer)` recibe una función que entrega el JSON de un archivo de gold (o null si no
// existe). En Vercel se leen del disco; en las pruebas se pasan datos de ejemplo.
import fs from 'node:fs';
import path from 'node:path';
import { expandir } from '../../src/data/gold/compacto.js';

const GOLD = path.join(process.cwd(), 'public', 'data', 'gold');

// Lee un JSON de gold una sola vez por instancia de la función (los datos cambian una vez al día).
const cache = new Map();
export const leerDelDisco = (nombre) => {
    if (!cache.has(nombre)) {
        try {
            cache.set(nombre, JSON.parse(fs.readFileSync(path.join(GOLD, nombre), 'utf8')));
        } catch {
            cache.set(nombre, null);
        }
    }
    return cache.get(nombre);
};

export const crearFuente = (leer) => {
    // Cada serie se expande una sola vez por archivo leído: una pregunta usa varias veces la misma.
    const expandidas = new WeakMap();
    const expandirUnaVez = (serie) => {
        if (!expandidas.has(serie)) expandidas.set(serie, expandir(serie));
        return expandidas.get(serie);
    };

    const catalogo = () => leer('catalogo.json') || { series: [], indicadores: [] };

    // Metadatos de una clave: indicador calculado o serie del catálogo (null si no existe).
    const meta = (clave) => {
        const { series, indicadores } = catalogo();
        const indicador = indicadores.find((i) => i.id === clave);
        if (indicador) return { ...indicador, clave: indicador.id, tipo: 'indicador' };
        const serie = series.find((s) => s.clave === clave);
        return serie ? { ...serie } : null;
    };

    // Datos [{date, value}] de una clave, solo si está en el catálogo (así nunca se arma una ruta
    // con texto que no conocemos).
    const datos = (clave) => {
        const tipo = meta(clave)?.tipo;
        if (tipo !== 'serie' && tipo !== 'indicador') return null;
        const serie = leer(`series/${clave}.json`);
        return serie ? expandirUnaVez(serie) : [];
    };

    return { catalogo, meta, datos, leer };
};
