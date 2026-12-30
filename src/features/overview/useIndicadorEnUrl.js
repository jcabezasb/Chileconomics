import { useCallback, useEffect, useState } from 'react';
import { decodificarHash } from '../../shared/utils/hash';

// Tarjetas de Indicadores cuya ficha se puede abrir desde la URL (/datos#ipc): las de CARDS en indicators.js.
export const FICHAS_INDICADORES = ['imacec', 'ipc', 'dolar', 'cobre', 'desempleo'];

// '#ipc' -> 'ipc'. Lo usa "Ver en el sitio" del asistente para abrir directo la ficha de un indicador
// (/datos#ipc). Si el texto no es una ficha, simplemente no se abre ninguna.
const indicadorDesdeHash = (hash) => decodificarHash(hash).replace(/^#/, '').toLowerCase();

// Ficha pedida en la URL y una función para borrarla de la URL al cerrar la ficha.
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

    const limpiar = useCallback(() => {
        if (!window.location.hash) return;
        window.history.replaceState(window.history.state, '', window.location.pathname);
        setHash('');
    }, []);

    return [indicadorDesdeHash(hash), limpiar];
};

export default useIndicadorEnUrl;
