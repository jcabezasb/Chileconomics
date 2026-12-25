import { useCallback, useState } from 'react';
import DataReveal from '../../shared/components/DataReveal';
import IndicatorCard from './IndicatorCard';
import IndicatorModal from './IndicatorModal';
import { buildCards, getCards } from './indicators';
import useIndicadorEnUrl from './useIndicadorEnUrl';
import useAsyncData from '../../shared/hooks/useAsyncData';
import '../../styles/overview.css';

const EMPTY_CARDS = buildCards({});

// Grilla principal: IMACEC destacado a la izquierda y 4 indicadores (2x2) a la derecha.
const OverviewSection = ({ sectionRef, theme }) => {
    const cards = useAsyncData(getCards);
    const [featured, ...others] = cards || EMPTY_CARDS;
    const [activeIndicator, setActiveIndicator] = useState(null);
    // La ficha también se puede abrir desde la URL (/datos#ipc), como hace "Ver en el sitio" del asistente.
    const [pedido, limpiarPedido] = useIndicadorEnUrl();
    // Un pedido nuevo por URL manda sobre la ficha que se había abierto a mano.
    const [pedidoVisto, setPedidoVisto] = useState(pedido);
    if (pedido !== pedidoVisto) {
        setPedidoVisto(pedido);
        setActiveIndicator(null);
    }
    const shown = activeIndicator
        || cards?.find((card) => card.id === pedido)
        || null;
    const closeModal = useCallback(() => {
        setActiveIndicator(null);
        limpiarPedido();
    }, [limpiarPedido]);

    return (
        <section
            id="datos"
            className="overview-section reveal reveal-delay-1 is-visible"
            ref={sectionRef}
            style={{ paddingBottom: '4rem' }}
        >
            <DataReveal loading={!cards}>
                <div className="overview-grid">
                    <div className="overview-featured">
                        <IndicatorCard indicator={featured} theme={theme} onOpen={setActiveIndicator} featured />
                    </div>
                    {others.map((indicator) => (
                        <IndicatorCard key={indicator.id} indicator={indicator} theme={theme} onOpen={setActiveIndicator} />
                    ))}
                </div>
            </DataReveal>
            {shown ? (
                // key: al cambiar de indicador la ficha parte de cero, sin datos del anterior.
                <IndicatorModal key={shown.id} indicator={shown} theme={theme} onClose={closeModal} />
            ) : null}
        </section>
    );
};

export default OverviewSection;
