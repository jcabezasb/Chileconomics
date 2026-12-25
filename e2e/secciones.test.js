// Prueba de humo: abre el sitio ya construido en un Chrome de verdad, en escritorio y en teléfono. Detecta lo que las
// pruebas de funciones no ven: errores de consola, gráficos en blanco, fichas invisibles, páginas que se desbordan o
// que saltan al cargar. Usa el Chrome instalado en el equipo: `npm run build && npm run test:navegador`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { setTimeout as esperar } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { BLOG_POST_PATHS, SECTION_PATHS } from '../src/app/routes.js';

const PANTALLAS = { escritorio: { width: 1200, height: 900 }, telefono: { width: 390, height: 844 } };
const SECCIONES = ['indicadores', 'mercados', 'proyecciones', 'regiones', 'ied', 'pib', 'fiscal', 'fuentes'];
const RUTAS = [
    ...Object.values(SECTION_PATHS), ...Object.values(BLOG_POST_PATHS), ...SECCIONES.map((seccion) => `/datos#${seccion}`)
];
const SALTO_MAXIMO = 0.1; // límite de "bueno" de Google para el salto de diseño (CLS)
const DEMORA_DATOS = 300; // ms: en local los datos llegan al instante y no se vería el estado de carga

let servidor;
let navegador;

before(async () => {
    // Los mismos encabezados que en producción: así también se ve si la política de seguridad bloquea algo.
    const { headers } = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url)));
    const comunes = headers.find(({ source }) => source === '/(.*)').headers;
    servidor = await preview({
        logLevel: 'error',
        preview: { port: 0, headers: Object.fromEntries(comunes.map(({ key, value }) => [key, value])) }
    });
    navegador = await chromium.launch({ channel: 'chrome' });
});

after(async () => {
    await navegador?.close();
    await servidor?.close();
});

// Abre una ruta, espera sus datos y entrega la página y los errores que fue dejando.
const abrir = async (ruta, pantalla) => {
    const pagina = await navegador.newPage({ viewport: PANTALLAS[pantalla] });
    const errores = [];
    pagina.on('pageerror', (error) => errores.push(error.message));
    pagina.on('console', (mensaje) => mensaje.type() === 'error' && errores.push(mensaje.text()));
    // Lo que solo existe en Vercel: el asistente (se responde como inactivo) y las métricas.
    await pagina.route('**/api/chat', (pedido) => pedido.fulfill({ json: {} }));
    await pagina.route('**/_vercel/**', (pedido) => pedido.fulfill({ contentType: 'text/javascript', body: '' }));
    await pagina.route('**/data/gold/**', async (pedido) => {
        await esperar(DEMORA_DATOS);
        await pedido.continue();
    });
    await pagina.addInitScript(() => {
        window.salto = 0;
        new PerformanceObserver((lista) => lista.getEntries().forEach((cambio) => {
            if (!cambio.hadRecentInput) window.salto += cambio.value;
        })).observe({ type: 'layout-shift', buffered: true });
    });
    await pagina.goto(new URL(ruta, servidor.resolvedUrls.local[0]).href, { waitUntil: 'networkidle' });
    return { pagina, errores };
};

for (const pantalla of Object.keys(PANTALLAS)) {
    test(`páginas en ${pantalla}`, { concurrency: 4 }, async (t) => {
        await Promise.all(RUTAS.map((ruta) => t.test(ruta, async () => {
            const { pagina, errores } = await abrir(ruta, pantalla);
            const estado = await pagina.evaluate(() => ({
                texto: document.querySelector('main').innerText.trim().length,
                desborde: document.documentElement.scrollWidth - window.innerWidth,
                salto: window.salto,
                // Un gráfico sin ancho o sin ninguna marca está en blanco.
                graficos: [...document.querySelectorAll('.plot')].map((grafico) => (
                    grafico.clientWidth > 50 && grafico.querySelectorAll('svg path, svg rect').length > 0
                ))
            }));
            assert.deepEqual(errores, []);
            assert.ok(estado.texto > 50, 'la página está vacía');
            assert.ok(estado.desborde <= 0, `se desborda ${estado.desborde} px hacia el lado`);
            assert.ok(estado.salto < SALTO_MAXIMO, `salta al cargar (${estado.salto.toFixed(3)})`);
            assert.ok(estado.graficos.every(Boolean), 'hay un gráfico en blanco');
            if (['indicadores', 'mercados', 'proyecciones', 'fiscal'].some((id) => ruta.endsWith(`#${id}`))) {
                assert.ok(estado.graficos.length > 0, 'faltan los gráficos');
            }
            await pagina.close();
        })));
    });
}

// Cada ficha se abre entrando directo a su sección, sin haber pasado por otra que cargue sus estilos.
const FICHAS = {
    'ficha de un indicador': ['/datos#indicadores', '.indicator-card'],
    'ficha desde la dirección': ['/datos#ipc', null],
    'detalle del PIB': ['/datos#pib', 'text=Ver detalle']
};
for (const [nombre, [ruta, boton]] of Object.entries(FICHAS)) {
    test(nombre, async () => {
        const { pagina, errores } = await abrir(ruta, 'escritorio');
        if (boton) await pagina.locator(boton).first().click();
        const ficha = pagina.getByRole('dialog');
        await ficha.waitFor();
        const { height } = await ficha.boundingBox();
        assert.ok(height > 300, `la ficha mide ${height} px de alto`);
        assert.equal(await ficha.evaluate((nodo) => {
            const { left, top, width } = nodo.getBoundingClientRect();
            return nodo.contains(document.elementFromPoint(left + width / 2, Math.max(top, 0) + 100));
        }), true, 'la ficha está tapada');
        await pagina.keyboard.press('Escape');
        await ficha.waitFor({ state: 'detached' });
        assert.deepEqual(errores, []);
        await pagina.close();
    });
}
