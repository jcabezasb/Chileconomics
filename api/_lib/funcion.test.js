import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { leerEventos } from '../../src/features/chat/leerEventos.js';

// La función completa (api/chat.js) como la usa el sitio: se le manda una petición y se mira solo lo que contesta y a
// quién llamó. El modelo y el contador del tope diario (Upstash) están simulados; las piezas se prueban en chat.test.js
// y lo que queda en el registro, en handler.test.js.
vi.mock('redis', () => ({ createClient: vi.fn() })); // aquí se cuenta con Upstash; sin cargarlo, cada prueba parte antes

const CONTADOR = 'https://contador.example';
const AHORA = Date.parse('2026-12-31T02:00:00Z'); // en Chile todavía es 30 de diciembre
const HORA = 60 * 60 * 1000;

let contar; // qué responde el contador: cuántas preguntas van hoy
let modelo; // qué responde cada modelo
let comandos; // lo que se le pidió al contador

const responde = (texto) => Response.json({ model: 'm', choices: [{ message: { content: texto } }] });
const falla = (estado) => new Response(JSON.stringify({ error: { message: 'x', code: estado } }), { status: estado });

beforeEach(() => {
    vi.resetModules(); // cada prueba parte sin preguntas anteriores en memoria
    vi.useFakeTimers({ toFake: ['Date'], now: AHORA });
    Object.entries({
        OPENROUTER_API_KEY: 'x', CHAT_MODELOS: 'uno/a:free,dos/b:free', CHAT_PREGUNTAS_DIARIAS: '50',
        REDIS_URL: '', KV_REST_API_URL: CONTADOR, KV_REST_API_TOKEN: 't'
    }).forEach(([nombre, valor]) => vi.stubEnv(nombre, valor));
    ['log', 'error', 'warn'].forEach((metodo) => vi.spyOn(console, metodo).mockImplementation(() => {}));
    contar = () => 1;
    modelo = vi.fn(() => responde('El dólar subió.'));
    comandos = [];
    vi.stubGlobal('fetch', vi.fn(async (url, { body }) => {
        const pedido = JSON.parse(body);
        if (!String(url).startsWith(CONTADOR)) return modelo(pedido.model);
        comandos.push(...pedido);
        return Response.json(pedido.map(() => ({ result: contar() })));
    }));
});
afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

const PREGUNTA = [{ rol: 'usuario', texto: '¿Y el dólar?' }];

// Manda una petición y entrega { estado, datos, tipo, escrito }: `datos` es el JSON y `escrito`, lo que salió en vivo.
const pedir = async ({ method = 'POST', ip = '1.1.1.1', enVivo = false, body = { mensajes: PREGUNTA } } = {}) => {
    const { default: handler } = await import('../chat.js');
    const salida = { estado: 200, datos: undefined, escrito: '' };
    const encabezados = {};
    const res = Object.assign(new EventEmitter(), {
        writableEnded: false,
        setHeader: (nombre, valor) => { encabezados[nombre.toLowerCase()] = valor; },
        status: (estado) => { salida.estado = estado; return res; },
        json: (datos) => { salida.datos = datos; return res.end(); },
        write: (trozo) => { salida.escrito += trozo; return true; },
        end: () => { res.writableEnded = true; return res; }
    });
    // Vercel agrega al final la dirección de sus propios servidores: la de la persona es la primera.
    const headers = { 'x-forwarded-for': `${ip}, 9.9.9.9`, ...(enVivo && { accept: 'application/x-ndjson' }) };
    await handler(Object.assign(new EventEmitter(), { method, headers, body }), res);
    expect(res.writableEnded).toBe(true); // siempre contesta: si no, el sitio queda esperando
    return { ...salida, tipo: encabezados['content-type'] };
};

