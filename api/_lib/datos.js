// Acceso a la capa gold (public/data/gold) para el chatbot: los mismos archivos que lee el sitio.
// Las carpetas que empiezan con "_" dentro de api/ no son rutas de Vercel: aquí solo hay código de apoyo.
//
// `crearFuente(leer)` recibe una función que entrega el JSON de un archivo de gold (o null si no
// existe). En Vercel se leen del disco; en las pruebas se pasan datos de ejemplo.
import fs from 'node:fs';
import path from 'node:path';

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

// Puntos con valor numérico, ordenados por fecha.
export const validos = (datos) => (datos || [])
    .filter((p) => p && typeof p.value === 'number' && Number.isFinite(p.value))
    .map((p) => ({ date: p.date, value: p.value }))
    .sort((a, b) => a.date.localeCompare(b.date));

// Montos mensuales de la DIPRES (arreglo desde el mes `start`) -> [{date, value}].
const serieDipres = (finanzas, id) => {
    const valores = finanzas?.series?.[id];
    if (!valores || !finanzas.start) return null;
    const [anio, mes] = finanzas.start.split('-').map(Number);
    return valores.map((value, i) => {
        const total = mes - 1 + i;
        const fecha = `${anio + Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}-01`;
        return { date: fecha, value };
    });
};

export const crearFuente = (leer) => {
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
        const m = meta(clave);
        if (!m) return null;
        if (m.tipo === 'indicador') return validos(leer(`indicadores/${m.clave}.json`)?.datos);
        if (m.tipo !== 'serie') return null;
        const carpeta = m.archivo.split('/')[0];
        if (carpeta === 'bcch') return validos(leer('bcch_series.json')?.series?.[clave]?.data);
        if (carpeta === 'mercados_eeuu') return validos(leer('mercados_eeuu.json')?.series?.[clave]?.data);
        if (carpeta === 'dipres') return validos(serieDipres(leer('finanzas_publicas.json'), clave.replace(/^dipres_/, '')));
        return null;
    };

    return { catalogo, meta, datos, leer };
};
