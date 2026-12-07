import { useEffect, useRef, useState } from 'react';
import { MessageCircle, Send, X } from 'lucide-react';
import useChat from './useChat';
import { datosConsultados, formatoRespuesta } from './formatoRespuesta';

const EJEMPLOS = [
    '¿Cómo va la inflación?',
    '¿Qué región tiene el mayor PIB per cápita?',
    '¿Cuánto ha subido el dólar este año?',
    '¿Cómo está el semáforo de la economía?'
];

const Partes = ({ partes }) => partes.map((parte, i) => (
    parte.negrita ? <strong key={i}>{parte.texto}</strong> : <span key={i}>{parte.texto}</span>
));

const Respuesta = ({ texto }) => formatoRespuesta(texto).map((bloque, i) => (
    bloque.tipo === 'lista'
        ? <ul key={i}>{bloque.items.map((item, j) => <li key={j}><Partes partes={item} /></li>)}</ul>
        : <p key={i}><Partes partes={bloque.partes} /></p>
));

// Botón flotante y ventana de chat. Solo aparece si /api/chat está activo (hay clave configurada).
const ChatWidget = () => {
    const { activo, mensajes, cargando, error, enviar, reiniciar } = useChat();
    const [abierto, setAbierto] = useState(false);
    const [borrador, setBorrador] = useState('');
    const finRef = useRef(null);

    useEffect(() => {
        finRef.current?.scrollIntoView({ block: 'end' });
    }, [abierto, mensajes, cargando, error]);

    if (!activo) return null;

    const mandar = (texto) => {
        if (!texto.trim() || cargando) return;
        enviar(texto);
        setBorrador('');
    };

    if (!abierto) {
        return (
            <button type="button" className="chat-launcher" onClick={() => setAbierto(true)}>
                <MessageCircle size={18} aria-hidden="true" />
                Pregúntale a los datos
            </button>
        );
    }

    return (
        <section className="chat-panel" aria-label="Asistente de datos">
            <header className="chat-header">
                <div>
                    <h2 className="chat-title">Asistente de datos</h2>
                    <p className="chat-subtitle">Responde con los datos de Chileconomics</p>
                </div>
                <div className="chat-header-actions">
                    {mensajes.length ? (
                        <button type="button" className="chat-link" onClick={reiniciar} disabled={cargando}>Nueva conversación</button>
                    ) : null}
                    <button type="button" className="chat-close" onClick={() => setAbierto(false)} aria-label="Cerrar chat">
                        <X size={18} aria-hidden="true" />
                    </button>
                </div>
            </header>

            <div className="chat-body" aria-live="polite">
                {!mensajes.length ? (
                    <div className="chat-empty">
                        <p>Pregunta por inflación, crecimiento, empleo, regiones, dólar, tasas, finanzas públicas o proyecciones.</p>
                        <div className="chat-examples">
                            {EJEMPLOS.map((ejemplo) => (
                                <button key={ejemplo} type="button" className="chat-example" onClick={() => mandar(ejemplo)}>
                                    {ejemplo}
                                </button>
                            ))}
                        </div>
                    </div>
                ) : null}
                {mensajes.map((mensaje, i) => (
                    <div key={i} className={`chat-message chat-message--${mensaje.rol}`}>
                        {mensaje.rol === 'asistente' ? <Respuesta texto={mensaje.texto} /> : <p>{mensaje.texto}</p>}
                        {mensaje.rol === 'asistente' && datosConsultados(mensaje.consultas).length ? (
                            <p className="chat-sources">Datos consultados: {datosConsultados(mensaje.consultas).join(', ')}</p>
                        ) : null}
                    </div>
                ))}
                {cargando ? <div className="chat-message chat-message--asistente chat-typing">Buscando los datos…</div> : null}
                {error ? <div className="chat-error" role="alert">{error}</div> : null}
                <div ref={finRef} />
            </div>

            <form
                className="chat-form"
                onSubmit={(event) => {
                    event.preventDefault();
                    mandar(borrador);
                }}
            >
                <textarea
                    className="chat-input"
                    value={borrador}
                    onChange={(event) => setBorrador(event.target.value)}
                    onKeyDown={(event) => {
                        if (event.key === 'Enter' && !event.shiftKey) {
                            event.preventDefault();
                            mandar(borrador);
                        }
                    }}
                    placeholder="Escribe tu pregunta…"
                    rows={2}
                    maxLength={1000}
                    aria-label="Tu pregunta"
                />
                <button type="submit" className="chat-send" disabled={cargando || !borrador.trim()} aria-label="Enviar">
                    <Send size={16} aria-hidden="true" />
                </button>
            </form>
            <p className="chat-disclaimer">
                Respuestas generadas con IA a partir de los datos del sitio. Pueden tener errores: revisa las cifras en cada sección. Tus preguntas y la conversación se envían a un proveedor externo de IA (vía OpenRouter), que puede guardarlas o usarlas para entrenar sus modelos: no escribas datos personales.
            </p>
        </section>
    );
};

export default ChatWidget;
