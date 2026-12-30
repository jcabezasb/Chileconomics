import { useEffect, useMemo, useState } from 'react';
import { loadGoldJson } from '../../data/gold/loadGold';
import { arbolConDatos, filasMensuales } from './comercioView';

// Datos de la sección Comercio exterior. comercio_resumen.json trae todo lo que se ve al abrirla; la historia de cada
// producto está en comercio_exterior.json, bastante más pesado, y se pide recién al elegir uno.
const useComercioView = () => {
    const [resumen, setResumen] = useState(undefined);
    const [completo, setCompleto] = useState(undefined);
    const [selectedId, setSelectedId] = useState('resumen');

    useEffect(() => {
        let activo = true;
        loadGoldJson('comercio_resumen.json').then((datos) => activo && setResumen(datos));
        return () => {
            activo = false;
        };
    }, []);

    // 'resumen' y 'cobre_resto' son vistas de varias series, que ya vienen en el resumen.
    const enResumen = ['resumen', 'cobre_resto'].includes(selectedId) || Boolean(resumen?.series[selectedId]);
    const falta = Boolean(resumen) && !enResumen && !completo;
    const pedir = falta && completo === undefined;
    useEffect(() => {
        if (!pedir) return undefined;
        let activo = true;
        loadGoldJson('comercio_exterior.json').then((datos) => activo && setCompleto(datos));
        return () => {
            activo = false;
        };
    }, [pedir]);

    // Si la descarga falló (null), elegir de nuevo la vuelve a pedir.
    const elegir = (id) => {
        setSelectedId(id);
        setCompleto((datos) => datos ?? undefined);
    };

    const arboles = useMemo(() => (resumen ? arbolConDatos(resumen) : []), [resumen]);

    // columnas: { clave: [serie, campo] }, por ejemplo { value: ['expo_uva', 'sum_12m'] }
    const filas = useMemo(() => (columnas) => {
        const valores = ([serie, campo]) => (resumen.series[serie] || completo?.series[serie])?.[campo];
        const datos = resumen.series[Object.values(columnas)[0][0]] ? resumen : completo;
        return datos ? filasMensuales(datos.start, Object.fromEntries(Object.entries(columnas).map(([clave, origen]) => [clave, valores(origen)]))) : [];
    }, [resumen, completo]);

    return {
        loading: resumen === undefined,
        error: resumen === null,
        resumen,
        arboles,
        filas,
        selectedId,
        setSelectedId: elegir,
        cargandoHistoria: pedir,
        errorHistoria: falta && completo === null
    };
};

export default useComercioView;
