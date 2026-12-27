import { useAsistente } from './asistenteContexto';

// "¿Por qué se mueve así?": abre el asistente con una pregunta sobre el gráfico donde está el botón.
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
            ¿Por qué se mueve así?
        </button>
    );
};

export default BotonExplicame;
