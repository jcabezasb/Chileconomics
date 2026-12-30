// Tope de preguntas al día para todo el sitio (todas las personas juntas), para que el chat nunca
// gaste más que una parte fija del cupo diario de OpenRouter.
//
// Por qué hace falta una base de datos: en Vercel pueden correr varias copias de la función a la vez y
// cada una olvida todo al apagarse. Si cada copia contara en su memoria, el tope no se respetaría.
// Por eso el contador vive en Redis, una base de datos chica (una "pizarra" que todas las copias
// leen y anotan). Sirven dos formas de conectarse, según qué base se agregó en Vercel:
//   REDIS_URL                            Redis (Marketplace de Vercel > Redis); usa el paquete "redis"
//   KV_REST_API_URL y KV_REST_API_TOKEN  Upstash, por su API REST con fetch
//                                        (o UPSTASH_REDIS_REST_URL y UPSTASH_REDIS_REST_TOKEN)
//   CHAT_PREGUNTAS_DIARIAS               tope opcional; por defecto PREGUNTAS_DIARIAS
export const PREGUNTAS_DIARIAS = 50;

export const topeDesde = (texto) => {
    const n = Number.parseInt(texto, 10);
    return Number.isFinite(n) && n >= 0 ? n : PREGUNTAS_DIARIAS;
};

// Los contadores reciben el día y cuánto sumar: 1 al llegar una pregunta, -1 para devolverla (ver devolverCupo).

// Contador en Upstash: suma a la cuenta del día y la entrega. La clave expira sola en 2 días.
export const contadorUpstash = ({ url, token, fetch: pedir = fetch }) => async (dia, cuanto = 1) => {
    const clave = `chat:preguntas:${dia}`;
    const res = await pedir(`${url.replace(/\/$/, '')}/pipeline`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify([[cuanto > 0 ? 'INCR' : 'DECR', clave], ['EXPIRE', clave, '172800']]),
        signal: AbortSignal.timeout(5000)
    });
    if (!res.ok) throw new Error(`Upstash respondió ${res.status}`);
    const [incr] = await res.json();
    if (typeof incr?.result !== 'number') throw new Error('Upstash no entregó la cuenta');
    return incr.result;
};

// Contador en Redis por conexión directa (REDIS_URL). La conexión se abre una vez por copia de la
// función y se reutiliza en las preguntas siguientes.
// Cierra un cliente sin fallar: en node-redis, destroy() lanza un error si el cliente ya estaba cerrado.
const cerrar = (cliente) => {
    try {
        if (cliente?.isOpen) cliente.destroy();
    } catch {
        // ya estaba cerrado
    }
};

