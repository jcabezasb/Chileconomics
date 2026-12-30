import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import useCapa from '../hooks/useCapa';
import { useCierre } from '../hooks/useSalida';
import '../../styles/indicatorModal.css';

// La página no se desplaza mientras haya una ventana, aunque una se abra cuando otra todavía está saliendo.
let abiertas = 0;
let overflowOriginal = '';
const bloquearPagina = () => {
    if (!abiertas) overflowOriginal = document.body.style.overflow;
    abiertas += 1;
    document.body.style.overflow = 'hidden';
    return () => {
        abiertas -= 1;
        if (!abiertas) document.body.style.overflow = overflowOriginal;
    };
};

// Toda ventana del sitio: se abre y se cierra con el mismo movimiento, con Escape, con "atrás" o con un clic afuera, y al
// cerrarse devuelve el foco a lo que la abrió (useCapa). `enUrl`: la ventana tiene su propia dirección (/datos#ipc).
// `children` es una función que recibe `cerrar`, para los botones de adentro.
const Ventana = ({ etiqueta, className = '', fondo = '', enUrl = false, onClose, children }) => {
    const capa = useRef(null);
    const ventana = useRef(null);
    const [seCierra, cerrar] = useCierre(onClose);

    useCapa(capa, cerrar, { enUrl });
    useEffect(() => {
        ventana.current?.focus({ preventScroll: true });
        return bloquearPagina();
    }, []);

    return createPortal(
        <div ref={capa} className={`indicator-modal-backdrop ${fondo}${seCierra ? ' se-cierra' : ''}`} onClick={cerrar}>
            <div
                ref={ventana}
                className={`indicator-modal ${className}`.trim()}
                role="dialog"
                aria-modal="true"
                aria-label={etiqueta}
                tabIndex={-1}
                inert={seCierra}
                onClick={(event) => event.stopPropagation()}
            >
                {children(cerrar)}
            </div>
        </div>,
        document.body
    );
};

export default Ventana;
