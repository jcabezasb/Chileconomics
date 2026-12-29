import { useCallback, useEffect, useState } from 'react';

// Lo que se cierra alcanza a mostrar su salida antes de desaparecer. Las animaciones están en movimiento.css.
export const CIERRE = 260; // ms: lo que duran las salidas de movimiento.css y .libro.se-cierra de biblioteca.css

const duracion = () => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : CIERRE);

// Para algo que otro componente quita de la página (una ventana): `cerrar` parte la salida y, al terminar, llama a onClose.
export const useCierre = (onClose) => {
    const [seCierra, setSeCierra] = useState(false);
    useEffect(() => {
        if (!seCierra) return undefined;
        const espera = setTimeout(onClose, duracion());
        return () => clearTimeout(espera);
    }, [seCierra, onClose]);
    return [seCierra, useCallback(() => setSeCierra(true), [])];
};

// Para algo que se abre y se cierra en su lugar: `visible` conserva el último valor mientras sale. Vacío (null, false) es cerrado.
export const useSalida = (valor) => {
    const [ultimo, setUltimo] = useState(valor);
    if (valor && valor !== ultimo) setUltimo(valor);
    useEffect(() => {
        if (valor || !ultimo) return undefined;
        const espera = setTimeout(() => setUltimo(null), duracion());
        return () => clearTimeout(espera);
    }, [valor, ultimo]);
    return { visible: valor || ultimo, seCierra: !valor && Boolean(ultimo) };
};
