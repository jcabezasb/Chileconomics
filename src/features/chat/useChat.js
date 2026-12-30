import { useCallback, useEffect, useRef, useState } from 'react';
import { leerEventos } from './leerEventos';

const URL_CHAT = '/api/chat';
const MAX_HISTORIA = 10;
const ERROR_GENERICO = 'El chat no pudo responder. Intenta de nuevo.';
const SIN_CONEXION = 'No hay conexión con el asistente. Revisa tu internet e intenta de nuevo.';

// Un error que el servidor explicó, ya en palabras para la persona. Cualquier otro viene del navegador y en inglés
// ("Failed to fetch"): se muestra SIN_CONEXION.
class ErrorDelServidor extends Error {}

// Estado del chat: si está disponible (la función responde y tiene clave), los mensajes, el envío y
// los pasos que el servidor va contando mientras trabaja ("Buscando datos: Dólar observado").
// Una respuesta tarda unos segundos, pero si los modelos gratuitos están saturados puede ser más: se puede detener.
// `detener` corta la petición y saca la pregunta sin responder; `reiniciar` además borra todo.
// `devuelta` es la pregunta que se detuvo o falló, para que el panel la deje otra vez en el cuadro.
const useChat = () => {
    const [activo, setActivo] = useState(false);
    const [mensajes, setMensajes] = useState([]);
    const [cargando, setCargando] = useState(false);
    const [pasos, setPasos] = useState([]);
    const [error, setError] = useState('');
    const [devuelta, setDevuelta] = useState(null);
    const ocupado = useRef(false);
    // La petición en curso, para poder cortarla.
    const enCurso = useRef(null);

    useEffect(() => {
        let vigente = true;
        fetch(URL_CHAT)
            .then((r) => (r.ok ? r.json() : { activo: false }))
            .then((estado) => { if (vigente) setActivo(Boolean(estado?.activo)); })
            .catch(() => { if (vigente) setActivo(false); });
        return () => { vigente = false; };
    }, []);

    const enviar = useCallback(async (texto) => {
        const pregunta = String(texto || '').trim();
        if (!pregunta || ocupado.current) return;
        ocupado.current = true;
        const controlador = new AbortController();
        enCurso.current = controlador;
        // La pregunta anterior que falló sigue a la vista: se reemplaza por esta, para no mandarla dos veces.
        const respondidos = mensajes.at(-1)?.rol === 'usuario' ? mensajes.slice(0, -1) : mensajes;
        const conversacion = [...respondidos, { rol: 'usuario', texto: pregunta }];
        setMensajes(conversacion);
        setCargando(true);
        setPasos([]);
        setError('');
        try {
            const respuesta = await fetch(URL_CHAT, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' },
                body: JSON.stringify({
                    mensajes: conversacion.slice(-MAX_HISTORIA).map(({ rol, texto: t }) => ({ rol, texto: t }))
                }),
                signal: controlador.signal
            });
            if (!respuesta.ok) {
                const datos = await respuesta.json().catch(() => ({}));
                throw new ErrorDelServidor(datos.error || ERROR_GENERICO);
            }
            let final = null;
            if (String(respuesta.headers.get('content-type') || '').includes('application/json')) {
                // Un servidor sin respuesta en vivo contesta todo junto, en JSON.
                const datos = await respuesta.json().catch(() => ({}));
                final = typeof datos.respuesta === 'string' ? { tipo: 'fin', ...datos } : { tipo: 'error', error: datos.error };
            } else {
                await leerEventos(respuesta, (evento) => {
                    if (evento.tipo === 'paso') setPasos((actuales) => [...actuales, evento.texto]);
                    if (evento.tipo === 'fin' || evento.tipo === 'error') final = evento;
                });
            }
            if (!final || final.tipo === 'error') throw new ErrorDelServidor(final?.error || ERROR_GENERICO);
            setMensajes((actuales) => [...actuales, {
                rol: 'asistente', texto: final.respuesta, consultas: final.consultas, graficos: final.graficos || [],
                documentos: final.documentos || [], nuevo: true
            }]);
        } catch (err) {
            // Si la persona la detuvo, no es un error: `detener` ya dejó todo como antes.
            if (!controlador.signal.aborted) {
                setError(err instanceof ErrorDelServidor ? err.message : SIN_CONEXION);
                setDevuelta({ texto: pregunta });
            }
        } finally {
            // Solo si sigue siendo la petición en curso (al detenerla, se libera de inmediato).
            if (enCurso.current === controlador) {
                enCurso.current = null;
                ocupado.current = false;
                setCargando(false);
            }
        }
    }, [mensajes]);

    // Corta la petición en curso, saca la pregunta que quedó sin respuesta y libera el chat.
    const detener = useCallback(() => {
        if (!enCurso.current) return;
        enCurso.current.abort();
        enCurso.current = null;
        ocupado.current = false;
        setCargando(false);
        setPasos([]);
        const ultimo = mensajes.at(-1);
        if (ultimo?.rol !== 'usuario') return;
        setMensajes(mensajes.slice(0, -1));
        setDevuelta({ texto: ultimo.texto });
    }, [mensajes]);

    const reiniciar = useCallback(() => {
        detener();
        setMensajes([]);
        setPasos([]);
        setError('');
        setDevuelta(null);
    }, [detener]);

    return { activo, mensajes, cargando, pasos, error, devuelta, enviar, detener, reiniciar };
};

export default useChat;
