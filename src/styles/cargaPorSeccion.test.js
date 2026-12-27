import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Cada sección de Datos se descarga por separado, con los estilos que importan sus componentes. Si un componente usa
// clases de una hoja que nadie de su sección importa, se ve bien solo cuando otra sección ya la cargó.
const src = fileURLToPath(new URL('..', import.meta.url));
const read = (file) => fs.readFileSync(file, 'utf8');
const resolve = (from, target) => {
    const base = path.resolve(path.dirname(from), target);
    return [base, `${base}.js`, `${base}.jsx`].find((file) => fs.existsSync(file) && fs.statSync(file).isFile());
};

// Todos los archivos a los que se llega desde uno, siguiendo import, import() y @import con ruta relativa.
const reachable = (file, seen = new Set()) => {
    if (!file || seen.has(file)) return seen;
    seen.add(file);
    if (/\.(jsx?|css)$/.test(file)) {
        [...read(file).matchAll(/(?:from|import|import\()\s*['"](\.[^'"]+)['"]/g)].forEach(([, target]) => reachable(resolve(file, target), seen));
    }
    return seen;
};
const classesIn = (css) => new Set([...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/\.([a-z][\w-]*)/gi)].map((match) => match[1]));
const classesUsed = (jsx) => [...jsx.matchAll(/className=(?:"([^"]*)"|\{((?:[^{}]|\{[^{}]*\})*)\})/g)]
    .flatMap(([, text, code]) => (text ?? code).match(/[a-z][\w-]*/gi) || []);

const styles = path.join(src, 'styles');
const known = new Set(fs.readdirSync(styles).filter((name) => name.endsWith('.css')).flatMap((name) => [...classesIn(read(path.join(styles, name)))]));
const sections = [...read(path.join(src, 'features/datos/sections.js')).matchAll(/(\w+): section\(\(\) => import\('([^']+)'\)/g)];

describe('estilos de cada sección', () => {
    it('encuentra las secciones', () => expect(sections.length).toBeGreaterThanOrEqual(8));

    it.each(sections.map(([, id, target]) => [id, target]))('%s importa las hojas de las clases que usa', (_, target) => {
        const files = [...reachable(path.resolve(src, 'features/datos', `${target}.jsx`))];
        const sheets = new Set([...files, ...reachable(path.join(styles, 'global.css'))].filter((file) => file.endsWith('.css')));
        const loaded = new Set([...sheets].flatMap((file) => [...classesIn(read(file))]));
        const missing = files.filter((file) => file.endsWith('.jsx'))
            .flatMap((file) => classesUsed(read(file)).filter((name) => known.has(name) && !loaded.has(name)).map((name) => `${path.basename(file)}: ${name}`));
        expect([...new Set(missing)]).toEqual([]);
    });
});
