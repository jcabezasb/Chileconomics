import { useCallback, useEffect, useState } from 'react';
import { resolveRoute } from '../routes';

const leer = () => resolveRoute(window.location.pathname, window.location.hash);

// Ruta actual sincronizada con la URL, incluidos los botones atrás y adelante.
const useRoute = () => {
    const [route, setRoute] = useState(leer);

    useEffect(() => {
        const sync = () => setRoute((actual) => {
            const nueva = leer();
            // Abrir o cerrar una ficha (/datos#ipc) cambia la URL, pero no la página.
            return nueva.parada === actual.parada && nueva.slug === actual.slug ? actual : nueva;
        });
        window.addEventListener('popstate', sync);
        window.addEventListener('hashchange', sync);
        return () => {
            window.removeEventListener('popstate', sync);
            window.removeEventListener('hashchange', sync);
        };
    }, []);

    // Va a una dirección del sitio ('/datos#mercados') sin recargar. El aviso lo escuchan este hook y las fichas.
    const ir = useCallback((href) => {
        const actual = `${window.location.pathname}${window.location.hash}`;
        if (href !== actual) window.history.pushState({}, '', href);
        window.dispatchEvent(new PopStateEvent('popstate'));
        window.scrollTo(0, 0);
    }, []);

    return { route, ir };
};

export default useRoute;
