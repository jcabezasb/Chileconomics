import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useCierre } from '../hooks/useSalida';
import '../../styles/indicatorModal.css';

// Toda ventana del sitio: se abre y se cierra con el mismo movimiento, con Escape o con un clic afuera.
// `children` es una función que recibe `cerrar`, para los botones de adentro.
const Ventana = ({ etiqueta, className = '', fondo = '', onClose, children }) => {
    const ventana = useRef(null);
    const [seCierra, cerrar] = useCierre(onClose);

    useEffect(() => {
        const teclas = (event) => {
            if (event.key === 'Escape') cerrar();
        };
        const overflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        document.addEventListener('keydown', teclas);
        ventana.current?.focus({ preventScroll: true });
        return () => {
            document.body.style.overflow = overflow;
            document.removeEventListener('keydown', teclas);
        };
    }, [cerrar]);

    return createPortal(
        <div className={`indicator-modal-backdrop ${fondo}${seCierra ? ' se-cierra' : ''}`} onClick={cerrar}>
            <div
                ref={ventana}
                className={`indicator-modal ${className}`.trim()}
                role="dialog"
                aria-modal="true"
                aria-label={etiqueta}
                tabIndex={-1}
                onClick={(event) => event.stopPropagation()}
            >
                {children(cerrar)}
            </div>
        </div>,
        document.body
    );
};

export default Ventana;
