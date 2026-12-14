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

// Contador en Upstash: suma 1 a la cuenta del día y la entrega. La clave expira sola en 2 días.
export const contadorUpstash = ({ url, token, fetch: pedir = fetch }) => async (dia) => {
    const clave = `chat:preguntas:${dia}`;
    const res = await pedir(`${url.replace(/\/$/, '')}/pipeline`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify([['INCR', clave], ['EXPIRE', clave, '172800']]),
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

export const contadorRedis = ({ url, crear, plazoMs = 4000 }) => {
    let conexion = null;
    return async (dia) => {
        const clave = `chat:preguntas:${dia}`;
        // Si una conexión anterior se cerró (Redis se cayó y se agotaron los reintentos), se descarta
        // y se abre una nueva.
        if (conexion) {
            const anterior = await conexion.catch(() => null);
            if (!anterior?.isOpen) conexion = null;
        }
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
            reloj = setTimeout(() => rechazar(new Error('Redis no respondió a tiempo')), plazoMs);
        });
        const pendiente = conexion;
        try {
            const cliente = await Promise.race([pendiente, vence]);
            const [cuenta] = await Promise.race([cliente.multi().incr(clave).expire(clave, 172800).exec(), vence]);
            return Number(cuenta);
        } catch (err) {
            if (conexion === pendiente) conexion = null;
            pendiente.then(cerrar, () => {});
            throw err;
        } finally {
            clearTimeout(reloj);
        }
    };
};

// Contador en memoria: solo para desarrollo local o mientras no se conecta Upstash. Es aproximado
// (cada copia de la función cuenta por su lado).
export const contadorEnMemoria = () => {
    const cuentas = new Map();
    return async (dia) => {
        const n = (cuentas.get(dia) || 0) + 1;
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

export const PLAZO_CONTADOR_MS = 5000;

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
