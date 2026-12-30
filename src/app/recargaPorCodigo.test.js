import { describe, expect, it } from 'vitest';
import { puedeRecargar } from './recargaPorCodigo';

const ventana = (onLine = true) => {
    const datos = new Map();
    return {
        navigator: { onLine },
        sessionStorage: { getItem: (clave) => datos.get(clave) ?? null, setItem: (clave, valor) => datos.set(clave, valor) }
    };
};

describe('recarga cuando un archivo de código no baja', () => {
    it('recarga una sola vez por pestaña', () => {
        const pestana = ventana();
        expect([puedeRecargar(pestana), puedeRecargar(pestana), puedeRecargar(pestana)]).toEqual([true, false, false]);
    });

    it('no recarga sin conexión, ni gasta el intento', () => {
        const pestana = ventana(false);
        expect(puedeRecargar(pestana)).toBe(false);
        pestana.navigator.onLine = true;
        expect(puedeRecargar(pestana)).toBe(true);
    });

    it('no recarga si no puede dejar la marca (quedaría en un ciclo)', () => {
        const bloqueada = { navigator: { onLine: true }, get sessionStorage() { throw new Error('SecurityError'); } };
        expect(puedeRecargar(bloqueada)).toBe(false);
        const sinGuardar = { navigator: { onLine: true }, sessionStorage: { getItem: () => null, setItem: () => {} } };
        expect(puedeRecargar(sinGuardar)).toBe(false);
    });
});
