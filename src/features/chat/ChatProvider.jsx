import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import LimiteDeError, { AvisoDeError } from '../../shared/components/LimiteDeError';
import useCapa from '../../shared/hooks/useCapa';
import { ChatContext } from './asistenteContexto';
import useChat from './useChat';

// El panel se descarga la primera vez que se abre; después queda montado (conserva el borrador).
const PanelAsistente = lazy(() => import('./PanelAsistente'));

// Si el panel no se pudo abrir, un aviso en su lugar; la página de abajo sigue funcionando.
const PanelConError = ({ onCerrar }) => {
    const capa = useRef(null);
    const panel = useRef(null);
    useCapa(capa, onCerrar);
    useEffect(() => panel.current?.focus({ preventScroll: true }), []);
    return (
        <div ref={capa} className="asistente-fondo">
            <section ref={panel} className="asistente-panel" role="dialog" aria-label="Asistente de datos" tabIndex={-1}>
                <AvisoDeError onCerrar={onCerrar} />
            </section>
        </div>
    );
};

// El asistente se puede abrir desde varios lugares (el cuadro de la portada, el botón Preguntar, la curva,
// "¿Por qué se mueve así?" en las tarjetas y el atajo Ctrl+K). Este contexto guarda un solo chat para todos.
const ChatProvider = ({ onVerEnSitio, children }) => {
    const chat = useChat();
    const [abierto, setAbierto] = useState(false);
    const [usado, setUsado] = useState(false);
    if (abierto && !usado) setUsado(true);

    // Abre el panel; si trae una pregunta, la envía de inmediato. Si el asistente todavía está
    // respondiendo otra, solo abre el panel y devuelve false (quien llamó conserva la pregunta).
    const abrir = useCallback((pregunta) => {
        setAbierto(true);
        if (typeof pregunta !== 'string' || !pregunta.trim()) return true;
        if (chat.cargando) return false;
        chat.enviar(pregunta);
        return true;
    }, [chat]);
    const cerrar = useCallback(() => setAbierto(false), []);

    // Ctrl+K (o Cmd+K en Mac) abre y cierra; "/" abre si no se está escribiendo en otro campo.
    useEffect(() => {
        if (!chat.activo) return undefined;
        const alTeclear = (event) => {
            if (document.querySelector('dialog[open]')) return; // un libro abierto tapa el panel
            const escribiendo = /^(INPUT|TEXTAREA|SELECT)$/.test(event.target?.tagName || '') || event.target?.isContentEditable;
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
                event.preventDefault();
                setAbierto((valor) => !valor);
            } else if (event.key === '/' && !escribiendo) {
                event.preventDefault();
                setAbierto(true);
            }
        };
        window.addEventListener('keydown', alTeclear);
        return () => window.removeEventListener('keydown', alTeclear);
    }, [chat.activo]);

    const valor = useMemo(() => ({ ...chat, abierto, abrir, cerrar }), [chat, abierto, abrir, cerrar]);
    return (
        <ChatContext.Provider value={valor}>
            {children}
            {usado ? (
                <LimiteDeError aviso={abierto ? <PanelConError onCerrar={cerrar} /> : null}>
                    <Suspense fallback={null}><PanelAsistente onVerEnSitio={onVerEnSitio} /></Suspense>
                </LimiteDeError>
            ) : null}
        </ChatContext.Provider>
    );
};

export default ChatProvider;
