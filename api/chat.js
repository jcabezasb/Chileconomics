// Función de Vercel en /api/chat: recibe la conversación del sitio, la responde con el modelo y las
// herramientas de api/_lib/ y devuelve el texto.
//
//   GET  /api/chat  -> { activo }  (el sitio muestra el chat solo si hay clave configurada)
//   POST /api/chat  { mensajes: [{ rol: 'usuario' | 'asistente', texto }] }
//                   -> { respuesta, consultas: [{ herramienta, entrada, ok }], graficos, documentos }
//   Con el encabezado "Accept: application/x-ndjson" responde en vivo, una línea JSON por evento:
//     { tipo: 'paso', texto }                      lo que está haciendo ("Buscando datos: Dólar")
//     { tipo: 'fin', respuesta, consultas, graficos, documentos }
//     { tipo: 'error', error }
//
// Variables de entorno (en Vercel: Settings > Environment Variables; nunca en el repositorio):
//   OPENROUTER_API_KEY  clave de OpenRouter (obligatoria)
//   CHAT_MODELOS        modelos a usar, separados por coma (opcional; por defecto, modelos gratuitos)
//   CHAT_PREGUNTAS_DIARIAS  tope de preguntas al día para todo el sitio (opcional; por defecto 50)
//   REDIS_URL (o KV_REST_API_URL y KV_REST_API_TOKEN)  base Redis donde se cuenta ese tope (ver cupoDiario.js)
//                       y se guarda 30 días el registro de cada pregunta (ver registro.js)
import { createClient } from 'redis';
import { conversar } from './_lib/conversar.js';
import { contadorDesdeEntorno, devolverCupo, quedaCupo, topeDesde } from './_lib/cupoDiario.js';
import { crearFuente, leerDelDisco } from './_lib/datos.js';
import { armarExpediente, datosAnteriores } from './_lib/expediente.js';
import { limitar } from './_lib/limites.js';
import { validarMensajes } from './_lib/mensajes.js';
import { crearLlamada, ErrorDelModelo, modelosDesde } from './_lib/openrouter.js';
import { anotar, armarEntrada, registroDesdeEntorno, resultadoDeError, resultadoDeRespuesta } from './_lib/registro.js';
import { armarResumen } from './_lib/resumen.js';
import { mantenerViva } from './_lib/vercel.js';
import { fechaDeChile } from './_lib/texto.js';

const fuente = crearFuente(leerDelDisco);
const contador = contadorDesdeEntorno(process.env, createClient);
if (!contador.compartido) console.warn('Chat: sin Redis, el tope diario se cuenta en memoria y es aproximado.');
const registro = registroDesdeEntorno(process.env, createClient);
if (!registro.activo) console.warn('Chat: sin Redis, no se guarda el registro de las preguntas.');

// Guarda la pregunta y cómo terminó (registro.js). Nunca falla ni tarda más de unos segundos.
const registrar = (datos) => anotar({ guardar: registro.guardar, entrada: armarEntrada({ entorno: process.env.VERCEL_ENV || null, ...datos }) });

const responder = (res, estado, cuerpo) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(estado).json(cuerpo);
};

// Qué decirle a la persona según lo que falló.
const mensajeDeError = (err) => {
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
        return [504, 'El chat tardó demasiado en responder. Intenta de nuevo o con una pregunta más corta.'];
    }
    if (err instanceof ErrorDelModelo && (err.estado === 429 || err.estado === 402)) {
        // 429: se acabó el cupo diario de los modelos gratuitos o están saturados; 402: sin saldo.
        return [503, 'El chat alcanzó su límite de uso por ahora. Intenta más tarde.'];
    }
    if (err instanceof ErrorDelModelo) return [502, 'El chat no pudo responder. Intenta de nuevo.'];
    return [500, 'El chat no pudo responder. Intenta de nuevo.'];
};