describe('la función del chat', () => {
    it('responde una pregunta', async () => {
        const { estado, datos } = await pedir();
        expect(estado).toBe(200);
        expect(datos).toMatchObject({
            respuesta: 'El dólar subió.', consultas: expect.any(Array), graficos: expect.any(Array), documentos: expect.any(Array)
        });
    });

    it('en vivo, el sitio puede leer la respuesta en el evento "fin"', async () => {
        const { estado, escrito, tipo } = await pedir({ enVivo: true });
        expect(estado).toBe(200);
        expect(tipo).toMatch('application/x-ndjson');
        const eventos = [];
        await leerEventos(new Response(escrito), (evento) => eventos.push(evento)); // el mismo lector que usa el sitio
        expect(eventos.at(-1)).toMatchObject({
            tipo: 'fin', respuesta: 'El dólar subió.', consultas: expect.any(Array), graficos: expect.any(Array), documentos: expect.any(Array)
        });
    });

    it.each([['con clave', 'x', true], ['sin clave', '', false]])('dice si está activo: %s', async (_, clave, activo) => {
        vi.stubEnv('OPENROUTER_API_KEY', clave);
        expect((await pedir({ method: 'GET' })).datos).toEqual({ activo });
    });

    it('sin clave no intenta responder, y solo acepta GET y POST', async () => {
        expect((await pedir({ method: 'DELETE' })).estado).toBe(405);
        vi.stubEnv('OPENROUTER_API_KEY', '');
        expect((await pedir()).estado).toBe(503);
        expect(modelo).not.toHaveBeenCalled();
    });

    it.each([
        ['sin cuerpo', null], ['sin mensajes', {}], ['mensajes que no son una lista', { mensajes: 'hola' }],
        ['pregunta vacía', { mensajes: [{ rol: 'usuario', texto: '  ' }] }],
        ['pregunta demasiado larga', { mensajes: [{ rol: 'usuario', texto: 'a'.repeat(1001) }] }]
    ])('rechaza una petición mal hecha sin gastar cupo: %s', async (_, body) => {
        const { estado, datos } = await pedir({ body });
        expect(estado).toBe(400);
        expect(datos.error).toEqual(expect.any(String));
        expect(comandos).toEqual([]);
        expect(modelo).not.toHaveBeenCalled();
    });
});

describe('límite por persona', () => {
    it('frena a quien pregunta demasiado, no a los demás, y se libera al pasar la hora', async () => {
        const { MAX_PREGUNTAS } = await import('./limites.js');
        for (let i = 0; i < MAX_PREGUNTAS; i += 1) expect((await pedir()).estado).toBe(200);
        modelo.mockClear();
        const { estado, datos } = await pedir();
        expect(estado).toBe(429);
        expect(datos.error).toMatch(/Espera/);
        expect(modelo).not.toHaveBeenCalled();
        expect((await pedir({ ip: '2.2.2.2' })).estado).toBe(200);

        vi.setSystemTime(AHORA + HORA - 1000);
        expect((await pedir()).estado).toBe(429);
        vi.setSystemTime(AHORA + HORA + 1000);
        expect((await pedir()).estado).toBe(200);
    });
});

describe('tope diario del sitio', () => {
    it.each([['la última del día', '50', 50, 200], ['una más', '50', 51, 429], ['chat apagado con tope 0', '0', 1, 429]])(
        '%s', async (_, tope, van, esperado) => {
            vi.stubEnv('CHAT_PREGUNTAS_DIARIAS', tope);
            contar = () => van;
            const { estado, datos } = await pedir();
            expect(estado).toBe(esperado);
            if (esperado === 429) expect(datos.error).toMatch(/mañana/);
            expect(modelo).toHaveBeenCalledTimes(esperado === 200 ? 1 : 0);
        });

    it('cuenta con la fecha de Chile, no con la de Londres', async () => {
        await pedir();
        const cuenta = comandos.find(([comando]) => comando === 'INCR');
        expect(cuenta[1]).toMatch(/2026-12-30$/);
    });

    it('con el contador caído no responde ni gasta el modelo', async () => {
        contar = () => { throw new Error('sin conexión'); };
        const { estado, datos } = await pedir();
        expect(estado).toBe(503);
        expect(datos.error).toMatch(/no está disponible/);
        expect(modelo).not.toHaveBeenCalled();
    });
});

describe('cuando el modelo falla', () => {
    it('si falla uno, responde el siguiente', async () => {
        modelo.mockImplementation((nombre) => (nombre.startsWith('uno') ? falla(500) : responde('El dólar subió.')));
        expect((await pedir()).datos.respuesta).toBe('El dólar subió.');
    });

    it.each([
        ['sin cupo en OpenRouter', () => falla(429), [503], /límite de uso/],
        ['sin cupo en uno y caído el otro', (nombre) => falla(nombre.startsWith('uno') ? 429 : 500), [503], /límite de uso/],
        ['caídos', () => falla(500), [502], /Intenta de nuevo/],
        ['sin conexión', () => { throw new TypeError('fetch failed'); }, [500, 502], /Intenta de nuevo/]
    ])('avisa con un mensaje claro: %s', async (_, alPedir, estados, mensaje) => {
        modelo.mockImplementation(alPedir);
        const { estado, datos } = await pedir();
        expect(estados).toContain(estado);
        expect(datos.error).toMatch(mensaje);
        // En vivo, el mismo mensaje llega como evento (el estado 200 ya se envió).
        const { escrito } = await pedir({ enVivo: true });
        expect(JSON.parse(escrito.trim().split('\n').at(-1))).toEqual({ tipo: 'error', error: datos.error });
    });
});
