import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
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

// Toda ventana del sitio: se abre y se cierra con el mismo movimiento, con Escape o con un clic afuera,
// y al cerrarse devuelve el foco a lo que la abrió, para seguir desde ahí con el teclado.
// `children` es una función que recibe `cerrar`, para los botones de adentro.
const Ventana = ({ etiqueta, className = '', fondo = '', onClose, children }) => {
    const ventana = useRef(null);
    const [seCierra, cerrar] = useCierre(onClose);

    useEffect(() => {
        const teclas = (event) => {
            if (event.key === 'Escape') cerrar();
        };
        const quienAbrio = document.activeElement;
        const desbloquear = bloquearPagina();
        document.addEventListener('keydown', teclas);
        ventana.current?.focus({ preventScroll: true });
        return () => {
            desbloquear();
            document.removeEventListener('keydown', teclas);
            if (quienAbrio?.isConnected) quienAbrio.focus({ preventScroll: true });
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
