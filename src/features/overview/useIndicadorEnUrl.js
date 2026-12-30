import { useEffect, useState } from 'react';
import { abrirEnUrl, cerrarEnUrl } from '../../shared/hooks/useCapa';
import { decodificarHash } from '../../shared/utils/hash';

// Tarjetas de Indicadores cuya ficha se puede abrir desde la URL (/datos#ipc): las de CARDS en indicators.js.
export const FICHAS_INDICADORES = ['imacec', 'ipc', 'dolar', 'cobre', 'desempleo'];

// '#ipc' -> 'ipc'. Lo usa "Ver en el sitio" del asistente para abrir directo la ficha de un indicador
// (/datos#ipc). Si el texto no es una ficha, simplemente no se abre ninguna.
const indicadorDesdeHash = (hash) => decodificarHash(hash).replace(/^#/, '').toLowerCase();

// La ficha abierta se guarda en la URL: el enlace se puede compartir y "atrás" la cierra.
export const abrirFicha = ({ id }) => abrirEnUrl(`#${id}`);
export const cerrarFicha = () => cerrarEnUrl(window.location.pathname);

// Ficha pedida en la URL.
const useIndicadorEnUrl = () => {
    const [hash, setHash] = useState(() => window.location.hash);

    useEffect(() => {
        const sync = () => setHash(window.location.hash);
        window.addEventListener('hashchange', sync);
        window.addEventListener('popstate', sync);
        return () => {
            window.removeEventListener('hashchange', sync);
            window.removeEventListener('popstate', sync);
        };
    }, []);

    return indicadorDesdeHash(hash);
};

export default useIndicadorEnUrl;
