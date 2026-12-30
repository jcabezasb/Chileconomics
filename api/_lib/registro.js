// Registro de conversaciones del chat: una entrada por pregunta, guardada en Redis por 30 días, para
// revisar cada semana qué falló y por qué (el resumen lo arma .github/workflows/revision-chat.yml).
//
// Cómo se guarda: una lista de Redis por día (UTC), `chat:registro:AAAA-MM-DD`, con un JSON por
// pregunta; las que rechazó el tope diario van en otra, `chat:registro:rechazadas:AAAA-MM-DD`. Fuera
// de producción, el ambiente va antes (`chat:registro:preview:...`). Cada
// lista vence sola DIAS_REGISTRO días después del inicio de ese día, así ninguna entrada queda guardada
// más de 30 días. Usa la misma base que el tope diario (cupoDiario.js):
//   REDIS_URL                            Redis por conexión directa (paquete "redis")
//   KV_REST_API_URL y KV_REST_API_TOKEN  Upstash por su API REST (o UPSTASH_REDIS_REST_URL/_TOKEN)
// Sin Redis no se guarda nada (chat.js lo avisa en el log). Guardar nunca rompe la respuesta: si
// falla o tarda más de PLAZO_REGISTRO_MS, se anota en el log y el chat sigue.
import { randomUUID } from 'node:crypto';
import { NO_PUEDO, SIN_RESPUESTA } from './conversar.js';
import { ErrorDelModelo } from './openrouter.js';

export const DIAS_REGISTRO = 30;
export const PREFIJO_REGISTRO = 'chat:registro:';
const PLAZO_REGISTRO_MS = 1500;
// Topes de largo, para que 30 días de registro quepan holgados en un plan gratuito de Redis. La
// pregunta no se acorta (el sitio ya la limita a 1000 caracteres); las respuestas anteriores del
// historial se acortan porque cada una quedó completa en su propia entrada.
export const MAX_RESPUESTA = 4000;
export const MAX_HISTORIAL_ASISTENTE = 500;
const MAX_ERROR = 300;
// Máximo de entradas por día. La base es la misma que cuenta el tope diario: sin un límite, muchas
// preguntas rechazadas (que no gastan modelo, pero se anotan) podrían llenarla y apagar el chat. Las
// rechazadas tienen su propia lista para que nunca le quiten espacio a las que sí llegaron al modelo.
export const MAX_ENTRADAS_DIA = 200;
export const MAX_RECHAZADAS_DIA = 100;

const DIA_MS = 24 * 60 * 60 * 1000;

// Lista del día (UTC) de una fecha y el momento (en segundos) en que vence.
export const claveDelDia = (fecha) => `${PREFIJO_REGISTRO}${fecha.toISOString().slice(0, 10)}`;
// Dónde va una entrada y cuántas caben ahí. Las vistas previas tienen sus propias listas, para que sus
// pruebas no se mezclen con las preguntas de producción ni les quiten espacio.
const listaDe = (entrada, fecha) => {
    const ambiente = entrada.entorno && entrada.entorno !== 'production' ? `${entrada.entorno}:` : '';
    const rechazada = String(entrada.resultado).startsWith('cupo_');
    return {
        clave: `${PREFIJO_REGISTRO}${ambiente}${rechazada ? 'rechazadas:' : ''}${fecha.toISOString().slice(0, 10)}`,
        maximo: rechazada ? MAX_RECHAZADAS_DIA : MAX_ENTRADAS_DIA
    };
};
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

// Quita de lo que escribió la persona lo que parezca correo, RUT, teléfono u otro número largo. El chat no pide
// datos personales, pero alguien podría escribirlos igual. Las fechas y los rangos de años (2010-2020) quedan.
const FECHA_O_RANGO = /^(\d{4}\s*-\s*\d{4}|\d{4}-\d{1,2}-\d{1,2}|\d{1,2}-\d{1,2}-\d{4}|(19|20)\d{2}(\s+(19|20)\d{2})+)$/;
export const quitarDatosPersonales = (texto) => typeof texto !== 'string' ? texto : texto
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[correo]')
    .replace(/\b\d{1,2}\.?\d{3}\.?\d{3}-?[\dkK]\b/g, '[RUT]')
    .replace(/\+?\d[\d\s().-]{6,}\d/g, (numero) => (FECHA_O_RANGO.test(numero) ? numero : '[número]'));