const atender = async (req, res) => {
    const clave = process.env.OPENROUTER_API_KEY;
    if (req.method === 'GET') {
        // El estado cambia solo al configurar la clave: la CDN de Vercel lo guarda 1 hora, así cada visita
        // no invoca la función.
        res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
        return res.status(200).json({ activo: Boolean(clave) });
    }
    if (req.method !== 'POST') return responder(res, 405, { error: 'Método no permitido.' });
    if (!clave) return responder(res, 503, { error: 'El chat no está disponible por ahora.' });

    // Se valida antes de contar: una petición mal formada no gasta las preguntas de esa persona.
    const { mensajes, error } = validarMensajes(req.body?.mensajes);
    if (error) return responder(res, 400, { error });

    const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'desconocida';
    if (!limitar(ip)) {
        return responder(res, 429, { error: 'Hiciste muchas preguntas seguidas. Espera un rato y vuelve a intentarlo.' });
    }

    // Si la persona detiene la pregunta o cierra la página, no se empieza o se deja de esperar al
    // modelo (sin esto, la función seguiría ocupada hasta el plazo, PLAZO_MS). En Vercel el aviso llega como un error de la
    // petición, y solo con "supportsCancellation" en vercel.json; en un servidor común, al cerrarse la respuesta.
    const persona = new AbortController();
    res.on('close', () => { if (!res.writableEnded) persona.abort(); });
    req.on('error', () => persona.abort());

    // El tope del día se revisa al final, para no gastar cupo en peticiones que igual se rechazan.
    const recibida = Date.now(); // el registro usa este momento: de él depende cuándo se borra
    const hoy = fechaDeChile();
    const cupo = await quedaCupo({ contar: contador.contar, dia: hoy, tope: topeDesde(process.env.CHAT_PREGUNTAS_DIARIAS) });
    // Estas se anotan sin la conversación previa: no gastan modelo y pueden ser muchas.
    const soloPregunta = mensajes.slice(-1);
    if (cupo === 'agotado') {
        await registrar({ inicio: recibida, resultado: 'cupo_agotado', mensajes: soloPregunta });
        return responder(res, 429, { error: 'El asistente ya respondió todas sus preguntas de hoy. Vuelve mañana.' });
    }
    if (cupo === 'falla') {
        await registrar({ inicio: recibida, resultado: 'cupo_no_disponible', mensajes: soloPregunta });
        return responder(res, 503, { error: 'El asistente no está disponible en este momento. Intenta en unos minutos.' });
    }

    // Se fue mientras se revisaba el cupo: no hay a quién responderle.
    if (persona.signal.aborted) {
        await registrar({ inicio: recibida, resultado: 'detenida', mensajes });
        return res.end();
    }

    const inicio = Date.now();
    const enVivo = String(req.headers.accept || '').includes('application/x-ndjson');
    const enviar = (evento) => res.write(`${JSON.stringify(evento)}\n`);
    if (enVivo) {
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Accel-Buffering', 'no');
    }
    const consultas = []; // conversar la va llenando: sirve para el registro aunque la pregunta falle
    // Para saber en qué se fue el tiempo: cada llamada a un modelo y lo que encontró la revisión de cifras.
    const intentos = [];
    const revision = {};
    try {
        const { respuesta, graficos, documentos, modelo } = await conversar({
            llamar: crearLlamada({ clave, modelos: modelosDesde(process.env.CHAT_MODELOS), intentos }),
            fuente,
            mensajes,
            hoy,
            resumen: armarResumen(fuente),
            expediente: armarExpediente(mensajes, fuente, hoy),
            datosPrevios: datosAnteriores(mensajes, fuente, hoy),
            avisar: enVivo ? enviar : undefined,
            cancelada: persona.signal,
            consultas,
            revision
        });
        // Queda en los registros de Vercel qué modelo respondió (útil si la calidad cambia).
        console.log('Chat: respondió', modelo || '(sin modelo)', 'con', consultas.length, 'consultas', `(${Date.now() - inicio} ms)`,
            intentos.map((i) => `${i.modelo} ${i.estado} ${i.ms ?? '-'} ms`).join('; '), revision.sin_respaldo ? `cifras corregidas: ${revision.sin_respaldo.length}` : '');
        const anotada = { inicio: recibida, resultado: resultadoDeRespuesta(respuesta), mensajes, respuesta, consultas, modelo, intentos, revision };
        if (!enVivo) {
            await registrar(anotada);
            return responder(res, 200, { respuesta, consultas, graficos, documentos });
        }
        // En vivo, la respuesta sale antes de guardar el registro y el sitio la muestra al recibir "fin",
        // sin esperar a que se cierre la conexión: la persona no espera por el registro.
        enviar({ tipo: 'fin', respuesta, consultas, graficos, documentos });
        await registrar(anotada);
        return res.end();
    } catch (err) {
        if (persona.signal.aborted) {
            console.log('Chat: la persona detuvo la pregunta', `(${Date.now() - inicio} ms)`);
            await registrar({ inicio: recibida, resultado: 'detenida', mensajes, consultas, error: err, intentos, revision });
            return res.end();
        }
        console.error('Chat: error', err?.estado || err?.name, err?.message, `(${Date.now() - inicio} ms)`);
        const anotada = { inicio: recibida, resultado: resultadoDeError(err), mensajes, consultas, error: err, intentos, revision };
        const [estado, texto] = mensajeDeError(err);
        // Si ningún modelo respondió, la pregunta no se descuenta del cupo del día.
        const cerrar = () => Promise.all([
            registrar(anotada),
            intentos.some((i) => i.estado === 'ok') ? null : devolverCupo({ contar: contador.contar, dia: hoy })
        ]);
        if (!enVivo) {
            await cerrar();
            return responder(res, estado, { error: texto });
        }
        enviar({ tipo: 'error', error: texto });
        await cerrar();
        return res.end();
    }
};

// Si la persona se va, Vercel puede terminar la función de inmediato: se le pide que espere, para alcanzar a cortar las
// llamadas al modelo y guardar el registro.
export default function handler(req, res) {
    const respuesta = atender(req, res);
    mantenerViva(respuesta);
    return respuesta;
}
