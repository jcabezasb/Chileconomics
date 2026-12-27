import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SITEMAP_PATHS, SITE_URL, pageMeta } from './pageMeta';
import { BLOG_POST_PATHS, SECTION_PATHS } from './routes';

const publicFile = (name) => fs.readFileSync(new URL(`../../public/${name}`, import.meta.url), 'utf8');

describe('pageMeta', () => {
    it('da título, descripción y dirección canónica propios a cada página', () => {
        const datos = pageMeta('/datos/');
        expect(datos.url).toBe(`${SITE_URL}/datos`);
        expect(datos.indexable).toBe(true);
        expect(datos.title).not.toBe(pageMeta('/').title);
        expect(pageMeta('/').url).toBe(`${SITE_URL}/`);
        Object.values({ ...SECTION_PATHS, ...BLOG_POST_PATHS }).forEach((path) => {
            const meta = pageMeta(path);
            expect(meta.title).toBeTruthy();
            expect(meta.description).toBeTruthy();
        });
    });

    it('nombra cada sección de Datos en el título, con la misma canónica', () => {
        expect(pageMeta('/datos', '#pib')).toMatchObject({ title: 'PIB | Chileconomics', url: `${SITE_URL}/datos` });
        expect(pageMeta('/datos', '#ipc').title).toBe(pageMeta('/datos').title);
    });

    it('marca como no indexable una dirección que no existe', () => {
        const meta = pageMeta('/no-existe');
        expect(meta.indexable).toBe(false);
        expect(meta.url).toBe(`${SITE_URL}/`);
    });
});

describe('archivos para buscadores', () => {
    it('sitemap.xml lista exactamente las páginas de SITEMAP_PATHS', () => {
        const locs = [...publicFile('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
        expect(locs).toEqual(SITEMAP_PATHS.map((path) => `${SITE_URL}${path}`));
    });

    it('robots.txt apunta al sitemap', () => {
        expect(publicFile('robots.txt')).toContain(`Sitemap: ${SITE_URL}/sitemap.xml`);
    });

    it('index.html trae los metadatos de la portada, pero nada propio de una página', () => {
        // El mismo index.html se entrega en todas las rutas: una canónica fija diría que /datos es la portada.
        const html = publicFile('../index.html');
        const landing = pageMeta('/');
        expect(html).toContain(`<title>${landing.title}</title>`);
        expect(html).toContain(`content="${landing.description}"`);
        expect(html).not.toMatch(/rel="canonical"|name="robots"|property="og:url"/);
    });
});
