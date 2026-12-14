import { describe, expect, it } from 'vitest';
import { separarLineas } from './leerEventos';

describe('separarLineas', () => {
    it('junta líneas partidas entre trozos y descarta las que no son JSON', () => {
        const a = separarLineas('', '{"tipo":"paso","texto":"Leyendo"}\n{"tipo":"fi');
        expect(a.eventos).toEqual([{ tipo: 'paso', texto: 'Leyendo' }]);
        const b = separarLineas(a.resto, 'n"}\nbasura\n');
        expect(b.eventos).toEqual([{ tipo: 'fin' }]);
        expect(b.resto).toBe('');
    });
});
