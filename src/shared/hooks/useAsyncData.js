import { useEffect, useState } from 'react';

// Resultado de una carga asíncrona (null mientras carga). `loader` es una función estable: definida fuera del
// componente o con useCallback. Si cambia, devuelve null hasta tener lo nuevo: nunca los datos de lo anterior.
const useAsyncData = (loader) => {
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

export default useAsyncData;
