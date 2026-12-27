import { useState } from 'react';
import { EJEMPLOS, useAsistente } from './asistenteContexto';

// Cuadro de preguntas de la portada: Enter abre el asistente con la pregunta ya enviada. Solo aparece si está activo.
const CampoPregunta = () => {
    const { activo, abrir, cargando } = useAsistente();
    const [texto, setTexto] = useState('');
    if (!activo) return null;

    // Si el asistente sigue respondiendo otra pregunta, el texto se queda en el cuadro para enviarlo después.
    const enviar = (pregunta) => {
        if (abrir(pregunta)) setTexto('');
    };

    return (
        <section className="campo-pregunta" aria-label="Pregúntale a los datos">
            <form
                onSubmit={(event) => {
                    event.preventDefault();
                    if (texto.trim()) enviar(texto);
                    else abrir();
                }}
            >
                <input
                    type="text"
                    value={texto}
                    onChange={(event) => setTexto(event.target.value)}
                    placeholder="¿Qué quieres saber de la economía?"
                    aria-label="Tu pregunta"
                    maxLength={1000}
                />
                <button type="submit">Preguntar</button>
            </form>
            <div className="campo-pregunta-pie">
                <ul>
                    {EJEMPLOS.slice(0, 3).map((ejemplo) => (
                        <li key={ejemplo}>
                            <button type="button" onClick={() => enviar(ejemplo)} disabled={cargando}>{ejemplo}</button>
                        </li>
                    ))}
                </ul>
                <p>
                    Responde una IA con los datos del sitio. La pregunta se envía a un proveedor externo (vía OpenRouter),
                    que puede guardarla, y Chileconomics la guarda hasta 30 días después de tu última pregunta para mejorar el chat
                    (algunas aparecen, sin nombre, en una revisión pública semanal): no escribas datos personales.
                </p>
            </div>
        </section>
    );
};

export default CampoPregunta;
