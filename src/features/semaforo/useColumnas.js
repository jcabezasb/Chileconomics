import { useEffect, useState } from 'react';

// Número de columnas según el ancho de la ventana. tramos: [{ hasta: 560, columnas: 1 }, ...] de menor a
// mayor; si el ancho supera todos, `porDefecto`.
const calcular = (tramos, porDefecto) => (
    tramos.find(({ hasta }) => window.matchMedia(`(max-width: ${hasta}px)`).matches)?.columnas ?? porDefecto
);

const useColumnas = (tramos, porDefecto) => {
    const [columnas, setColumnas] = useState(() => calcular(tramos, porDefecto));

    useEffect(() => {
        const consultas = tramos.map(({ hasta }) => window.matchMedia(`(max-width: ${hasta}px)`));
        const actualizar = () => setColumnas(calcular(tramos, porDefecto));
        actualizar();
        consultas.forEach((consulta) => consulta.addEventListener('change', actualizar));
        return () => consultas.forEach((consulta) => consulta.removeEventListener('change', actualizar));
    }, [tramos, porDefecto]);

    return columnas;
};

export default useColumnas;
