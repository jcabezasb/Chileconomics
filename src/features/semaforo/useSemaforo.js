import { useEffect, useState } from 'react';
import { goldLoader } from '../../data/gold/loadGold';
import { prepararSemaforo } from './semaforoView';

const cargarSemaforo = goldLoader('semaforo.json', prepararSemaforo, null);

// { cargando, semaforo }: semaforo es null si el archivo no se pudo cargar o no sirve.
const useSemaforo = () => {
    const [estado, setEstado] = useState({ cargando: true, semaforo: null });

    useEffect(() => {
        let vigente = true;
        cargarSemaforo().then((semaforo) => {
            if (vigente) setEstado({ cargando: false, semaforo });
        });
        return () => { vigente = false; };
    }, []);

    return estado;
};

export default useSemaforo;
