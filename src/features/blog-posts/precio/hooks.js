// Piezas que comparten los gráficos del artículo.
import { useEffect, useId, useRef, useState } from 'react';

// Id único y estable de un elemento SVG o de una animación CSS. useId trae caracteres como ":" que
// CSS no acepta en un nombre de animación, por eso se dejan solo letras, números, "_" y "-".
export const useSvgId = (prefix) => `${prefix}-${useId().replace(/[^\w-]/g, '')}`;

export const useScrollTrigger = (threshold = 0.3) => {
    const ref = useRef(null);
    const [isTriggered, setIsTriggered] = useState(false);

    useEffect(() => {
        const node = ref.current;
        if (!node) return undefined;

        const observer = new IntersectionObserver(
            (entries) => {
                entries.forEach((entry) => {
                    if (entry.isIntersecting) {
                        setIsTriggered(true);
                        observer.disconnect();
                    }
                });
            },
            { threshold }
        );

        observer.observe(node);
        return () => observer.disconnect();
    }, [threshold]);

    return [ref, isTriggered];
};
