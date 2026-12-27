import { ATAJO, useAsistente } from '../../features/chat/asistenteContexto';
import useMenuScroll from '../hooks/useMenuScroll';
import { PARADAS } from '../routes';
import Enlace from './Enlace';

// Navegación del sitio: una barra fija abajo con todas las páginas al mismo nivel. La línea verde muestra hasta dónde
// va el recorrido. En pantallas angostas se desliza hacia los lados.
const Recorrido = ({ parada, ir }) => {
    const { activo, abrir } = useAsistente();
    const { trackRef, edges, onScroll } = useMenuScroll(parada);
    const actual = PARADAS.findIndex(({ id }) => id === parada);

    return (
        <div className="recorrido">
            <nav
                ref={trackRef}
                className={`recorrido-paradas${edges.left ? ' has-more-left' : ''}${edges.right ? ' has-more-right' : ''}`}
                aria-label="Páginas del sitio"
                onScroll={onScroll}
            >
                {PARADAS.map(({ id, corto, nombre, href }, i) => (
                    <Enlace
                        key={id}
                        href={href}
                        ir={ir}
                        className={i < actual ? 'es-pasada' : undefined}
                        aria-current={i === actual ? 'page' : undefined}
                        title={nombre === corto ? undefined : nombre}
                    >
                        {corto}
                    </Enlace>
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
