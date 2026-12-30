// Direcciones de vercel.json: qué recibe quien pide un archivo que no existe.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import noEncontrado from '../404.js';

const { rewrites } = JSON.parse(readFileSync(new URL('../../vercel.json', import.meta.url)));
// Vercel usa la primera regla que calce, y solo si no hay un archivo con ese nombre.
const destino = (ruta) => rewrites.find(({ source }) => new RegExp(`^${source}$`).test(ruta))?.destination;

describe('direcciones', () => {
    it('las páginas reciben el sitio; un archivo que no existe, un 404', () => {
        ['/', '/datos', '/blog/articulo', '/no-existe'].forEach((ruta) => expect(destino(ruta)).toBe('/index.html'));
        ['/assets/viejo-abc.js', '/data/gold/no-existe.json', '/data/gold/paquetes/x.json'].forEach((ruta) => (
            expect(destino(ruta)).toBe('/api/404')));
        expect(destino('/api/no-existe')).toBeUndefined();
        expect(destino('/favicon.ico')).toBe('/favicon.svg');
    });

    it('el 404 no queda en caché', () => {
        const res = { headers: {}, setHeader(clave, valor) { this.headers[clave] = valor; }, status(codigo) { this.codigo = codigo; return this; }, send() {} };
        noEncontrado({}, res);
        expect(res.codigo).toBe(404);
        expect(res.headers['Cache-Control']).toBe('no-store');
    });
});
