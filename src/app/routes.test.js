import { describe, expect, it } from 'vitest';
import { GRUPOS, PARADAS, PARADAS_DE_PORTADA, resolveRoute } from './routes';

describe('rutas', () => {
    it('cada parada del recorrido lleva a su propia página', () => {
        PARADAS.forEach(({ id, href }) => {
            const { pathname, hash } = new URL(href, 'https://chileconomics.cl');
            expect(resolveRoute(pathname, hash).parada).toBe(id);
        });
    });

    it('cada página, menos la portada, está en un solo grupo de la barra y dice qué trae', () => {
        const agrupadas = GRUPOS.flatMap(({ paradas }) => paradas);
        expect(agrupadas).toEqual(PARADAS.slice(1));
        expect(agrupadas.filter(({ detalle }) => !detalle)).toEqual([]);
    });

    it('el lago y el laboratorio están en la barra, pero no en el índice de la portada', () => {
        const ids = (paradas) => paradas.map(({ id }) => id);
        expect(ids(PARADAS)).toContain('lago');
        expect(ids(PARADAS_DE_PORTADA)).toEqual(ids(PARADAS).filter((id) => !['inicio', 'lago', 'laboratorio'].includes(id)));
        expect(ids(GRUPOS.find(({ id }) => id === 'mas').paradas)).toContain('laboratorio');
        expect(resolveRoute('/laboratorio', '#inflacion/elegir')).toEqual({ section: 'laboratorio', parada: 'laboratorio' });
    });

    it('la ficha de un indicador (/datos#ipc) se abre en Indicadores', () => {
        expect(resolveRoute('/datos', '#ipc')).toEqual({ section: 'datos', parada: 'indicadores' });
    });

    it('un artículo queda en la parada Blog y una dirección desconocida, en la portada', () => {
        expect(resolveRoute('/blog/el-precio-como-coordinador')).toMatchObject({ section: 'blogPost', parada: 'blog' });
        expect(resolveRoute('/no-existe')).toEqual({ section: 'landing', parada: 'inicio' });
    });
});
