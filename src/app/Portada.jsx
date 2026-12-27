import CampoPregunta from '../features/chat/CampoPregunta';
import SemaforoPortada from '../features/semaforo/SemaforoPortada';
import Indice from './linea/Indice';

// Lo que va bajo la curva de la portada.
const Portada = ({ datos, ir }) => (
    <>
        <CampoPregunta />
        <SemaforoPortada onIrADatos={ir} />
        <Indice datos={datos} ir={ir} />
    </>
);

export default Portada;
