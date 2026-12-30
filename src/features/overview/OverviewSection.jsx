import DataReveal from '../../shared/components/DataReveal';
import SinDatos from '../../shared/components/SinDatos';
import IndicatorCard from './IndicatorCard';
import IndicatorModal from './IndicatorModal';
import { buildCards, getCards } from './indicators';
import useIndicadorEnUrl, { abrirFicha, cerrarFicha } from './useIndicadorEnUrl';
import useAsyncData from '../../shared/hooks/useAsyncData';
import '../../styles/overview.css';

const EMPTY_CARDS = buildCards({});

// Grilla principal: IMACEC destacado a la izquierda y 4 indicadores (2x2) a la derecha.
const OverviewSection = () => {
    const cards = useAsyncData(getCards);
    const [featured, ...others] = cards || EMPTY_CARDS;
    const pedido = useIndicadorEnUrl();
    const shown = cards?.find((card) => card.id === pedido);
    const faltan = cards?.every(({ period }) => !period);

    return (
        <section className="overview-section">
            <DataReveal loading={!cards}>
                {faltan ? <SinDatos /> : (
                    <div className="overview-grid">
                        <div className="overview-featured">
                            <IndicatorCard indicator={featured} onOpen={abrirFicha} featured />
                        </div>
                        {others.map((indicator) => (
                            <IndicatorCard key={indicator.id} indicator={indicator} onOpen={abrirFicha} />
                        ))}
                    </div>
                )}
            </DataReveal>
            {shown ? (
                // key: al cambiar de indicador la ficha parte de cero, sin datos del anterior.
                <IndicatorModal key={shown.id} indicator={shown} onClose={cerrarFicha} />
            ) : null}
        </section>
    );
};

export default OverviewSection;
