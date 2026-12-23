import { describe, expect, it, vi } from 'vitest';
import { NO_PUEDO, SIN_RESPUESTA } from './conversar';
import { ErrorDelModelo } from './openrouter';
import {
    anotar, armarEntrada, claveDelDia, DIAS_REGISTRO, guardarRedis, guardarUpstash, MAX_ENTRADAS_DIA, MAX_HISTORIAL_ASISTENTE, MAX_RECHAZADAS_DIA,
    MAX_RESPUESTA, registroDesdeEntorno, resultadoDeError, resultadoDeRespuesta, venceEn
} from './registro';

const DIA_S = 24 * 60 * 60;

describe('registro de conversaciones: dónde y hasta cuándo', () => {
    it('cada día (UTC) tiene su lista', () => {
        expect(claveDelDia(new Date('2026-12-21T23:59:00Z'))).toBe('chat:registro:2026-12-21');
        expect(claveDelDia(new Date('2026-12-22T00:01:00Z'))).toBe('chat:registro:2026-12-22');
    });

    it('ninguna pregunta queda guardada más de 30 días', () => {
        const temprano = new Date('2026-12-21T00:00:00Z');
        const tarde = new Date('2026-12-21T23:59:59Z');
        expect(venceEn(temprano)).toBe(Date.parse('2027-01-20T00:00:00Z') / 1000);
        expect(venceEn(tarde) - tarde.getTime() / 1000).toBeLessThanOrEqual(DIAS_REGISTRO * DIA_S);
        expect(venceEn(tarde) - tarde.getTime() / 1000).toBeGreaterThan((DIAS_REGISTRO - 1) * DIA_S);
    });
});

describe('registro de conversaciones: qué se guarda', () => {
    it('guarda la pregunta, el historial, la respuesta, las consultas y el tiempo', () => {
        const entrada = armarEntrada({
            inicio: Date.parse('2026-12-21T15:00:00Z'),
            ahora: Date.parse('2026-12-21T15:00:42Z'),
            resultado: 'respondio',
            entorno: 'production',
            mensajes: [
                { role: 'user', content: '¿Y el dólar?' },
                { role: 'assistant', content: 'x'.repeat(MAX_HISTORIAL_ASISTENTE + 50) },
                { role: 'user', content: '¿Cuánto subió este año?' }
            ],
            respuesta: 'y'.repeat(MAX_RESPUESTA + 10),
            consultas: [{ herramienta: 'variacion', entrada: { clave: 'dolar' }, ok: true, sobra: 1 }],
            modelo: 'modelo/gratis'
        });
        expect(entrada).toMatchObject({
            fecha: '2026-12-21T15:00:00.000Z', entorno: 'production', resultado: 'respondio',
            pregunta: '¿Cuánto subió este año?', duracion_ms: 42000, modelo: 'modelo/gratis', error: null,
            consultas: [{ herramienta: 'variacion', entrada: { clave: 'dolar' }, ok: true }]
        });
        expect(entrada.id).toMatch(/^[0-9a-f-]{36}$/);
        expect(entrada.historial[0]).toEqual({ rol: 'usuario', texto: '¿Y el dólar?' });
        expect(entrada.historial[1].texto).toHaveLength(MAX_HISTORIAL_ASISTENTE);
        expect(entrada.respuesta).toHaveLength(MAX_RESPUESTA);
        // No guarda nada que identifique a la persona (como la IP).
        expect(Object.keys(entrada)).not.toContain('ip');
    });

    it('anota el tipo y el mensaje del error', () => {
        const entrada = armarEntrada({ inicio: 0, ahora: 10, resultado: 'error_modelo', error: new ErrorDelModelo(500, 'se cayó') });
        expect(entrada.error).toEqual({ tipo: '500', mensaje: expect.stringContaining('se cayó') });
        expect(entrada.pregunta).toBeNull();
    });

    it('distingue cómo terminó cada pregunta', () => {
        expect(resultadoDeRespuesta('El dólar subió 3%.')).toBe('respondio');
        expect(resultadoDeRespuesta(SIN_RESPUESTA)).toBe('sin_respuesta');
        expect(resultadoDeRespuesta(NO_PUEDO)).toBe('no_puede');
        expect(resultadoDeError(Object.assign(new Error('x'), { name: 'TimeoutError' }))).toBe('tiempo_agotado');
        expect(resultadoDeError(new ErrorDelModelo(429, 'cupo'))).toBe('limite_modelos');
        expect(resultadoDeError(new ErrorDelModelo(502, 'caído'))).toBe('error_modelo');
        expect(resultadoDeError(new Error('otro'))).toBe('error');
    });
});

