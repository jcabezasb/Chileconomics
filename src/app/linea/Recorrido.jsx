import { ArrowLeft, ChevronUp } from 'lucide-react';
import { Fragment, useEffect, useRef, useState } from 'react';
import { ATAJO, useAsistente } from '../../features/chat/asistenteContexto';
import { useSalida } from '../../shared/hooks/useSalida';
import { GRUPOS, paradaDe } from '../routes';
import Enlace from './Enlace';

const INICIO = paradaDe('inicio');

// Navegación del sitio: una barra fija abajo con "Inicio" y las páginas en grupos. Cada grupo abre, hacia arriba, la lista
// de sus páginas con lo que trae cada una. La línea verde marca el grupo de la página en que uno está.
const Recorrido = ({ parada, ir }) => {
    const { activo, abrir } = useAsistente();
    const [abierto, setAbierto] = useState(null);
    const { visible, seCierra } = useSalida(abierto);
    const navRef = useRef(null);
    const enInicio = parada === INICIO.id;

    // Se cierra al cambiar de página (también con "atrás"), al tocar fuera o en el espacio libre de la barra, al salir con
    // el teclado y con Escape, que devuelve el foco al botón.
    useEffect(() => {
        if (!abierto) return undefined;
        const cerrar = () => setAbierto(null);
        const fuera = ({ target }) => {
            if (target === navRef.current || !navRef.current.contains(target)) cerrar();
        };
        const tecla = ({ key }) => {
            if (key !== 'Escape') return;
            navRef.current.querySelector('[aria-expanded="true"]').focus();
            cerrar();
        };
        window.addEventListener('popstate', cerrar); // lo avisa toda navegación (useRoute)
        document.addEventListener('pointerdown', fuera);
        document.addEventListener('focusin', fuera);
        document.addEventListener('keydown', tecla);
        return () => {
            window.removeEventListener('popstate', cerrar);
            document.removeEventListener('pointerdown', fuera);
            document.removeEventListener('focusin', fuera);
            document.removeEventListener('keydown', tecla);
        };
    }, [abierto]);

    return (
        <div className="recorrido">
            <nav ref={navRef} aria-label="Páginas del sitio">
                <Enlace
                    href={INICIO.href}
                    ir={ir}
                    className="recorrido-inicio"
                    aria-current={enInicio ? 'page' : undefined}
                    title={enInicio ? undefined : 'Volver al inicio'}
                >
                    {enInicio ? null : <ArrowLeft size={14} strokeWidth={2} aria-hidden="true" />}
                    {INICIO.nombre}
                </Enlace>
                {GRUPOS.map(({ id, nombre, paradas }) => (
                    <Fragment key={id}>
                        <button
                            type="button"
                            aria-expanded={abierto === id}
                            aria-current={paradas.some((una) => una.id === parada) ? 'true' : undefined}
                            onClick={() => setAbierto(abierto === id ? null : id)}
                        >
                            {nombre}
                            <ChevronUp size={14} strokeWidth={2} aria-hidden="true" />
                        </button>
                        {visible === id ? (
                            <ul className={`recorrido-paginas cuadro-flotante hacia-arriba${seCierra ? ' se-cierra' : ''}`} aria-label={nombre} inert={seCierra}>
                                {paradas.map((una) => (
                                    <li key={una.id}>
                                        <Enlace href={una.href} ir={ir} aria-current={una.id === parada ? 'page' : undefined}>
                                            {una.nombre} <small>{una.detalle}</small>
                                        </Enlace>
                                    </li>
                                ))}
                            </ul>
                        ) : null}
                    </Fragment>
                ))}
            </nav>
            {activo ? (
                <button type="button" className="recorrido-preguntar" onClick={() => abrir()}>
                    Preguntar <kbd>{ATAJO}</kbd>
                </button>
            ) : null}
        </div>
    );
};

export default Recorrido;
