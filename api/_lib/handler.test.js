import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// La función completa (api/chat.js) con el modelo y Upstash simulados: qué queda en el registro.
const RECIBIDA = Date.parse('2026-12-21T23:59:59Z');
let registradas;
let alContar;
let contados;
let devueltos;
let responderModelo;

const crearRes = () => {
    const res = Object.assign(new EventEmitter(), {
        writableEnded: false,
        setHeader: vi.fn(),
        write: vi.fn(),
        status: vi.fn(() => res),
        json: vi.fn(() => res.end()),
        end: vi.fn(() => { res.writableEnded = true; })
    });
    return res;
};
const pregunta = () => Object.assign(new EventEmitter(), { method: 'POST', headers: {}, body: { mensajes: [{ rol: 'usuario', texto: '¿Y el dólar?' }] } });

beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers({ toFake: ['Date'], now: RECIBIDA });
    vi.stubEnv('OPENROUTER_API_KEY', 'x');
    vi.stubEnv('CHAT_PREGUNTAS_DIARIAS', '50');
    vi.stubEnv('CHAT_MODELOS', '');
    vi.stubEnv('VERCEL_ENV', 'production');
    vi.stubEnv('REDIS_URL', '');
    vi.stubEnv('KV_REST_API_URL', 'https://kv.example');
    vi.stubEnv('KV_REST_API_TOKEN', 't');
    ['log', 'error', 'warn'].forEach((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    registradas = [];
    alContar = () => {};
    contados = 1;
    devueltos = 0;
    responderModelo = () => Response.json({ model: 'm', choices: [{ message: { content: 'Subió.' } }] });
    vi.stubGlobal('fetch', vi.fn(async (url, { body }) => {
        if (!String(url).startsWith('https://kv.example')) return responderModelo();
        const comandos = JSON.parse(body);
        if (comandos[0][0] === 'INCR') alContar();
        else if (comandos[0][0] === 'DECR') devueltos += 1;
        else registradas.push({ lista: comandos[0][1], ...JSON.parse(comandos[0][2]) });
        return Response.json(comandos.map(([c]) => ({ result: c === 'EXPIREAT' ? 1 : contados })));
    }));
});
afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('registro desde la función del chat', () => {
    it.each([
        ['respondio', () => Response.json({ model: 'm', choices: [{ message: { content: 'Subió.' } }] })],
        ['error_modelo', () => new Response('{"error":{"message":"caído"}}', { status: 502 })]
    ])('usa el momento en que llegó la pregunta aunque pase la medianoche (%s)', async (resultado, respuesta) => {
        responderModelo = respuesta;
        alContar = () => vi.setSystemTime(RECIBIDA + 5000);
        const { default: handler } = await import('../chat.js');
        await handler(pregunta(), crearRes());
        expect(registradas).toMatchObject([{ lista: 'chat:registro:2026-12-21', fecha: '2026-12-21T23:59:59.000Z', resultado }]);
    });

    it('con el cupo agotado guarda la pregunta sin la conversación previa', async () => {
        contados = 51;
        const { default: handler } = await import('../chat.js');
        const req = pregunta();
        req.body.mensajes = [{ rol: 'usuario', texto: 'Hola' }, { rol: 'asistente', texto: 'Hola.' }, ...req.body.mensajes];
        await handler(req, crearRes());
        expect(registradas).toMatchObject([{ resultado: 'cupo_agotado', pregunta: '¿Y el dólar?', historial: [] }]);
    });

    it('anota la pregunta que se detuvo antes de llamar al modelo', async () => {
        const res = crearRes();
        alContar = () => res.emit('close');
        const { default: handler } = await import('../chat.js');
        await handler(pregunta(), res);
        expect(registradas).toMatchObject([{ resultado: 'detenida', pregunta: '¿Y el dólar?' }]);
        expect(res.end).toHaveBeenCalled();
    });
});

describe('cupo y límite por persona', () => {
    const correr = async (req = pregunta(), res = crearRes()) => {
        const { default: handler } = await import('../chat.js');
        await handler(req, res);
        return res;
    };

    it('si ningún modelo respondió, la pregunta vuelve al cupo; si respondió, no', async () => {
        await correr();
        expect(devueltos).toBe(0);
        responderModelo = () => new Response('{"error":{"message":"sin cupo","code":429}}', { status: 429 });
        const res = await correr();
        expect(res.status).toHaveBeenCalledWith(503);
        expect(devueltos).toBe(1);
        expect(registradas.at(-1)).toMatchObject({ resultado: 'limite_modelos' });
    });

    it('si se cae la conexión con OpenRouter es un error del modelo, no del código', async () => {
        responderModelo = () => { throw new TypeError('fetch failed'); };
        const res = await correr();
        expect(res.status).toHaveBeenCalledWith(502);
        expect(registradas).toMatchObject([{ resultado: 'error_modelo' }]);
        expect(devueltos).toBe(1);
    });

    it('las peticiones mal formadas no gastan las preguntas de esa persona', async () => {
        const mala = (mensajes) => Object.assign(pregunta(), { body: { mensajes } });
        for (let i = 0; i < 6; i += 1) expect((await correr(mala([]))).status).toHaveBeenCalledWith(400);
        expect((await correr(mala([{ rol: { toString: 1, valueOf: 1 }, texto: 'x' }]))).status).toHaveBeenCalledWith(400);
        expect((await correr()).status).toHaveBeenCalledWith(200);
    });
});

describe('cancelación en Vercel', () => {
    const CONTEXTO = Symbol.for('@vercel/request-context');
    afterEach(() => { delete globalThis[CONTEXTO]; });

    it('está activada en vercel.json', () => {
        const { functions } = JSON.parse(readFileSync('vercel.json', 'utf8'));
        expect(functions['api/chat.js'].supportsCancellation).toBe(true);
    });

    it('al detener, corta la llamada al modelo y Vercel espera a que se guarde el registro', async () => {
        const esperadas = [];
        globalThis[CONTEXTO] = { get: () => ({ waitUntil: (promesa) => esperadas.push(promesa) }) };
        const req = pregunta();
        let senal;
        vi.stubGlobal('fetch', vi.fn(async (url, { body, signal }) => {
            if (String(url).startsWith('https://kv.example')) {
                const comandos = JSON.parse(body);
                if (comandos[0][0] === 'RPUSH') {
                    await new Promise((listo) => { setTimeout(listo, 20); });
                    registradas.push(JSON.parse(comandos[0][2]));
                }
                return Response.json(comandos.map(() => ({ result: 1 })));
            }
            senal = signal;
            setTimeout(() => req.emit('error', new Error('aborted')), 5);
            return new Promise((_, rechazar) => { signal.addEventListener('abort', () => rechazar(signal.reason)); });
        }));
        const { default: handler } = await import('../chat.js');
        handler(req, crearRes()); // Vercel no espera al manejador, solo a lo que se le pidió
        expect(esperadas).toHaveLength(1);
        await esperadas[0];
        expect(senal.aborted).toBe(true);
        expect(registradas).toMatchObject([{ resultado: 'detenida', pregunta: '¿Y el dólar?' }]);
    });
});
