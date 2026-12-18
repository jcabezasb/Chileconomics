import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const leer = (ruta) => fs.readFileSync(new URL(ruta, import.meta.url), 'utf8');
const variables = leer('./variables.css');

// Archivos CSS ya migrados al rediseño; cada etapa amplía esta lista.
const MIGRADOS = [
    'base.css', 'controls.css', 'common.css', 'shell.css', 'shell-responsive.css',
    // Etapa 3: secciones de Datos
    'indicatorCard.css', 'overview.css', 'indicatorModal.css', 'regional.css', 'regional-extra.css',
    'mercados.css', 'projections.css', 'ied.css', 'pibModal.css', 'fiscal.css', 'dataTable.css',
    'seriesTable.css', 'sources.css',
];

// Texto entre la llave que sigue al selector y su llave de cierre. Ignora comentarios y exige
// que el selector vaya seguido de `{` (así una mención en un comentario no cuenta).
function bloque(css, selector) {
    const limpio = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const escapado = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = new RegExp(`${escapado}\\s*\\{`).exec(limpio);
    if (!m) throw new Error(`No se encontró ${selector}`);
    const abre = m.index + m[0].length - 1;
    let nivel = 0;
    for (let i = abre; i < limpio.length; i += 1) {
        if (limpio[i] === '{') nivel += 1;
        if (limpio[i] === '}') nivel -= 1;
        if (nivel === 0) return limpio.slice(abre + 1, i);
    }
    throw new Error(`Llave sin cerrar en ${selector}`);
}

// Valor recortado de la variable `--nombre:` dentro de un bloque (undefined si no existe).
function valor(texto, nombre) {
    const m = texto.match(new RegExp(`(?:^|[\\s;{])${nombre}:\\s*([^;]+);`));
    return m ? m[1].trim() : undefined;
}

const TOKENS_POR_TEMA = [
    '--bg-primary', '--bg-card', '--bg-chip', '--border', '--border-strong',
    '--text-primary', '--text-secondary', '--accent', '--accent-text', '--text-on-accent',
    '--trend-up', '--trend-down', '--semaforo-verde', '--semaforo-amarillo', '--semaforo-rojo',
    '--serie-1', '--serie-2', '--serie-3', '--serie-4', '--serie-5',
];

const oscuro = bloque(variables, '[data-theme="dark"]');
const claro = bloque(variables, '[data-theme="light"]');
const raiz = bloque(variables, ':root');
const oscuroSistema = bloque(bloque(variables, '@media (prefers-color-scheme: dark)'), ':root');

describe('variables.css', () => {
    it('separa el tema oscuro del bloque de media', () => {
        expect(oscuro).not.toContain('@media');
        expect(oscuro).not.toBe(oscuroSistema);
        expect(oscuroSistema).not.toContain('[data-theme');
    });

    it('define los tokens en cada tema', () => {
        [oscuro, claro].forEach((tema) => {
            TOKENS_POR_TEMA.forEach((token) => expect(valor(tema, token), token).toBeDefined());
        });
    });

    it('usa los valores del spec', () => {
        expect(valor(oscuro, '--accent')).toBe('#3dffb0');
        expect(valor(oscuro, '--accent-text')).toBe('#3dffb0');
        expect(valor(oscuro, '--bg-primary')).toBe('#08090a');
        expect(valor(claro, '--accent')).toBe('#00a86b');
        expect(valor(claro, '--accent-text')).toBe('#007a52');
        expect(valor(claro, '--bg-primary')).toBe('#fafafa');
        expect(valor(claro, '--serie-2')).toBe('#0a0a0a');
    });

    it('el bloque prefers-color-scheme repite el tema oscuro', () => {
        TOKENS_POR_TEMA.forEach((token) => {
            expect(valor(oscuroSistema, token), token).toBe(valor(oscuro, token));
        });
    });

    it('el :root repite el tema claro', () => {
        TOKENS_POR_TEMA.forEach((token) => {
            expect(valor(raiz, token), token).toBe(valor(claro, token));
        });
    });

    it('los alias antiguos existen y apuntan a tokens nuevos', () => {
        const alias = {
            '--color-accent': 'var(--accent-text)',
            '--chart-neon': 'var(--accent)',
            '--map-fill-hover': 'var(--accent)',
            '--map-fill-selected': 'var(--accent)',
            '--chart-neon-soft': 'color-mix(in srgb, var(--accent) 14%, transparent)',
            '--growth-pos': 'var(--trend-up)',
            '--growth-neg': 'var(--trend-down)',
            '--growth-pos-soft': 'color-mix(in srgb, var(--trend-up) 35%, transparent)',
            '--growth-neg-soft': 'color-mix(in srgb, var(--trend-down) 35%, transparent)',
            '--growth-pos-fade': 'color-mix(in srgb, var(--trend-up) 6%, transparent)',
            '--growth-neg-fade': 'color-mix(in srgb, var(--trend-down) 6%, transparent)',
            '--trend-up-neon': 'var(--trend-up)',
            '--trend-down-neon': 'var(--trend-down)',
            '--trend-neutral': 'var(--text-secondary)',
            '--text-muted': 'var(--text-secondary)',
            '--map-fill': 'var(--bg-chip)',
            '--map-stroke': 'var(--bg-card)',
            '--bg-hover': 'color-mix(in srgb, var(--text-primary) 5%, transparent)',
            '--font-display': 'var(--font-sans)',
            '--map-glow-filter': 'none',
            '--map-hover-filter': 'none',
            '--shadow-sm': 'none',
            '--shadow-md': 'none',
        };
        Object.entries(alias).forEach(([nombre, destino]) => {
            expect(valor(raiz, nombre), nombre).toBe(destino);
        });
        expect(valor(raiz, '--shadow-lg')).toContain('rgb(0 0 0');
        expect(valor(raiz, '--chart-fill-opacity')).toBe('0.08');
    });

    it('fuentes y radios', () => {
        expect(valor(raiz, '--font-sans').startsWith("'Geist'")).toBe(true);
        expect(valor(raiz, '--font-mono').startsWith("'Geist Mono'")).toBe(true);
        expect(valor(raiz, '--radius-sm')).toBe('3px');
        expect(valor(raiz, '--radius')).toBe('4px');
        expect(valor(raiz, '--radius-lg')).toBe('6px');
    });
});

