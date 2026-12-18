import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

const leer = (ruta) => fs.readFileSync(new URL(ruta, import.meta.url), 'utf8');
const variables = leer('./variables.css');

// Archivos CSS ya migrados al rediseño; cada etapa amplía esta lista.
const MIGRADOS = ['base.css'];

// Texto entre la llave que sigue al selector y su llave de cierre.
function bloque(css, selector) {
    const inicio = css.indexOf(selector);
    if (inicio === -1) throw new Error(`No se encontró ${selector}`);
    const abre = css.indexOf('{', inicio);
    let nivel = 0;
    for (let i = abre; i < css.length; i += 1) {
        if (css[i] === '{') nivel += 1;
        if (css[i] === '}') nivel -= 1;
        if (nivel === 0) return css.slice(abre + 1, i);
    }
    throw new Error(`Llave sin cerrar en ${selector}`);
}

// Valor recortado de la variable `--nombre:` dentro de un bloque (undefined si no existe).
function valor(texto, nombre) {
    const m = texto.match(new RegExp(`${nombre}:\\s*([^;]+);`));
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
        expect(valor(claro, '--accent-text')).toBe('#00875a');
        expect(valor(claro, '--bg-primary')).toBe('#fafafa');
        expect(valor(claro, '--serie-2')).toBe('#0a0a0a');
    });

    it('el bloque prefers-color-scheme repite el tema oscuro', () => {
        TOKENS_POR_TEMA.forEach((token) => {
            expect(valor(oscuroSistema, token), token).toBe(valor(oscuro, token));
        });
    });

    it('los alias antiguos existen y apuntan a tokens nuevos', () => {
        const alias = [
            '--color-accent', '--chart-neon', '--chart-neon-soft', '--map-fill', '--map-fill-hover',
            '--map-fill-selected', '--map-stroke', '--growth-pos', '--growth-pos-soft',
            '--growth-pos-fade', '--growth-neg', '--growth-neg-soft', '--growth-neg-fade',
            '--trend-up-neon', '--trend-down-neon', '--trend-neutral', '--text-muted', '--bg-hover',
            '--font-display', '--map-glow-filter', '--map-hover-filter', '--shadow-sm',
            '--shadow-md', '--shadow-lg',
        ];
        alias.forEach((nombre) => {
            const v = valor(raiz, nombre);
            expect(v, nombre).toBeDefined();
            expect(v.includes('var(--') || v === 'none', `${nombre}: ${v}`).toBe(true);
        });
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
