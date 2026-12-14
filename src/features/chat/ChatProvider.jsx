import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChatContext } from './asistenteContexto';
import useChat from './useChat';

// El asistente se puede abrir desde varios lugares (la barra de la portada, el botón de la navegación,
// "Explícame esto" en cada gráfico y el atajo Ctrl+K). Este contexto guarda un solo chat para todos.
const ChatProvider = ({ children }) => {
    const chat = useChat();
    const [abierto, setAbierto] = useState(false);

    // Abre el panel; si trae una pregunta, la envía de inmediato.
    const abrir = useCallback((pregunta) => {
        setAbierto(true);
        if (typeof pregunta === 'string' && pregunta.trim()) chat.enviar(pregunta);
    }, [chat]);
    const cerrar = useCallback(() => setAbierto(false), []);

    // Ctrl+K (o Cmd+K en Mac) abre y cierra; "/" abre si no se está escribiendo en otro campo.
    useEffect(() => {
        if (!chat.activo) return undefined;
        const alTeclear = (event) => {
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
    return <ChatContext.Provider value={valor}>{children}</ChatContext.Provider>;
};

export default ChatProvider;