// Una conexión que quedó abierta de una pregunta anterior puede estar muerta sin que se note (la función estuvo congelada, o la
// red la olvidó). Por eso se le espera poco (plazoReusadaMs) y, si no contesta, se intenta una vez más con una nueva. Si la
// primera sí alcanzó a contar, esa pregunta cuenta doble: es preferible a no responderla.
export const contadorRedis = ({ url, crear, plazoMs = 4000, plazoReusadaMs = 1500, plazoReintentoMs = 3000 }) => {
    let conexion = null;
    const intentar = async (dia, cuanto, plazo) => {
        const clave = `chat:preguntas:${dia}`;
        if (!conexion) {
            // Si no logra conectarse tras 2 reintentos, se rinde (y el chat avisa) en vez de esperar sin fin.
            const cliente = crear({ url, socket: { connectTimeout: 5000, reconnectStrategy: (n) => (n > 2 ? new Error('Redis no responde') : 500) } });
            cliente.on('error', (err) => console.error('Chat: error de Redis', err?.message));
            conexion = cliente.connect().catch((err) => {
                conexion = null;
                throw err;
            });
        }
        // Si Redis no contesta a tiempo, se cierra esta conexión: la próxima pregunta abre otra.
        let reloj;
        const vence = new Promise((_, rechazar) => {
            reloj = setTimeout(() => rechazar(new Error('Redis no respondió a tiempo')), plazo);
        });
        const pendiente = conexion;
        try {
            const cliente = await Promise.race([pendiente, vence]);
            const suma = cuanto > 0 ? cliente.multi().incr(clave) : cliente.multi().decr(clave);
            const [cuenta] = await Promise.race([suma.expire(clave, 172800).exec(), vence]);
            return Number(cuenta);
        } catch (err) {
            if (conexion === pendiente) conexion = null;
            pendiente.then(cerrar, () => {});
            throw err;
        } finally {
            clearTimeout(reloj);
        }
    };
    return async (dia, cuanto = 1) => {
        // Si una conexión anterior se cerró (Redis se cayó y se agotaron los reintentos), se descarta
        // y se abre una nueva.
        if (conexion) {
            const anterior = await conexion.catch(() => null);
            if (!anterior?.isOpen) conexion = null;
        }
        if (!conexion) return intentar(dia, cuanto, plazoMs);
        try {
            return await intentar(dia, cuanto, plazoReusadaMs);
        } catch (err) {
            console.warn('Chat: la conexión a Redis que estaba abierta no respondió; se abre otra.', err?.message);
            return intentar(dia, cuanto, plazoReintentoMs);
        }
    };
};

// Contador en memoria: solo para desarrollo local o mientras no se conecta Upstash. Es aproximado
// (cada copia de la función cuenta por su lado).
export const contadorEnMemoria = () => {
    const cuentas = new Map();
    return async (dia, cuanto = 1) => {
        const n = Math.max(0, (cuentas.get(dia) || 0) + cuanto);
        cuentas.clear();
        cuentas.set(dia, n);
        return n;
    };
};

export const contadorDesdeEntorno = (env = process.env, crearRedis = null) => {
    if (env.REDIS_URL && crearRedis) return { contar: contadorRedis({ url: env.REDIS_URL, crear: crearRedis }), compartido: true };
    const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
    const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
    if (url && token) return { contar: contadorUpstash({ url, token }), compartido: true };
    return { contar: contadorEnMemoria(), compartido: false };
};

const PLAZO_CONTADOR_MS = 5000;

// ¿Queda cupo hoy? Anota la pregunta y responde:
//   'si'       la pregunta cabe en el tope del día
//   'agotado'  ya se respondieron todas las preguntas de hoy
//   'falla'    no se pudo contar (Redis caído o lento). El chat no responde: es preferible apagarlo
//              un rato que arriesgar el cupo de OpenRouter.
export const quedaCupo = async ({ contar, dia, tope, plazoMs = PLAZO_CONTADOR_MS }) => {
    let reloj;
    const plazo = new Promise((_, rechazar) => {
        reloj = setTimeout(() => rechazar(new Error('el contador tardó demasiado')), plazoMs);
    });
    try {
        return (await Promise.race([contar(dia), plazo])) <= tope ? 'si' : 'agotado';
    } catch (err) {
        console.error('Chat: no se pudo leer el cupo diario', err?.message);
        return 'falla';
    } finally {
        clearTimeout(reloj);
    }
};

// Devuelve al cupo del día una pregunta que ningún modelo alcanzó a responder: así una caída de OpenRouter no se lleva las
// preguntas de hoy. Nunca falla: si no se puede, la pregunta queda contada.
export const devolverCupo = async ({ contar, dia, plazoMs = PLAZO_CONTADOR_MS }) => {
    let reloj;
    const plazo = new Promise((_, rechazar) => {
        reloj = setTimeout(() => rechazar(new Error('el contador tardó demasiado')), plazoMs);
    });
    try {
        await Promise.race([contar(dia, -1), plazo]);
    } catch (err) {
        console.error('Chat: no se pudo devolver la pregunta al cupo diario', err?.message);
    } finally {
        clearTimeout(reloj);
    }
};
