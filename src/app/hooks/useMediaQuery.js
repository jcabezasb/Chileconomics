import { useEffect, useState } from 'react';

// true mientras la pantalla cumple la consulta (por ejemplo '(max-width: 640px)'); se actualiza si
// cambia el ancho o el giro del teléfono.
const useMediaQuery = (query) => {
    const [matches, setMatches] = useState(() => (
        typeof window !== 'undefined' && Boolean(window.matchMedia?.(query).matches)
    ));
    useEffect(() => {
        const media = window.matchMedia?.(query);
        if (!media) return undefined;
        const update = () => setMatches(media.matches);
        media.addEventListener?.('change', update);
        return () => media.removeEventListener?.('change', update);
    }, [query]);
    return matches;
};

export default useMediaQuery;
