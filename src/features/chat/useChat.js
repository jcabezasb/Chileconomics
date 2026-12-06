import { useCallback, useEffect, useState } from 'react';

const URL_CHAT = '/api/chat';
const MAX_HISTORIA = 10;

// Estado del chat: si está disponible (la función responde y tiene clave), los mensajes y el envío.
const useChat = () => {
    const [activo, setActivo] = useState(false);
    const [mensajes, setMensajes] = useState([]);
    const [cargando, setCargando] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        let vigente = true;
        fetch(URL_CHAT)
            .then((r) => (r.ok ? r.json() : { activo: false }))
            .then((estado) => { if (vigente) setActivo(Boolean(estado?.activo)); })
            .catch(() => { if (vigente) setActivo(false); });
        return () => { vigente = false; };
    }, []);

    const enviar = useCallback(async (texto) => {
        const pregunta = texto.trim();
        if (!pregunta || cargando) return;
        const conversacion = [...mensajes, { rol: 'usuario', texto: pregunta }];
        setMensajes(conversacion);
        setCargando(true);
        setError('');
        try {
            const respuesta = await fetch(URL_CHAT, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    mensajes: conversacion.slice(-MAX_HISTORIA).map(({ rol, texto: t }) => ({ rol, texto: t }))
                })
            });
            const datos = await respuesta.json().catch(() => ({}));
            if (!respuesta.ok) throw new Error(datos.error || 'El chat no pudo responder. Intenta de nuevo.');
            setMensajes((actuales) => [...actuales, { rol: 'asistente', texto: datos.respuesta, consultas: datos.consultas }]);
        } catch (err) {
            setError(err.message || 'El chat no pudo responder. Intenta de nuevo.');
        } finally {
            setCargando(false);
        }
    }, [mensajes, cargando]);

    const reiniciar = useCallback(() => {
        setMensajes([]);
        setError('');
    }, []);

    return { activo, mensajes, cargando, error, enviar, reiniciar };
};

export default useChat;
