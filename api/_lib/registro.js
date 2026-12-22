// Registro de conversaciones del chat: una entrada por pregunta, guardada en Redis por 30 días, para
// revisar cada semana qué falló y por qué (el resumen lo arma .github/workflows/registro-chat.yml).
//
// Cómo se guarda: una lista de Redis por día (UTC), `chat:registro:AAAA-MM-DD`, con un JSON por
// pregunta. La lista vence sola DIAS_REGISTRO días después del inicio de ese día, así ninguna
// entrada queda guardada más de 30 días. Usa la misma base que el tope diario (cupoDiario.js):
//   REDIS_URL                            Redis por conexión directa (paquete "redis")
//   KV_REST_API_URL y KV_REST_API_TOKEN  Upstash por su API REST (o UPSTASH_REDIS_REST_URL/_TOKEN)
// Sin Redis no se guarda nada (chat.js lo avisa en el log). Guardar nunca rompe la respuesta: si
// falla o tarda más de PLAZO_REGISTRO_MS, se anota en el log y el chat sigue.
import { randomUUID } from 'node:crypto';
import { NO_PUEDO, SIN_RESPUESTA } from './conversar.js';
import { ErrorDelModelo } from './openrouter.js';

export const DIAS_REGISTRO = 30;
export const PREFIJO_REGISTRO = 'chat:registro:';
export const PLAZO_REGISTRO_MS = 1500;
// Topes de largo, para que 30 días de registro quepan holgados en un plan gratuito de Redis. La
// pregunta va completa (el sitio ya la limita a 1000 caracteres); las respuestas anteriores del
// historial se acortan porque cada una quedó completa en su propia entrada.
export const MAX_RESPUESTA = 4000;
export const MAX_HISTORIAL_ASISTENTE = 500;
export const MAX_ERROR = 300;

const DIA_MS = 24 * 60 * 60 * 1000;

// Lista del día (UTC) de una fecha y el momento (en segundos) en que vence.
export const claveDelDia = (fecha) => `${PREFIJO_REGISTRO}${fecha.toISOString().slice(0, 10)}`;
export const venceEn = (fecha) => {
    const inicioDelDia = Date.UTC(fecha.getUTCFullYear(), fecha.getUTCMonth(), fecha.getUTCDate());
    return Math.floor((inicioDelDia + DIAS_REGISTRO * DIA_MS) / 1000);
};

// Cómo terminó una pregunta que llegó al modelo.
export const resultadoDeRespuesta = (respuesta) => {
    if (respuesta === SIN_RESPUESTA) return 'sin_respuesta';
    if (respuesta === NO_PUEDO) return 'no_puede';
    return 'respondio';
};
export const resultadoDeError = (err) => {
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') return 'tiempo_agotado';
    if (err instanceof ErrorDelModelo && (err.estado === 429 || err.estado === 402)) return 'limite_modelos';
    if (err instanceof ErrorDelModelo) return 'error_modelo';
    return 'error';
};

const acortar = (texto, max) => (typeof texto === 'string' && texto.length > max ? `${texto.slice(0, max)}…` : texto);

/**
 * Arma la entrada de una pregunta.
 * @param {object} datos
 * @param {number} datos.inicio     Date.now() al recibir la pregunta
 * @param {string} datos.resultado  'respondio', 'sin_respuesta', 'no_puede', 'detenida', 'tiempo_agotado',
 *                                  'limite_modelos', 'error_modelo', 'error', 'cupo_agotado' o 'cupo_no_disponible'
 * @param {Array}  [datos.mensajes] la conversación validada ([{ role, content }]), la última es la pregunta
 * @param {string} [datos.respuesta]
 * @param {Array}  [datos.consultas] herramientas pedidas ([{ herramienta, entrada, ok }])
 * @param {string} [datos.modelo]
 * @param {Error}  [datos.error]
 * @param {string} [datos.entorno]  production, preview o development (VERCEL_ENV)
 * @param {number} [datos.ahora]
 */
export const armarEntrada = ({ inicio, resultado, mensajes = [], respuesta = null, consultas = [], modelo = null, error = null, entorno = null, ahora = Date.now() }) => {
    const ultimo = mensajes[mensajes.length - 1];
    return {
        id: randomUUID(),
        fecha: new Date(inicio).toISOString(),
        entorno,
        resultado,
        pregunta: ultimo?.role === 'user' ? ultimo.content : null,
        historial: mensajes.slice(0, -1).map(({ role, content }) => role === 'user'
            ? { rol: 'usuario', texto: content }
            : { rol: 'asistente', texto: acortar(content, MAX_HISTORIAL_ASISTENTE) }),
        respuesta: acortar(respuesta, MAX_RESPUESTA),
        duracion_ms: Math.max(0, ahora - inicio),
        modelo,
        consultas: consultas.map(({ herramienta, entrada, ok }) => ({ herramienta, entrada, ok })),
        error: error ? { tipo: String(error.estado || error.name || 'Error'), mensaje: acortar(String(error.message || ''), MAX_ERROR) } : null
    };
};

