import { useCallback, useEffect, useState } from 'react';
import { enCapaSinUrl, revisarCapas } from '../../shared/hooks/useCapa';
import { resolveRoute } from '../routes';

const leer = () => resolveRoute(window.location.pathname, window.location.hash);

// Ruta actual sincronizada con la URL, incluidos los botones atrás y adelante.
const useRoute = () => {
    const [route, setRoute] = useState(leer);

    useEffect(() => {
        const sync = ({ isTrusted }) => {
            // Con "atrás" y "adelante" (el aviso viene del navegador, no de `ir`) el navegador devuelve la página a donde uno
            // estaba. Para que calce, el encabezado toma su alto de inmediato, sin animarse (linea.css).
            document.documentElement.toggleAttribute('data-volviendo', isTrusted);
            revisarCapas();
            setRoute((actual) => {
                const nueva = leer();
                // Abrir o cerrar una ficha (/datos#ipc) cambia la URL, pero no la página.
                return nueva.parada === actual.parada && nueva.slug === actual.slug ? actual : nueva;
            });
        };
        revisarCapas();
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
        // Desde una ventana (el asistente), la página nueva ocupa su lugar en el historial: "atrás" vuelve a la página anterior.
        if (href !== actual) window.history[enCapaSinUrl() ? 'replaceState' : 'pushState']({}, '', href);
        window.dispatchEvent(new PopStateEvent('popstate'));
        window.scrollTo(0, 0);
    }, []);

    return { route, ir };
};

export default useRoute;
