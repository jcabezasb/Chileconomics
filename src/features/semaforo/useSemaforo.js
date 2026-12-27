import { loadGoldJson } from '../../data/gold/loadGold';
import useAsyncData from '../../shared/hooks/useAsyncData';
import { prepararSemaforo } from './semaforoView';

// semaforo es null si el archivo no se pudo cargar o no sirve.
const cargar = async () => ({ cargando: false, semaforo: await loadGoldJson('semaforo.json', prepararSemaforo) });
const CARGANDO = { cargando: true, semaforo: null };

const useSemaforo = () => useAsyncData(cargar) || CARGANDO;

export default useSemaforo;
