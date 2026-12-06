// La conversación con el modelo: se le pasa la pregunta y el menú de herramientas; cuando pide una
// herramienta, este código la corre con los datos de gold y le devuelve el resultado; se repite hasta
// que el modelo responde con texto (como máximo MAX_VUELTAS veces).
import { DEFINICIONES, ejecutarHerramienta } from './herramientas.js';
import { INSTRUCCIONES } from './instrucciones.js';

export const MODELO_POR_DEFECTO = 'claude-opus-5-5';
export const MAX_VUELTAS = 6;
const MAX_TOKENS = 2000;

// Modelos que aceptan "fallbacks": si el modelo rechaza una pregunta por seguridad, la API la reintenta
// con otro modelo dentro de la misma llamada.
const CON_RESPALDO = new Set(['claude-opus-5-5', 'claude-opus-5', 'claude-fable-5-2', 'claude-fable-5-1', 'claude-sonnet-5-5']);

const NO_PUEDO = 'No puedo responder esa pregunta. Prueba preguntando por algún dato de la economía chilena.';
const SIN_RESPUESTA = 'No alcancé a armar una respuesta. Prueba con una pregunta más concreta.';

const textoDe = (contenido) => contenido
    .filter((bloque) => bloque.type === 'text')
    .map((bloque) => bloque.text)
    .join('\n')
    .trim();

// Resultado de una herramienta como bloque tool_result (con is_error si falló, para que el modelo lo
// lea y corrija la pregunta en vez de inventar).
const resultadoHerramienta = (bloque, fuente) => {
    const { ok, resultado, error } = ejecutarHerramienta(bloque.name, bloque.input, fuente);
    return {
        consulta: { herramienta: bloque.name, entrada: bloque.input, ok },
        bloque: {
            type: 'tool_result',
            tool_use_id: bloque.id,
            content: ok ? JSON.stringify(resultado) : error,
            ...(ok ? {} : { is_error: true })
        }
    };
};

/**
 * Responde una conversación.
 * @param {object} opciones
 * @param {object} opciones.cliente  cliente de la API de Anthropic (new Anthropic())
 * @param {object} opciones.fuente   acceso a gold (crearFuente)
 * @param {Array}  opciones.mensajes [{ role: 'user' | 'assistant', content: string }], el último del usuario
 * @param {string} [opciones.modelo]
 * @param {string} [opciones.hoy]    fecha AAAA-MM-DD
 * @returns {Promise<{respuesta: string, consultas: Array}>}
 */
export const conversar = async ({ cliente, fuente, mensajes, modelo = MODELO_POR_DEFECTO, hoy }) => {
    const historial = [...mensajes];
    const consultas = [];
    const respaldo = CON_RESPALDO.has(modelo)
        ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }
        : {};

    for (let vuelta = 1; vuelta <= MAX_VUELTAS; vuelta += 1) {
        const ultima = vuelta === MAX_VUELTAS;
        const respuesta = await cliente.beta.messages.create({
            model: modelo,
            max_tokens: MAX_TOKENS,
            // Las instrucciones (y antes, las herramientas) quedan en caché; la fecha va después.
            system: [
                { type: 'text', text: INSTRUCCIONES, cache_control: { type: 'ephemeral' } },
                { type: 'text', text: `Hoy es ${hoy}.` }
            ],
            tools: DEFINICIONES,
            // En la última vuelta ya no puede pedir herramientas: tiene que responder con lo que tiene.
            ...(ultima ? { tool_choice: { type: 'none' } } : {}),
            // Preguntas de datos: esfuerzo bajo basta y responde más rápido.
            output_config: { effort: 'low' },
            messages: historial,
            ...respaldo
        });

        if (respuesta.stop_reason === 'refusal') return { respuesta: NO_PUEDO, consultas };

        const pedidas = respuesta.content.filter((bloque) => bloque.type === 'tool_use');
        if (respuesta.stop_reason !== 'tool_use' || !pedidas.length) {
            return { respuesta: textoDe(respuesta.content) || SIN_RESPUESTA, consultas };
        }

        // Se devuelve el turno completo del modelo, sin cambios, y todos los resultados en un solo mensaje.
        historial.push({ role: 'assistant', content: respuesta.content });
        const resultados = pedidas.map((bloque) => resultadoHerramienta(bloque, fuente));
        consultas.push(...resultados.map((r) => r.consulta));
        historial.push({ role: 'user', content: resultados.map((r) => r.bloque) });
    }
    return { respuesta: SIN_RESPUESTA, consultas };
};
