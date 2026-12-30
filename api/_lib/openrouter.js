// Conexión con OpenRouter (https://openrouter.ai), un servicio que da acceso a muchos modelos de IA
// con una sola clave, entre ellos modelos gratuitos (los que terminan en ":free").
//
// `crearLlamada` devuelve una función que envía una petición al modelo y entrega la respuesta. Se
// separa de conversar.js para que las pruebas puedan reemplazarla por una falsa y no usen internet.

const URL_OPENROUTER = 'https://openrouter.ai/api/v1/chat/completions';

// Modelos gratuitos que aceptan herramientas, en orden de preferencia (medidos el 27 de diciembre de 2026 con preguntas
// reales; ver docs/chatbot.md, "Modelos y cupo"). Los primeros responden en 1 a 3 segundos. Los gratuitos se saturan
// seguido, por eso hay varios y de distintos proveedores. "openrouter/free" elige al azar cualquier modelo gratuito: puede
// tocar uno muy lento, así que queda como último recurso. Para cambiarlos sin tocar código, usar la variable CHAT_MODELOS
// en Vercel (separados por coma).
export const MODELOS_POR_DEFECTO = [
    'prime-intellect/intellect-4:free',
    'z-ai/glm-5.3:free',
    'nvidia/nemotron-3.5-super-vl:free',
    'google/gemma-4-31b-it:free',
    'nvidia/nemotron-3.5-lightning:free',
    'openrouter/free'
];

// Varios modelos "piensan" antes de escribir, y eso es lo que más demora. A los que lo permiten se les apaga; al resto se
// le pide pensar poco. En los dos casos sin devolver ese razonamiento.
const SIN_PENSAR = /^(nvidia\/nemotron|google\/gemma)/;
const razonamientoDe = (modelo) => (SIN_PENSAR.test(modelo) ? { enabled: false } : { effort: 'low', exclude: true });

// Si un modelo no ha respondido en este tiempo, se le pregunta también al siguiente y gana el primero que conteste.
export const ESPERA_MS = 2500;

// Tope de intentos por pregunta, para que una racha de modelos saturados no gaste el cupo diario de la cuenta (cada intento
// cuenta). Al llegar, cada llamada que falte prueba un solo modelo.
export const MAX_INTENTOS = 12;

// Un modelo pagado no se llama "por si acaso" mientras otro sigue escribiendo: solo cuando los anteriores fallaron.
const esGratis = (modelo) => modelo.endsWith(':free') || modelo === 'openrouter/free';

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

// Un modelo sin cupo (429) descansa un rato: mientras tanto se parte por los demás, sin perder tiempo en él. Vive en la
// memoria de cada copia de la función, igual que limites.js.
export const DESCANSO_MS = 30000;
const descansos = new Map();
const enOrden = (modelos) => {
    const ahora = Date.now();
    const descansa = (m) => (descansos.get(m) || 0) > ahora;
    // Se reordena solo entre gratuitos seguidos: uno que descansa nunca deja pasar antes a un pagado que iba después.
    const tramos = [[]];
    modelos.forEach((m) => {
        if (esGratis(m)) tramos.at(-1).push(m);
        else tramos.push([m], []);
    });
    return tramos.flatMap((tramo) => [...tramo.filter((m) => !descansa(m)), ...tramo.filter(descansa)]);
};

// Se lee como texto primero: si no es JSON válido (respuesta cortada o vacía), el error muestra
// el comienzo de lo que llegó, para entender qué pasó en los registros de Vercel.
const pedirTexto = async (pedir, opciones) => {
    try {
        const respuesta = await pedir(URL_OPENROUTER, opciones);
        return { respuesta, texto: await respuesta.text() };
    } catch (error) {
        if (opciones.signal?.aborted) throw error; // se cortó a propósito: por plazo o porque la persona se fue
        // Sin conexión ("fetch failed"): falló el servicio, no este código.
        throw new ErrorDelModelo(502, `sin conexión con OpenRouter (${error?.cause?.code || error?.message})`);
    }
};