// La respuesta puede repetir un dato que escribió la persona, pero está llena de montos ("36.520.123 millones"): aquí se
// quita solo lo que tiene forma inequívoca de correo, RUT con guion o teléfono.
export const limpiarRespuesta = (texto) => typeof texto !== 'string' ? texto : texto
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[correo]')
    .replace(/\b\d{1,2}(?:\.\d{3}\.\d{3}|\d{6})-[\dkK]\b/g, '[RUT]')
    .replace(/\+56[\s-]?\d(?:[\s-]?\d){7,8}\b|(?<![\d.,])9[\s-]?\d{4}[\s-]?\d{4}\b(?![.,]\d)/g, '[número]');

// Lo que el modelo pidió a una herramienta podría repetir un dato que la persona escribió.
// Se limpia cada texto antes de pasarlo a JSON, donde un salto de línea dentro de un teléfono ya no se reconoce.
const limpiarTodo = (valor) => {
    if (Array.isArray(valor)) return valor.map(limpiarTodo);
    if (valor && typeof valor === 'object') return Object.fromEntries(Object.entries(valor).map(([k, v]) => [quitarDatosPersonales(k), limpiarTodo(v)]));
    return quitarDatosPersonales(valor);
};
const sinDatosPersonales = (entrada) => (entrada && typeof entrada === 'object'
    ? Object.fromEntries(Object.entries(limpiarTodo(entrada)).map(([k, v]) => [k, typeof v === 'string' ? v : quitarDatosPersonales(JSON.stringify(v))]))
    : entrada);

// Con los puntos suspensivos incluidos, nunca pasa de max caracteres.
const acortar = (texto, max) => (typeof texto === 'string' && texto.length > max ? `${texto.slice(0, max - 1)}…` : texto);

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
 * @param {Array}  [datos.intentos] cada llamada a un modelo ([{ modelo, ms, estado }]): dice en qué se fue el tiempo
 * @param {object} [datos.revision] cifras sin respaldo que encontró la revisión ({ sin_respaldo, sacadas }). Se
 *   guarda solo cuántas: una podría repetir un número personal que la persona escribió
 * @param {string} [datos.entorno]  production, preview o development (VERCEL_ENV)
 * @param {number} [datos.ahora]
 */
export const armarEntrada = ({ inicio, resultado, mensajes = [], respuesta = null, consultas = [], modelo = null, error = null, entorno = null, intentos = [], revision = {}, ahora = Date.now() }) => {
    const ultimo = mensajes[mensajes.length - 1];
    return {
        id: randomUUID(),
        fecha: new Date(inicio).toISOString(),
        entorno,
        resultado,
        pregunta: ultimo?.role === 'user' ? quitarDatosPersonales(ultimo.content) : null,
        historial: mensajes.slice(0, -1).map(({ role, content }) => role === 'user'
            ? { rol: 'usuario', texto: quitarDatosPersonales(content) }
            : { rol: 'asistente', texto: acortar(limpiarRespuesta(content), MAX_HISTORIAL_ASISTENTE) }),
        respuesta: acortar(limpiarRespuesta(respuesta), MAX_RESPUESTA),
        duracion_ms: Math.max(0, ahora - inicio),
        modelo,
        intentos: intentos.map(({ modelo: cual, ms, estado }) => ({ modelo: cual, ms, estado })),
        ...(revision.sin_respaldo ? { revision: { sin_respaldo: revision.sin_respaldo.length, sacadas: revision.sacadas?.length || 0 } } : {}),
        consultas: consultas.map(({ herramienta, entrada, ok }) => ({ herramienta, entrada: sinDatosPersonales(entrada), ok })),
        error: error ? { tipo: String(error.estado || error.name || 'Error'), mensaje: acortar(String(error.message || ''), MAX_ERROR) } : null
    };
};

// Recuerda (en cada copia de la función) qué listas ya se llenaron, para no seguir escribiendo en ellas.
const crearControl = () => {
    const llenas = new Set();
    return {
        estaLlena: (clave) => llenas.has(clave),
        revisar: (clave, largo, maximo) => {
            if (!(largo > maximo)) return;
            llenas.add(clave);
            console.warn(`Chat: la lista ${clave} llegó a ${maximo} preguntas; las siguientes no se guardan.`);
        }
    };
};

// La entrada quedó guardada pero su vencimiento no se aplicó (una transacción de Redis no deshace lo que
// ya hizo si falla un comando). Se borra: es preferible perder un registro que guardar una conversación
// más tiempo del que dice el aviso. Siempre termina en error, para que quede en el log.
const deshacer = async ({ clave, motivo, borrar }) => {
    try {
        await borrar();
    } catch (err) {
        // Se anota aquí mismo: si `anotar` ya dejó de esperar, el error que se lanza abajo no se ve.
        console.error(`Chat: revisar la lista ${clave}: puede haber quedado sin vencimiento y no se pudo borrar la entrada`, err?.message);
    }
    throw new Error(`no se aplicó el vencimiento del registro (${motivo})`);
};

