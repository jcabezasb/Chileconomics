import { ArrowLeft } from 'lucide-react';
import { ATAJO, useAsistente } from '../../features/chat/asistenteContexto';
import useMenuScroll from '../hooks/useMenuScroll';
import { PARADAS } from '../routes';
import Enlace from './Enlace';

const [INICIO, ...PAGINAS] = PARADAS;

// Navegación del sitio: una barra fija abajo con todas las páginas al mismo nivel. La línea verde muestra hasta dónde
// va el recorrido. En pantallas angostas se desliza hacia los lados, menos "Inicio", que queda siempre a la vista.
const Recorrido = ({ parada, ir }) => {
    const { activo, abrir } = useAsistente();
    const { trackRef, edges, onScroll } = useMenuScroll(parada);
    const actual = PAGINAS.findIndex(({ id }) => id === parada);
    const enInicio = parada === INICIO.id;

    return (
        <div className="recorrido">
            <nav aria-label="Páginas del sitio">
                <Enlace
                    href={INICIO.href}
                    ir={ir}
                    className={`recorrido-inicio${enInicio ? '' : ' es-pasada'}`}
                    aria-current={enInicio ? 'page' : undefined}
                    title={enInicio ? undefined : 'Volver al inicio'}
                >
                    {enInicio ? null : <ArrowLeft size={14} strokeWidth={2} aria-hidden="true" />}
                    {INICIO.corto}
                </Enlace>
                <div
                    ref={trackRef}
                    className={`recorrido-paradas${edges.left ? ' has-more-left' : ''}${edges.right ? ' has-more-right' : ''}`}
                    onScroll={onScroll}
                >
                    {PAGINAS.map(({ id, corto, nombre, href }, i) => (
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
                </div>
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
