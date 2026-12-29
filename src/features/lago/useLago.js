import { useCallback, useEffect, useState } from 'react';
import { loadGoldJson } from '../../data/gold/loadGold';
import useAsyncData from '../../shared/hooks/useAsyncData';
import { destinoDesdeHash, hashDe } from './lagoView';

const cargar = async () => {
    const [lago, versiones] = await Promise.all([loadGoldJson('lago.json'), loadGoldJson('lago_versiones.json')]);
    return { lago, versiones };
};

// Catálogo del lago y versiones de cada tabla. `error`: no se pudo cargar el catálogo.
export const useCatalogo = () => {
    const datos = useAsyncData(cargar);
    return { loading: datos === null, error: datos !== null && !datos.lago, lago: datos?.lago, versiones: datos?.versiones };
};

// Tabla y versión abiertas, guardadas en la URL (#lago/silver/bcch/dolar@2026-12-15): el enlace se puede
// compartir y el botón "atrás" del navegador vuelve al catálogo.
export const useDestino = () => {
    const [hash, setHash] = useState(() => window.location.hash);
    useEffect(() => {
        const leer = () => setHash(window.location.hash);
        window.addEventListener('hashchange', leer);
        window.addEventListener('popstate', leer);
        return () => {
            window.removeEventListener('hashchange', leer);
            window.removeEventListener('popstate', leer);
        };
    }, []);
    const ir = useCallback((id, fecha) => {
        window.location.hash = hashDe(id, fecha);
    }, []);
    return { ...destinoDesdeHash(hash), ir };
};

// Archivos ya bajados (los últimos): cambiar entre dos versiones no los vuelve a pedir.
const MAXIMO_EN_MEMORIA = 8;
const bajados = new Map();

const bajar = (url) => {
    if (!bajados.has(url)) {
        const pedido = fetch(url).then((respuesta) => {
            if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
            return respuesta.arrayBuffer();
        }).then((contenido) => new Uint8Array(contenido));
        pedido.catch(() => bajados.delete(url)); // si falla, se puede reintentar
        bajados.set(url, pedido);
        if (bajados.size > MAXIMO_EN_MEMORIA) bajados.delete(bajados.keys().next().value);
    }
    return bajados.get(url);
};

// Un tema puede tener cientos de archivos: se bajan por tandas, para no pedírselos a GitHub todos juntos.
const POR_TANDA = 16;
const bajarTodos = async (urls) => {
    const archivos = [];
    for (let i = 0; i < urls.length; i += POR_TANDA) {
        archivos.push(...await Promise.all(urls.slice(i, i + POR_TANDA).map(bajar)));
    }
    return archivos;
};

// Baja una o más direcciones y convierte su contenido con `leer(bytes[])` (puede ser asíncrona).
// Devuelve { loading, error, datos, reintentar }. `clave` identifica qué se pide: al cambiar, se vuelve a cargar.
export const useArchivos = (urls, leer, clave) => {
    const [intento, setIntento] = useState(0);
    const [resultado, setResultado] = useState(null);
    const pedido = `${clave}|${intento}`;
    useEffect(() => {
        let vigente = true;
        bajarTodos(urls).then(leer).then(
            (datos) => vigente && setResultado({ pedido, datos }),
            (error) => {
                console.error('No se pudo abrir la tabla:', error);
                if (vigente) setResultado({ pedido, error });
            }
        );
        return () => {
            vigente = false;
        };
        // `clave` resume urls y leer.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pedido]);
    const listo = resultado?.pedido === pedido;
    return {
        loading: !listo,
        error: listo ? resultado.error : undefined,
        datos: listo ? resultado.datos : undefined,
        reintentar: () => setIntento((n) => n + 1)
    };
};