const pedirUno = async ({ clave, modelo, cuerpo, signal, pedir }) => {
    const { respuesta, texto } = await pedirTexto(pedir, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${clave}`,
            'Content-Type': 'application/json',
            // Opcionales: identifican al sitio en las estadísticas de OpenRouter.
            'HTTP-Referer': 'https://chileconomics.cl',
            'X-Title': 'Chileconomics'
        },
        body: JSON.stringify({ model: modelo, reasoning: razonamientoDe(modelo), ...cuerpo }),
        signal
    });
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

// Las herramientas que pide un mensaje. El modelo puede mandar cualquier cosa: solo cuentan las que vienen bien formadas.
export const herramientasPedidas = (mensaje) => (Array.isArray(mensaje?.tool_calls) ? mensaje.tool_calls.filter((t) => t && typeof t === 'object') : []);

// 'ok' si trae texto o pide herramientas (o si el proveedor filtró la pregunta: otro modelo haría lo mismo); 'cortada' si
// el texto quedó a medias por el límite de largo; 'fallo' si el proveedor falló mientras escribía; 'vacia' si no trae nada.
const comoVino = (datos) => {
    const eleccion = datos.choices?.[0];
    const contenido = eleccion?.message?.content;
    if (eleccion?.finish_reason === 'content_filter') return 'ok';
    if (eleccion?.finish_reason === 'error') return 'fallo';
    if (herramientasPedidas(eleccion?.message).length) return 'ok';
    if (typeof contenido !== 'string' || !contenido.trim()) return 'vacia';
    return eleccion.finish_reason === 'length' ? 'cortada' : 'ok';
};

// El error que mejor explica por qué fallaron todos: sin cupo (429 o 402) antes que otro.
const errorPrincipal = (errores) => errores.find((e) => e.estado === 429 || e.estado === 402) || errores.at(-1);

/**
 * Devuelve una función que envía una petición y entrega la primera respuesta que sirva. Pregunta al primer modelo; si
 * falla, o si no contesta en `esperaMs`, parte el siguiente (si es gratuito) sin cortar el anterior. Al ganar uno, los demás se cortan.
 * @param {object} opciones
 * @param {string}   opciones.clave     OPENROUTER_API_KEY
 * @param {string[]} opciones.modelos   modelos en orden de preferencia
 * @param {Array}    [opciones.intentos] lista donde se anota cada llamada ({ modelo, ms, estado }), para el registro
 * @param {number}   [opciones.esperaMs]
 * @param {Function} [opciones.fetch]   para pruebas
 * @returns {(cuerpo: object, signal?: AbortSignal) => Promise<object>}
 */
export const crearLlamada = ({ clave, modelos, intentos = [], esperaMs = ESPERA_MS, fetch: pedir = globalThis.fetch }) => (cuerpo, signal) => (
    new Promise((resolver, rechazar) => {
        const carrera = new AbortController();
        const corte = signal ? AbortSignal.any([signal, carrera.signal]) : carrera.signal;
        const errores = [];
        const fila = enOrden(modelos);
        let siguiente = 0;
        let enCurso = 0;
        let terminado = false;
        let vacia = null;
        let cortada = null; // sirve solo si ningún otro modelo contesta completo
        let reloj;
        const terminar = (accion, valor) => {
            if (terminado) return;
            terminado = true;
            clearTimeout(reloj);
            signal?.removeEventListener('abort', alCortar);
            accion(valor);
            carrera.abort();
        };
        function alCortar() {
            if (cortada && signal.reason?.name === 'TimeoutError') terminar(resolver, cortada);
            else terminar(rechazar, signal.reason);
        }
        const quedan = () => siguiente < fila.length && (siguiente === 0 || intentos.length < MAX_INTENTOS);
        const lanzar = () => {
            clearTimeout(reloj);
            if (terminado || !quedan()) return;
            const modelo = fila[siguiente];
            siguiente += 1;
            enCurso += 1;
            const inicio = Date.now();
            const intento = { modelo, ms: null, estado: 'cortado' };
            intentos.push(intento);
            const anotar = (estado) => { if (!terminado) Object.assign(intento, { ms: Date.now() - inicio, estado }); };
            pedirUno({ clave, modelo, cuerpo, signal: corte, pedir }).then((datos) => {
                const estado = comoVino(datos);
                anotar(estado);
                if (estado === 'ok') terminar(resolver, datos);
                else if (estado === 'cortada') cortada ||= datos;
                else if (estado === 'fallo') errores.push(new ErrorDelModelo(502, 'el proveedor falló mientras respondía'));
                else vacia = datos;
            }, (error) => {
                anotar(String(error?.estado || error?.name || 'error'));
                errores.push(error);
                if (error?.estado === 429) descansos.set(modelo, Date.now() + DESCANSO_MS);
            }).finally(() => {
                enCurso -= 1;
                if (terminado) return;
                if (quedan() && (esGratis(fila[siguiente]) || !enCurso)) lanzar();
                else if (!enCurso) {
                    if (cortada || vacia) terminar(resolver, cortada || vacia);
                    else terminar(rechazar, errorPrincipal(errores));
                }
            });
            if (quedan() && esGratis(fila[siguiente])) reloj = setTimeout(lanzar, esperaMs);
        };
        if (signal?.aborted) { alCortar(); return; }
        signal?.addEventListener('abort', alCortar);
        lanzar();
    })
);