// Un multi() de node-redis: se encadenan los comandos y exec() entrega un resultado por cada uno.
const multiFalso = (exec) => () => {
    const comandos = [];
    const multi = { exec: () => exec(comandos) };
    ['rPush', 'lTrim', 'expireAt'].forEach((nombre) => { multi[nombre] = (...datos) => { comandos.push([nombre, ...datos]); return multi; }; });
    return multi;
};
const bien = async () => [1, 'OK', true];

describe('registro de conversaciones: guardar', () => {
    const fecha = new Date('2026-12-21T15:00:00Z');

    it('en Upstash agrega la entrada a la lista del día con su vencimiento', async () => {
        const pedir = vi.fn(async () => ({ ok: true, json: async () => [{ result: 1 }, { result: 'OK' }, { result: 1 }] }));
        await guardarUpstash({ url: 'https://kv.example/', token: 't', fetch: pedir })({ id: 'a' }, fecha);
        const [url, opciones] = pedir.mock.calls[0];
        expect(url).toBe('https://kv.example/multi-exec');
        expect(JSON.parse(opciones.body)).toEqual([
            ['RPUSH', 'chat:registro:2026-12-21', '{"id":"a"}'],
            ['LTRIM', 'chat:registro:2026-12-21', '0', String(MAX_ENTRADAS_DIA - 1)],
            ['EXPIREAT', 'chat:registro:2026-12-21', String(venceEn(fecha))]
        ]);
    });

    it('en Upstash avisa si un comando falló aunque la respuesta sea 200', async () => {
        const guardarCon = (cuerpo) => guardarUpstash({
            url: 'https://kv.example', token: 't', fetch: async () => ({ ok: true, json: async () => cuerpo })
        })({ id: 'a' }, fecha);
        await expect(guardarCon([{ error: 'ERR max daily request limit' }, { result: 'OK' }, { result: 0 }])).rejects.toThrow(/max daily/);
        await expect(guardarCon({ error: 'Unauthorized' })).rejects.toThrow(/Unauthorized/);
        await expect(guardarCon([])).rejects.toThrow(/inesperada/);
    });

    it('en Upstash, si la entrada quedó sin vencimiento, la borra', async () => {
        const pedir = vi.fn()
            .mockResolvedValueOnce({ ok: true, json: async () => [{ result: 1 }, { result: 'OK' }, { error: 'ERR expire' }] })
            .mockResolvedValueOnce({ ok: true, json: async () => [{ result: 1 }] });
        const guardar = guardarUpstash({ url: 'https://kv.example', token: 't', fetch: pedir });
        await expect(guardar({ id: 'a' }, fecha)).rejects.toThrow(/ERR expire/);
        expect(JSON.parse(pedir.mock.calls[1][1].body)).toEqual([['LREM', 'chat:registro:2026-12-21', '-1', '{"id":"a"}']]);
        // Un vencimiento que no se aplicó (0) es la misma falla.
        pedir.mockResolvedValueOnce({ ok: true, json: async () => [{ result: 1 }, { result: 'OK' }, { result: 0 }] })
            .mockResolvedValueOnce({ ok: true, json: async () => [{ result: 1 }] });
        await expect(guardar({ id: 'b' }, fecha)).rejects.toThrow(/vencimiento/);
        expect(pedir).toHaveBeenCalledTimes(4);
    });

    it('en Upstash, si tampoco se puede borrar la entrada, el log dice qué lista revisar', async () => {
        const silencio = vi.spyOn(console, 'error').mockImplementation(() => {});
        const pedir = vi.fn()
            .mockResolvedValueOnce({ ok: true, json: async () => [{ result: 1 }, { result: 'OK' }, { error: 'ERR expire' }] })
            .mockResolvedValueOnce({ ok: false, status: 503 });
        await expect(guardarUpstash({ url: 'https://kv.example', token: 't', fetch: pedir })({ id: 'a' }, fecha)).rejects.toThrow(/vencimiento/);
        expect(silencio.mock.calls.flat().join(' ')).toMatch(/chat:registro:2026-12-21.*503/);
        silencio.mockRestore();
    });

    it('las preguntas rechazadas por el cupo van en su propia lista: no le quitan espacio a las demás', async () => {
        const silencio = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const largos = { 'chat:registro:rechazadas:2026-12-21': MAX_RECHAZADAS_DIA, 'chat:registro:2026-12-21': 0 };
        const pedir = vi.fn(async (_, { body }) => {
            const clave = JSON.parse(body)[0][1];
            largos[clave] += 1;
            return { ok: true, json: async () => [{ result: largos[clave] }, { result: 'OK' }, { result: 1 }] };
        });
        const guardar = guardarUpstash({ url: 'https://kv.example', token: 't', fetch: pedir });
        await guardar({ resultado: 'cupo_agotado' }, fecha);
        expect(JSON.parse(pedir.mock.calls[0][1].body)[1]).toEqual(['LTRIM', 'chat:registro:rechazadas:2026-12-21', '0', String(MAX_RECHAZADAS_DIA - 1)]);
        await guardar({ resultado: 'cupo_agotado' }, fecha); // esa lista ya está llena
        await guardar({ resultado: 'respondio' }, fecha);
        expect(largos).toEqual({ 'chat:registro:rechazadas:2026-12-21': MAX_RECHAZADAS_DIA + 1, 'chat:registro:2026-12-21': 1 });
        silencio.mockRestore();
    });

    it('en Upstash, si el recorte falló, la siguiente pregunta vuelve a intentarlo', async () => {
        const silencio = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const largo = MAX_ENTRADAS_DIA + 1;
        const pedir = vi.fn()
            .mockResolvedValueOnce({ ok: true, json: async () => [{ result: largo }, { error: 'ERR ltrim' }, { result: 1 }] })
            .mockResolvedValueOnce({ ok: true, json: async () => [{ result: largo + 1 }, { result: 'OK' }, { result: 1 }] });
        const guardar = guardarUpstash({ url: 'https://kv.example', token: 't', fetch: pedir });
        await expect(guardar({ id: 1 }, fecha)).rejects.toThrow(/ERR ltrim/);
        await guardar({ id: 2 }, fecha); // recorta también lo que sobró de la anterior
        await guardar({ id: 3 }, fecha); // ahora sí está llena
        expect(pedir).toHaveBeenCalledTimes(2);
        silencio.mockRestore();
    });

    it('cada ambiente tiene sus listas: una vista previa no ocupa espacio de producción', async () => {
        const pedir = vi.fn(async () => ({ ok: true, json: async () => [{ result: 1 }, { result: 'OK' }, { result: 1 }] }));
        const guardar = guardarUpstash({ url: 'https://kv.example', token: 't', fetch: pedir });
        for (const [entorno, resultado] of [['production', 'respondio'], ['preview', 'respondio'], ['preview', 'cupo_agotado']]) {
            await guardar({ entorno, resultado }, fecha);
        }
        expect(pedir.mock.calls.map(([, { body }]) => JSON.parse(body)[0][1])).toEqual([
            'chat:registro:2026-12-21', 'chat:registro:preview:2026-12-21', 'chat:registro:preview:rechazadas:2026-12-21'
        ]);
    });

    it('en Redis reutiliza la conexión y abre otra si la anterior falló', async () => {
        const guardadas = [];
        const nuevoCliente = (falla = false) => {
            const cliente = {
                isOpen: true, on: vi.fn(), destroy: vi.fn(),
                connect: vi.fn(async () => cliente),
                multi: multiFalso(async (comandos) => {
                    if (falla) throw new Error('se cortó');
                    guardadas.push([comandos[0][1], comandos[0][2], comandos[2][1], comandos[2][2]]);
                    return [1, 'OK', true];
                })
            };
            return cliente;
        };
        const crear = vi.fn().mockReturnValueOnce(nuevoCliente()).mockReturnValueOnce(nuevoCliente(true)).mockReturnValueOnce(nuevoCliente());
        const guardar = guardarRedis({ url: 'redis://x', crear });
        await guardar({ id: 1 }, fecha);
        await guardar({ id: 2 }, fecha);
        expect(crear).toHaveBeenCalledTimes(1);
        expect(guardadas[0]).toEqual(['chat:registro:2026-12-21', '{"id":1}', 'chat:registro:2026-12-21', venceEn(fecha)]);
        // La conexión se cerró: la próxima abre otra, que falla; la siguiente abre otra más.
        (await crear.mock.results[0].value).isOpen = false;
        await expect(guardar({ id: 3 }, fecha)).rejects.toThrow(/se cortó/);
        await guardar({ id: 4 }, fecha);
        expect(crear).toHaveBeenCalledTimes(3);
        expect(guardadas.map(([, valor]) => JSON.parse(valor).id)).toEqual([1, 2, 4]);
    });

    it.each([
        ['el comando falló', async () => { throw Object.assign(new Error('1 commands failed'), { replies: [1, 'OK', new Error('ERR')] }); }],
        ['no tuvo efecto', async () => [1, 'OK', 0]]
    ])('en Redis, si la entrada quedó sin vencimiento (%s), la borra', async (_, exec) => {
        const silencio = vi.spyOn(console, 'error').mockImplementation(() => {});
        const cliente = {
            isOpen: true, on: vi.fn(), destroy: vi.fn(), connect: async () => cliente,
            multi: multiFalso(exec), lRem: vi.fn(async () => 1)
        };
        const guardar = guardarRedis({ url: 'redis://x', crear: () => cliente });
        await expect(guardar({ id: 'a' }, fecha)).rejects.toThrow(/vencimiento/);
        expect(cliente.lRem).toHaveBeenCalledWith('chat:registro:2026-12-21', -1, '{"id":"a"}');
        expect(silencio).not.toHaveBeenCalled();
        cliente.lRem.mockRejectedValueOnce(new Error('se cortó'));
        await expect(guardar({ id: 'b' }, fecha)).rejects.toThrow(/vencimiento/);
        expect(silencio.mock.calls.flat().join(' ')).toMatch(/chat:registro:2026-12-21.*se cortó/);
        silencio.mockRestore();
    });

    it('en Redis, dos preguntas a la vez con la conexión cerrada abren una sola nueva', async () => {
        const nuevoCliente = () => {
            const cliente = {
                isOpen: true, on: vi.fn(), destroy: vi.fn(),
                connect: vi.fn(async () => cliente),
                multi: multiFalso(bien)
            };
            return cliente;
        };
        const crear = vi.fn(nuevoCliente);
        const guardar = guardarRedis({ url: 'redis://x', crear });
        await guardar({ id: 1 }, fecha);
        crear.mock.results[0].value.isOpen = false;
        await Promise.all([guardar({ id: 2 }, fecha), guardar({ id: 3 }, fecha)]);
        expect(crear).toHaveBeenCalledTimes(2);
    });

    it('en Redis, si guardar no termina a tiempo, cierra la conexión y la próxima pregunta abre otra', async () => {
        const nuevoCliente = (exec) => {
            const cliente = {
                isOpen: true, on: vi.fn(), destroy: vi.fn(() => { cliente.isOpen = false; }),
                connect: vi.fn(async () => cliente),
                multi: multiFalso(exec)
            };
            return cliente;
        };
        const pegado = nuevoCliente(() => new Promise(() => {}));
        const crear = vi.fn().mockReturnValueOnce(pegado).mockReturnValueOnce(nuevoCliente(bien));
        const guardar = guardarRedis({ url: 'redis://x', crear, plazoMs: 10 });
        await expect(guardar({ id: 1 }, fecha)).rejects.toThrow(/a tiempo/);
        expect(pegado.destroy).toHaveBeenCalledTimes(1);
        await guardar({ id: 2 }, fecha);
        expect(crear).toHaveBeenCalledTimes(2);
    }, 1000);

    it('en Redis, si la conexión nunca termina de abrirse, también se cierra al vencer el plazo', async () => {
        const cliente = { isOpen: true, on: vi.fn(), destroy: vi.fn(() => { cliente.isOpen = false; }), connect: () => new Promise(() => {}) };
        const guardar = guardarRedis({ url: 'redis://x', crear: () => cliente, plazoMs: 10 });
        await expect(guardar({ id: 1 }, fecha)).rejects.toThrow(/a tiempo/);
        expect(cliente.destroy).toHaveBeenCalledTimes(1);
    }, 1000);

    it('la lista y el vencimiento son los del día en que llegó la pregunta, aunque termine al día siguiente', async () => {
        const guardar = vi.fn(async () => {});
        const entrada = armarEntrada({ inicio: Date.parse('2026-12-21T23:59:00Z'), resultado: 'respondio' });
        await anotar({ guardar, entrada });
        expect(claveDelDia(guardar.mock.calls[0][1])).toBe('chat:registro:2026-12-21');
    });

    it('cuando la lista del día se llena, deja de escribir hasta el día siguiente', async () => {
        const silencio = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const largos = [MAX_ENTRADAS_DIA, MAX_ENTRADAS_DIA + 1, 1];
        const manana = new Date('2026-12-22T15:00:00Z');
        const pedir = vi.fn(async () => ({ ok: true, json: async () => [{ result: largos.shift() }, { result: 'OK' }, { result: 1 }] }));
        const upstash = guardarUpstash({ url: 'https://kv.example', token: 't', fetch: pedir });
        for (let i = 0; i < 4; i += 1) await upstash({ i }, fecha); // la 3.ª y la 4.ª ya no escriben
        expect(pedir).toHaveBeenCalledTimes(2);
        await upstash({ i: 5 }, manana);
        expect(pedir).toHaveBeenCalledTimes(3);

        const exec = vi.fn(async () => [MAX_ENTRADAS_DIA + 1, 'OK', true]);
        const cliente = { isOpen: true, on: vi.fn(), destroy: vi.fn(), connect: async () => cliente, multi: multiFalso(exec) };
        const redis = guardarRedis({ url: 'redis://x', crear: () => cliente });
        await redis({ id: 1 }, fecha);
        await redis({ id: 2 }, fecha);
        expect(exec).toHaveBeenCalledTimes(1);
        expect(exec.mock.calls[0][0][1]).toEqual(['lTrim', 'chat:registro:2026-12-21', 0, MAX_ENTRADAS_DIA - 1]);
        silencio.mockRestore();
    });

    it('sin Redis no guarda nada', () => {
        expect(registroDesdeEntorno({}, vi.fn())).toEqual({ guardar: null, activo: false });
        expect(registroDesdeEntorno({ REDIS_URL: 'redis://x' }, vi.fn()).activo).toBe(true);
        expect(registroDesdeEntorno({ KV_REST_API_URL: 'https://kv', KV_REST_API_TOKEN: 't' }).activo).toBe(true);
    });

    it('una falla o una demora al guardar nunca rompe el chat', async () => {
        const silencio = vi.spyOn(console, 'error').mockImplementation(() => {});
        expect(await anotar({ guardar: null, entrada: {} })).toBe(false);
        expect(await anotar({ guardar: async () => { throw new Error('Redis caído'); }, entrada: {} })).toBe(false);
        expect(await anotar({ guardar: () => new Promise(() => {}), entrada: {}, plazoMs: 10 })).toBe(false);
        expect(await anotar({ guardar: async () => {}, entrada: {} })).toBe(true);
        expect(silencio).toHaveBeenCalledTimes(2);
        silencio.mockRestore();
    });
});
