import Ventana from '../../shared/components/Ventana';
import IndicatorDetail from './detail/IndicatorDetail';

const IndicatorModal = ({ indicator, onClose }) => (
    <Ventana etiqueta={`${indicator.title} - detalle`} className="indicator-modal--detail" enUrl onClose={onClose}>
        {(cerrar) => <IndicatorDetail indicator={indicator} onClose={cerrar} />}
    </Ventana>
);

export default IndicatorModal;
