// Función de Vercel en /api/chat: recibe la conversación del sitio, la responde con el modelo y las
// herramientas de api/_lib/ y devuelve el texto.
//
//   GET  /api/chat  -> { activo }  (el sitio muestra el chat solo si hay clave configurada)
//   POST /api/chat  { mensajes: [{ rol: 'usuario' | 'asistente', texto }] }
//                   -> { respuesta, consultas: [{ herramienta, entrada, ok }] }
//
// Variables de entorno (en Vercel: Settings > Environment Variables; nunca en el repositorio):
//   ANTHROPIC_API_KEY  clave de la API de Anthropic (obligatoria)
//   CHAT_MODELO        modelo a usar (opcional; por defecto claude-opus-5-5)
import Anthropic from '@anthropic-ai/sdk';
import { conversar, MODELO_POR_DEFECTO } from './_lib/conversar.js';
import { crearFuente, leerDelDisco } from './_lib/datos.js';
import { limitar } from './_lib/limites.js';
import { validarMensajes } from './_lib/mensajes.js';

const fuente = crearFuente(leerDelDisco);

const responder = (res, estado, cuerpo) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(estado).json(cuerpo);
};

const fechaDeChile = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());

export default async function handler(req, res) {
    const activo = Boolean(process.env.ANTHROPIC_API_KEY);
    if (req.method === 'GET') return responder(res, 200, { activo });
    if (req.method !== 'POST') return responder(res, 405, { error: 'Método no permitido.' });
    if (!activo) return responder(res, 503, { error: 'El chat no está disponible por ahora.' });

    const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'desconocida';
    if (!limitar(ip)) {
        return responder(res, 429, { error: 'Hiciste muchas preguntas seguidas. Espera unos minutos y vuelve a intentarlo.' });
    }

    const { mensajes, error } = validarMensajes(req.body?.mensajes);
    if (error) return responder(res, 400, { error });

    try {
        const resultado = await conversar({
            cliente: new Anthropic(),
            fuente,
            mensajes,
            modelo: process.env.CHAT_MODELO || MODELO_POR_DEFECTO,
            hoy: fechaDeChile()
        });
        return responder(res, 200, resultado);
    } catch (err) {
        // El SDK ya reintenta lo que vale la pena reintentar; aquí solo se elige el mensaje.
        if (err instanceof Anthropic.RateLimitError || err instanceof Anthropic.InternalServerError) {
            console.error('Chat: servicio saturado', err.status, err.message);
            return responder(res, 503, { error: 'El chat tiene mucha demanda en este momento. Intenta en un rato.' });
        }
        if (err instanceof Anthropic.APIError) {
            console.error('Chat: error de la API', err.status, err.message);
            return responder(res, 502, { error: 'El chat no pudo responder. Intenta de nuevo.' });
        }
        console.error('Chat: error inesperado', err);
        return responder(res, 500, { error: 'El chat no pudo responder. Intenta de nuevo.' });
    }
}
