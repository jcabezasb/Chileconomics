import { useState } from 'react';
import { ArrowUp, Sparkles } from 'lucide-react';
import { ATAJO, EJEMPLOS, useAsistente } from './asistenteContexto';

// Cuadro grande de la portada, al estilo de un buscador: escribir y Enter abre el asistente con la
// pregunta ya enviada. Solo aparece si el asistente está activo.
const BarraPregunta = () => {
    const { activo, abrir, cargando } = useAsistente();
    const [texto, setTexto] = useState('');
    if (!activo) return null;

    // Si el asistente sigue respondiendo otra pregunta, el texto se queda en el cuadro para enviarlo después.
    const enviar = (pregunta) => {
        if (abrir(pregunta)) setTexto('');
    };

    return (
        <div className="barra-pregunta">
            <form
                className="barra-pregunta-campo"
                onSubmit={(event) => {
                    event.preventDefault();
                    if (texto.trim()) enviar(texto);
                    else abrir();
                }}
            >
                <Sparkles className="barra-pregunta-icono" size={18} aria-hidden="true" />
                <input
                    type="text"
                    value={texto}
                    onChange={(event) => setTexto(event.target.value)}
                    placeholder="Pregúntale a la economía chilena…"
                    aria-label="Pregúntale a los datos"
                    maxLength={1000}
                />
                <kbd className="asistente-tecla">{ATAJO}</kbd>
                <button type="submit" className="asistente-enviar" aria-label="Preguntar">
                    <ArrowUp size={18} aria-hidden="true" />
                </button>
            </form>
            <p className="barra-pregunta-aviso">
                Responde una IA con los datos del sitio. La pregunta se envía a un proveedor externo (vía OpenRouter),
                que puede guardarla, y Chileconomics la guarda hasta 30 días después de tu última pregunta para mejorar el chat
                (algunas aparecen, sin nombre, en una revisión pública semanal): no escribas datos personales.
            </p>
            <div className="barra-pregunta-ejemplos">
                {EJEMPLOS.slice(0, 3).map((ejemplo) => (
                    <button key={ejemplo} type="button" className="asistente-pildora" onClick={() => enviar(ejemplo)} disabled={cargando}>
                        {ejemplo}
                    </button>
                ))}
            </div>
        </div>
    );
};

export default BarraPregunta;