// Guardar en Upstash: agrega la entrada a la lista del día y le pone el vencimiento.
export const guardarUpstash = ({ url, token, fetch: pedir = fetch }) => async (entrada, fecha) => {
    const clave = claveDelDia(fecha);
    const res = await pedir(`${url.replace(/\/$/, '')}/pipeline`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify([['RPUSH', clave, JSON.stringify(entrada)], ['EXPIREAT', clave, String(venceEn(fecha))]]),
        signal: AbortSignal.timeout(PLAZO_REGISTRO_MS)
    });
    if (!res.ok) throw new Error(`Upstash respondió ${res.status}`);
    // Upstash responde 200 aunque falle un comando: el error viene en el resultado de cada uno. Si solo
    // falla el vencimiento también hay que saberlo, porque esa lista no se borraría sola.
    const resultados = await res.json();
    const fallo = Array.isArray(resultados) ? resultados.find((r) => r?.error) : resultados;
    if (fallo?.error) throw new Error(`Upstash rechazó el registro: ${fallo.error}`);
    if (!Array.isArray(resultados) || resultados.length !== 2) throw new Error('Upstash entregó una respuesta inesperada');
};

// Guardar en Redis por conexión directa (REDIS_URL). Como en cupoDiario.js, la conexión se abre una
// vez por copia de la función; si se cerró, falló o no contestó a tiempo, la siguiente pregunta abre otra.
export const guardarRedis = ({ url, crear, plazoMs = PLAZO_REGISTRO_MS }) => {
    let conexion = null;
    return async (entrada, fecha) => {
        if (conexion) {
            // Mientras se espera, otra pregunta pudo abrir una conexión nueva: esa no se descarta.
            const previa = conexion;
            const anterior = await previa.catch(() => null);
            if (conexion === previa && !anterior?.isOpen) conexion = null;
        }
        if (!conexion) {
            const cliente = crear({ url, socket: { connectTimeout: 5000, reconnectStrategy: (n) => (n > 2 ? new Error('Redis no responde') : 500) } });
            cliente.on('error', (err) => console.error('Chat: error de Redis (registro)', err?.message));
            conexion = cliente.connect().catch((err) => {
                conexion = null;
                throw err;
            });
        }
        const pendiente = conexion;
        let reloj;
        const vence = new Promise((_, rechazar) => {
            reloj = setTimeout(() => rechazar(new Error('Redis no guardó a tiempo')), plazoMs);
        });
        try {
            const cliente = await Promise.race([pendiente, vence]);
            const clave = claveDelDia(fecha);
            await Promise.race([cliente.multi().rPush(clave, JSON.stringify(entrada)).expireAt(clave, venceEn(fecha)).exec(), vence]);
        } catch (err) {
            if (conexion === pendiente) conexion = null;
            pendiente.then((c) => { try { if (c?.isOpen) c.destroy(); } catch { /* ya cerrado */ } }, () => {});
            throw err;
        } finally {
            clearTimeout(reloj);
        }
    };
};

export const registroDesdeEntorno = (env = process.env, crearRedis = null) => {
    if (env.REDIS_URL && crearRedis) return { guardar: guardarRedis({ url: env.REDIS_URL, crear: crearRedis }), activo: true };
    const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
    const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
    if (url && token) return { guardar: guardarUpstash({ url, token }), activo: true };
    return { guardar: null, activo: false };
};

// Anota una entrada sin fallar nunca: si no hay dónde guardar, no hace nada; si guardar falla o tarda
// más de plazoMs, lo dice en el log y sigue. La lista y su vencimiento son los del día en que llegó la
// pregunta (entrada.fecha), aunque termine de responderse pasada la medianoche.
export const anotar = async ({ guardar, entrada, fecha = entrada?.fecha ? new Date(entrada.fecha) : new Date(), plazoMs = PLAZO_REGISTRO_MS }) => {
    if (!guardar) return false;
    let reloj;
    const plazo = new Promise((_, rechazar) => {
        reloj = setTimeout(() => rechazar(new Error('el registro tardó demasiado')), plazoMs);
    });
    try {
        await Promise.race([guardar(entrada, fecha), plazo]);
        return true;
    } catch (err) {
        console.error('Chat: no se pudo guardar el registro', err?.message);
        return false;
    } finally {
        clearTimeout(reloj);
    }
};
