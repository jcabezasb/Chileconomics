import { Sparkles } from 'lucide-react';
import { useAsistente } from './asistenteContexto';

// "Explícame esto": abre el asistente con una pregunta sobre el gráfico donde está el botón.
const BotonExplicame = ({ pregunta, className = '' }) => {
    const { activo, abrir, cargando } = useAsistente();
    if (!activo) return null;
    return (
        <button
            type="button"
            className={`boton-explicame ${className}`.trim()}
            disabled={cargando}
            title={cargando ? 'El asistente está respondiendo otra pregunta' : undefined}
            onClick={(event) => {
                event.stopPropagation();
                abrir(pregunta);
            }}
            onKeyDown={(event) => event.stopPropagation()}
        >
            <Sparkles size={12} aria-hidden="true" />
            Explícame esto
        </button>
    );
};

export default BotonExplicame;
