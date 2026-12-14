// Tope de preguntas al día para todo el sitio (todas las personas juntas), para que el chat nunca
// gaste más que una parte fija del cupo diario de OpenRouter.
//
// Por qué hace falta una base de datos: en Vercel pueden correr varias copias de la función a la vez y
// cada una olvida todo al apagarse. Si cada copia contara en su memoria, el tope no se respetaría.
// Por eso el contador vive en Upstash Redis (una "pizarra" que todas las copias leen y anotan).
// Se habla con Upstash por su API REST, con fetch: no hace falta instalar nada.
//
// Variables de entorno (las crea Vercel al conectar Upstash desde su Marketplace):
//   KV_REST_API_URL y KV_REST_API_TOKEN  (o UPSTASH_REDIS_REST_URL y UPSTASH_REDIS_REST_TOKEN)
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

export const contadorDesdeEntorno = (env = process.env) => {
    const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
    const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
    if (url && token) return { contar: contadorUpstash({ url, token }), compartido: true };
    return { contar: contadorEnMemoria(), compartido: false };
};

// ¿Queda cupo hoy? Anota la pregunta y responde true si no pasa del tope. Si Upstash falla, responde
// false: es preferible apagar el chat un rato que arriesgar el cupo de OpenRouter.
export const quedaCupo = async ({ contar, dia, tope }) => {
    try {
        return (await contar(dia)) <= tope;
    } catch (err) {
        console.error('Chat: no se pudo leer el cupo diario', err?.message);
        return false;
    }
};
