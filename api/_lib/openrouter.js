// Conexión con OpenRouter (https://openrouter.ai), un servicio que da acceso a muchos modelos de IA
// con una sola clave, entre ellos modelos gratuitos (los que terminan en ":free").
//
// `crearLlamada` devuelve una función que envía una petición al modelo y entrega la respuesta. Se
// separa de conversar.js para que las pruebas puedan reemplazarla por una falsa y no usen internet.

const URL_OPENROUTER = 'https://openrouter.ai/api/v1/chat/completions';

// Modelos gratuitos que aceptan herramientas, en orden de preferencia. Si el primero falla (sin cupo,
// caído, saturado), OpenRouter prueba el siguiente dentro de la misma llamada. "openrouter/free" elige
// al azar algún modelo gratuito que acepte herramientas. Para cambiarlos sin tocar código, usar la
// variable CHAT_MODELOS en Vercel (separados por coma).
export const MODELOS_POR_DEFECTO = [
    'google/gemma-4-31b-it:free',
    'nvidia/nemotron-3-ultra-550b-a55b:free',
    'openrouter/free'
];

// Lee la lista de modelos de la variable CHAT_MODELOS ("a, b, c"); si está vacía, la de arriba.
export const modelosDesde = (texto) => {
    const lista = String(texto || '').split(',').map((m) => m.trim()).filter(Boolean);
    return lista.length ? lista : MODELOS_POR_DEFECTO;
};

// Error de OpenRouter con su código HTTP (429 = sin cupo, 402 = sin saldo, 5xx = caído...).
export class ErrorDelModelo extends Error {
    constructor(estado, mensaje) {
        super(mensaje);
        this.name = 'ErrorDelModelo';
        this.estado = estado;
    }
}

/**
 * @param {object} opciones
 * @param {string}   opciones.clave    OPENROUTER_API_KEY
 * @param {string[]} opciones.modelos  modelos en orden de preferencia
 * @param {Function} [opciones.fetch]  para pruebas
 * @returns {(cuerpo: object, signal?: AbortSignal) => Promise<object>}
 */
export const crearLlamada = ({ clave, modelos, fetch: pedir = globalThis.fetch }) => async (cuerpo, signal) => {
    const respuesta = await pedir(URL_OPENROUTER, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${clave}`,
            'Content-Type': 'application/json',
            // Opcionales: identifican al sitio en las estadísticas de OpenRouter.
            'HTTP-Referer': 'https://chileconomics.cl',
            'X-Title': 'Chileconomics'
        },
        body: JSON.stringify({ model: modelos[0], models: modelos, ...cuerpo }),
        signal
    });
    // Se lee como texto primero: si no es JSON válido (respuesta cortada o vacía), el error muestra
    // el comienzo de lo que llegó, para entender qué pasó en los registros de Vercel.
    const texto = await respuesta.text();
    let datos = null;
    try {
        datos = JSON.parse(texto);
    } catch {
        datos = null;
    }
    if (!respuesta.ok || !datos || datos.error) {
        const estado = Number(datos?.error?.code) || (respuesta.ok ? 502 : respuesta.status);
        // Solo datos de diagnóstico, nunca el contenido de la conversación: el mensaje de error, o si la
        // respuesta no se pudo leer, su largo y cómo empieza (los primeros caracteres del JSON).
        const detalle = datos?.error
            ? datos.error.message || 'sin mensaje'
            : `OpenRouter respondió ${respuesta.status} sin JSON válido (${texto.length} caracteres; empieza con ${JSON.stringify(texto.trim().slice(0, 40))})`;
        throw new ErrorDelModelo(estado, detalle);
    }
    return datos;
};
