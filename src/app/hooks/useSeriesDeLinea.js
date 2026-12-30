import { useEffect, useState } from 'react';
import { cargarSeries } from '../linea/series';

const INTENTOS = 3;
const ESPERA = 3000; // ms antes del segundo intento; el tercero espera el doble

// Series del encabezado y de la portada (null mientras no llegan). La app nunca se desmonta, así que una descarga fallida
// las dejaría en "—" toda la visita: se intenta hasta tres veces y, si aún faltan, otra vez al cambiar de página.
const useSeriesDeLinea = (pagina) => {
    const [datos, setDatos] = useState(null);
    const faltan = datos === null;
    useEffect(() => {
        if (!faltan) return undefined;
        let reloj;
        let activo = true;
        const pedir = async (intento) => {
            const nuevos = await cargarSeries();
            if (!activo) return;
            if (Object.keys(nuevos).length) setDatos(nuevos);
            else if (intento < INTENTOS) reloj = setTimeout(() => pedir(intento + 1), ESPERA * intento);
        };
        pedir(1);
        return () => {
            activo = false;
            clearTimeout(reloj);
        };
    }, [faltan, pagina]);
    return datos;
};

export default useSeriesDeLinea;