// Guardar en Upstash: agrega la entrada a la lista del día, la recorta al máximo y le pone el vencimiento, todo
// en una sola transacción.
export const guardarUpstash = ({ url, token, fetch: pedir = fetch }) => {
    const control = crearControl();
    const enviar = async (comandos) => {
        const res = await pedir(`${url.replace(/\/$/, '')}/multi-exec`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify(comandos),
            signal: AbortSignal.timeout(PLAZO_REGISTRO_MS)
        });
        if (!res.ok) throw new Error(`Upstash respondió ${res.status}`);
        const resultados = await res.json();
        if (resultados?.error) throw new Error(`Upstash rechazó el registro: ${resultados.error}`);
        if (!Array.isArray(resultados) || resultados.length !== comandos.length) throw new Error('Upstash entregó una respuesta inesperada');
        return resultados;
    };
    return async (entrada, fecha) => {
        const { clave, maximo } = listaDe(entrada, fecha);
        if (control.estaLlena(clave)) return;
        const texto = JSON.stringify(entrada);
        // Upstash responde 200 aunque falle un comando: el error viene en el resultado de cada uno.
        const [agregada, recortada, vencimiento] = await enviar([
            ['RPUSH', clave, texto],
            ['LTRIM', clave, '0', String(maximo - 1)],
            ['EXPIREAT', clave, String(venceEn(fecha))]
        ]);
        if (agregada?.error) throw new Error(`Upstash rechazó el registro: ${agregada.error}`);
        if (vencimiento?.error || vencimiento?.result !== 1) {
            await deshacer({ clave, motivo: vencimiento?.error || 'sin efecto', borrar: async () => {
                const [borrada] = await enviar([['LREM', clave, '-1', texto]]);
                if (borrada?.error) throw new Error(borrada.error);
            } });
        }
        // Si no se recortó, la lista no se marca como llena: la siguiente pregunta vuelve a recortarla.
        if (recortada?.error) throw new Error(`Upstash no recortó el registro: ${recortada.error}`);
        control.revisar(clave, agregada.result, maximo);
    };
};

// Cierra un cliente sin fallar: en node-redis, destroy() lanza un error si el cliente ya estaba cerrado.
const cerrar = (cliente) => {
    try {
        if (cliente.isOpen) cliente.destroy();
    } catch {
        // ya estaba cerrado
    }
};

// Guardar en Redis por conexión directa (REDIS_URL). Cada registro abre su propia conexión y la cierra al
// terminar: son pocos al día, y así la falla de uno no corta el de otra pregunta que llega a la vez.
export const guardarRedis = ({ url, crear, plazoMs = PLAZO_REGISTRO_MS }) => {
    const control = crearControl();
    return async (entrada, fecha) => {
        const { clave, maximo } = listaDe(entrada, fecha);
        if (control.estaLlena(clave)) return;
        const texto = JSON.stringify(entrada);
        const cliente = crear({ url, socket: { connectTimeout: plazoMs, reconnectStrategy: false } });
        cliente.on('error', (err) => console.error('Chat: error de Redis (registro)', err?.message));
        let reloj;
        const vence = new Promise((_, rechazar) => {
            reloj = setTimeout(() => rechazar(new Error('Redis no respondió a tiempo')), plazoMs);
        });
        const aTiempo = (promesa) => Promise.race([promesa, vence]);
        try {
            await aTiempo(cliente.connect());
            const [largo, , vencimiento] = await aTiempo(cliente.multi()
                .rPush(clave, texto)
                .lTrim(clave, 0, maximo - 1)
                .expireAt(clave, venceEn(fecha))
                .exec()
                // Con `replies`, la transacción se ejecutó y falló alguno de sus comandos.
                .catch((err) => { if (err?.replies) return [null, null, null]; throw err; }));
            if (Number(vencimiento) !== 1) {
                await deshacer({ clave, motivo: 'Redis', borrar: () => aTiempo(cliente.lRem(clave, -1, texto)) });
            }
            control.revisar(clave, largo, maximo);
        } finally {
            clearTimeout(reloj);
            cerrar(cliente); // también si todavía se estaba conectando: si no, quedaría abierta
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
        console.error('Chat: no se confirmó que el registro quedara guardado', err?.message);
        return false;
    } finally {
        clearTimeout(reloj);
    }
};
