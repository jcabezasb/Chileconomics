import { describe, expect, it } from 'vitest';
import { leerEventos, separarLineas } from './leerEventos';

describe('separarLineas', () => {
    it('junta líneas partidas entre trozos y descarta las que no son JSON', () => {
        const a = separarLineas('', '{"tipo":"paso","texto":"Leyendo"}\n{"tipo":"fi');
        expect(a.eventos).toEqual([{ tipo: 'paso', texto: 'Leyendo' }]);
        const b = separarLineas(a.resto, 'n"}\nbasura\n');
        expect(b.eventos).toEqual([{ tipo: 'fin' }]);
        expect(b.resto).toBe('');
    });

    it('con entradas vacías no inventa eventos y conserva lo pendiente', () => {
        expect(separarLineas('', '')).toEqual({ eventos: [], resto: '' });
        expect(separarLineas('', '\n\n')).toEqual({ eventos: [], resto: '' });
        expect(separarLineas('{"tipo":"fi', '')).toEqual({ eventos: [], resto: '{"tipo":"fi' });
    });
});

describe('leerEventos', () => {
    const respuestaCon = (texto, cerrar) => ({
        body: new ReadableStream({
            start(control) {
                control.enqueue(new TextEncoder().encode(texto));
                if (cerrar) control.close();
            }
        })
    });

    it('termina con el evento final aunque el servidor todavía no cierre la conexión', async () => {
        const eventos = [];
        await leerEventos(respuestaCon('{"tipo":"paso"}\n{"tipo":"fin"}\n', false), (e) => eventos.push(e.tipo));
        expect(eventos).toEqual(['paso', 'fin']);
    }, 1000);

    it('si la conexión se cierra sin evento final, también termina', async () => {
        const eventos = [];
        await leerEventos(respuestaCon('{"tipo":"paso"}', true), (e) => eventos.push(e.tipo));
        expect(eventos).toEqual(['paso']);
    }, 1000);
});
