import { useCallback, useEffect, useRef, useState } from 'react';

// Menú que se desplaza de lado (en celular no caben todas las secciones).
// - Centra el botón activo cada vez que cambia `activeKey`; si ninguno lo está, vuelve al principio.
// - Indica si quedan botones ocultos a cada lado, para mostrar un degradado como pista.
const useMenuScroll = (activeKey) => {
    const trackRef = useRef(null);
    const [edges, setEdges] = useState({ left: false, right: false });

    const updateEdges = useCallback(() => {
        const track = trackRef.current;
        if (!track) return;
        const maxScroll = track.scrollWidth - track.clientWidth;
        const left = track.scrollLeft > 4;
        const right = track.scrollLeft < maxScroll - 4;
        setEdges((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
    }, []);

    useEffect(() => {
        const track = trackRef.current;
        if (!track) return undefined;
        const active = track.querySelector('[aria-current="page"]');
        if (track.scrollWidth > track.clientWidth) {
            const target = active ? active.offsetLeft - (track.clientWidth - active.offsetWidth) / 2 : 0;
            track.scrollTo({ left: Math.max(0, target), behavior: 'smooth' });
        }
        updateEdges();
        return undefined;
    }, [activeKey, updateEdges]);

    useEffect(() => {
        window.addEventListener('resize', updateEdges);
        return () => window.removeEventListener('resize', updateEdges);
    }, [updateEdges]);

    return { trackRef, edges, onScroll: updateEdges };
};

export default useMenuScroll;