describe('index.html', () => {
    it('carga Geist y Geist Mono y no Source Sans', () => {
        const html = leer('../../index.html');
        expect(html).toContain('family=Geist:');
        expect(html).toContain('family=Geist+Mono:');
        expect(html).not.toContain('Source+Sans');
    });
});

describe('archivos migrados', () => {
    it('sin colores fijos ni píldoras', () => {
        MIGRADOS.forEach((archivo) => {
            const lineas = leer(`./${archivo}`)
                .replace(/\/\*[\s\S]*?\*\//g, '')
                .split('\n')
                .filter((l) => !l.includes('mask-image'));
            lineas.forEach((l) => {
                expect(l, `${archivo}: ${l}`).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
            });
            const originales = leer(`./${archivo}`).split('\n').filter((l) => l.includes('999px'));
            originales.forEach((l) => {
                expect(l.trim().endsWith('/* píldora permitida */'), `${archivo}: ${l}`).toBe(true);
            });
        });
    });
});

// Etapa 2: los colores de los gráficos salen de la paleta (--serie-*, --accent). Desde la etapa 3
// estas hojas también están en MIGRADOS (sin píldoras); la lista queda como guarda de los gráficos.
const SIN_COLORES_FIJOS = ['mercados.css', 'projections.css', 'ied.css', 'fiscal.css', 'pibModal.css', 'regional.css'];

// Componentes con colores fijos que todavía faltan (se migran en la etapa 4, con la portada).
const JS_PENDIENTES = ['app/shell/LandingRibbons.jsx'];

const archivosJs = (carpeta) => fs.readdirSync(carpeta, { withFileTypes: true }).flatMap((entrada) => {
    const ruta = `${carpeta}/${entrada.name}`;
    if (entrada.isDirectory()) return archivosJs(ruta);
    return /\.jsx?$/.test(entrada.name) && !entrada.name.includes('.test.') ? [ruta] : [];
});

describe('colores de los gráficos', () => {
    it('las hojas de las secciones con gráficos no tienen colores fijos', () => {
        SIN_COLORES_FIJOS.forEach((archivo) => {
            leer(`./${archivo}`)
                .replace(/\/\*[\s\S]*?\*\//g, '')
                .split('\n')
                .forEach((l) => {
                    expect(l, `${archivo}: ${l}`).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
                });
        });
    });

    it('los componentes usan variables de la paleta, no colores fijos', () => {
        // fileURLToPath (no .pathname) para que una ruta con espacios o tildes no quede con %20.
        const src = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');
        const conColor = archivosJs(src)
            .map((ruta) => ruta.slice(src.length + 1))
            .filter((ruta) => !JS_PENDIENTES.includes(ruta))
            .filter((ruta) => /['"`]#[0-9a-f]{3,8}['"`]/i.test(leer(`../${ruta}`)));
        expect(conColor).toEqual([]);
    });
});
