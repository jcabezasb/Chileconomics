import { useEffect, useState } from 'react';
import { makeAxisFormatter, makeValueFormatter } from '../../../../shared/utils/detailStats';

// Carga asíncrona de las series de un desglose (null mientras carga). Si cambia el cargador (nivel o
// variación en 12 meses), devuelve null hasta tener lo nuevo: nunca datos de la otra unidad.
export const useAsyncData = (loader) => {
    const [state, setState] = useState({ loader: null, data: null });
    useEffect(() => {
        let isActive = true;
        loader().then((data) => {
            if (isActive) setState({ loader, data });
        });
        return () => {
            isActive = false;
        };
    }, [loader]);
    return state.loader === loader ? state.data : null;
};

export const percentFormatter = makeValueFormatter({ suffix: '%' });
export const indexFormatter = makeValueFormatter({ decimals: 1 });
export const percentAxis = makeAxisFormatter({ suffix: '%' });
export const plainAxis = makeAxisFormatter({});

// Índices (o % si se pidió variación en 12 meses).
export const indexOrPercent = (yoyEnabled) => ({
    format: yoyEnabled ? percentFormatter : indexFormatter,
    axis: yoyEnabled ? percentAxis : plainAxis,
    unitLabel: yoyEnabled ? 'Var. % en 12 meses' : 'Índice 2018=100'
});

export const legendItems = (defs) => defs.map((def) => ({ id: def.key, ...def }));
