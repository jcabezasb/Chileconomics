import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// La función completa (api/chat.js) con el modelo y Upstash simulados: qué queda en el registro.
const RECIBIDA = Date.parse('2026-12-21T23:59:59Z');
let registradas;
let alContar;
let contados;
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
const pregunta = () => ({ method: 'POST', headers: {}, body: { mensajes: [{ rol: 'usuario', texto: '¿Y el dólar?' }] } });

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
    responderModelo = () => Response.json({ model: 'm', choices: [{ message: { content: 'Subió.' } }] });
    vi.stubGlobal('fetch', vi.fn(async (url, { body }) => {
        if (!String(url).startsWith('https://kv.example')) return responderModelo();
        const comandos = JSON.parse(body);
        if (comandos[0][0] === 'INCR') alContar();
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
