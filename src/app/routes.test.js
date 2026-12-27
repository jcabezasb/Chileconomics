import { describe, expect, it } from 'vitest';
import { PARADAS, resolveRoute } from './routes';

describe('rutas', () => {
    it('cada parada del recorrido lleva a su propia página', () => {
        PARADAS.forEach(({ id, href }) => {
            const { pathname, hash } = new URL(href, 'https://chileconomics.cl');
            expect(resolveRoute(pathname, hash).parada).toBe(id);
        });
    });

    it('la ficha de un indicador (/datos#ipc) se abre en Indicadores', () => {
        expect(resolveRoute('/datos', '#ipc')).toEqual({ section: 'datos', parada: 'indicadores' });
    });

    it('un artículo queda en la parada Blog y una dirección desconocida, en la portada', () => {
        expect(resolveRoute('/blog/el-precio-como-coordinador')).toMatchObject({ section: 'blogPost', parada: 'blog' });
        expect(resolveRoute('/no-existe')).toEqual({ section: 'landing', parada: 'inicio' });
    });
});
