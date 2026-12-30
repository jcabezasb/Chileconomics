// "Atrás", foco y teclado: lo que se abre encima de la página (fichas, ventanas, libros y el asistente) se cierra con "atrás"
// sin salir de ella, no deja pasos de más en el historial y no suelta el foco. Corre sobre el build, como secciones.test.js.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const EQUIPOS = {
    escritorio: { viewport: { width: 1200, height: 900 } },
    telefono: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
};

let servidor;
let navegador;
before(async () => {
    servidor = await preview({ logLevel: 'error', preview: { port: 0 } });
    navegador = await chromium.launch({ channel: 'chrome' });
});
after(async () => {
    await navegador?.close();
    await servidor?.close();
});

// Llega a `ruta` desde Contacto: así se nota si "atrás" se sale de la página. `sinDatos`: archivos de gold que fallan.
const abrir = async (ruta, equipo = 'escritorio', sinDatos = null) => {
    const contexto = await navegador.newContext(EQUIPOS[equipo]);
    const pagina = await contexto.newPage();
    pagina.setDefaultTimeout(8000);
    const errores = [];
    pagina.on('pageerror', (error) => errores.push(error.message));
    await pagina.route('**/api/chat', (pedido) => pedido.fulfill(pedido.request().method() === 'GET'
        ? { json: { activo: true, disponible: true } }
        : {
            headers: { 'content-type': 'application/x-ndjson' },
            body: `${JSON.stringify({
                tipo: 'fin', respuesta: 'Así va.', consultas: [], documentos: [],
                graficos: [{ clave: 'tpm', titulo: 'TPM', seccion: 'mercados', puntos: [{ date: '2026-01-01', value: 4 }, { date: '2026-02-01', value: 5 }] }]
            })}\n`
        }));
    await pagina.route('**/_vercel/**', (pedido) => pedido.fulfill({ contentType: 'text/javascript', body: '' }));
    if (sinDatos) await pagina.route(sinDatos, (pedido) => pedido.fulfill({ status: 500, body: '' }));
    const base = servidor.resolvedUrls.local[0];
    await pagina.goto(new URL('/contacto', base).href);
    await pagina.goto(new URL(ruta, base).href, { waitUntil: 'networkidle' });
    return { pagina, errores, cerrar: () => contexto.close() };
};

const lugar = (pagina) => pagina.evaluate(() => window.location.pathname + window.location.hash);
const altura = (pagina) => pagina.evaluate(() => Math.round(window.scrollY));
const quieto = (pagina) => pagina.waitForTimeout(500); // lo que dura un cierre y su vuelta en el historial
const ventana = (pagina) => pagina.locator('.indicator-modal, dialog[open]');
const enfocado = (pagina, selector) => pagina.evaluate((s) => Boolean(document.activeElement?.closest(s)), selector);

const ABRIR = {
    'ficha de un indicador': ['/datos', '.indicator-card', '/datos#ipc', 1],
    'detalle del PIB': ['/datos#pib', 'text=Ver detalle', '/datos#pib', 0],
    'tabla de Regiones': ['/datos#regiones', '.regional-pib-card.is-clickable', '/datos#regiones', 0],
    'tabla de Comercio exterior': ['/datos#comercio', '[aria-label="Ver los datos"]', '/datos#comercio', 0],
    'libro': ['/datos#biblioteca', '[id^="lomo-"]', null, 2]
};
const tocar = (pagina, selector, cual) => pagina.locator(selector).nth(cual).click({ position: { x: 8, y: 8 } });

for (const equipo of Object.keys(EQUIPOS)) {
    for (const [nombre, [ruta, selector, abierta, cual]] of Object.entries(ABRIR)) {
        test(`${nombre}: "atrás" la cierra y cerrarla no deja pasos de más (${equipo})`, async () => {
            const { pagina, errores, cerrar } = await abrir(ruta, equipo);
            await pagina.locator(selector).nth(cual).scrollIntoViewIfNeeded();
            const antes = await altura(pagina);

            await tocar(pagina, selector, cual);
            await ventana(pagina).waitFor();
            if (abierta) assert.equal(await lugar(pagina), abierta);
            await pagina.goBack();
            await ventana(pagina).waitFor({ state: 'detached' });
            assert.equal(await lugar(pagina), ruta);
            assert.equal(await altura(pagina), antes);

            // Con Escape se cierra igual, y "atrás" ya no tiene nada que cerrar: va a la página anterior.
            for (let vez = 0; vez < 2; vez += 1) {
                await tocar(pagina, selector, cual);
                await ventana(pagina).waitFor();
                await pagina.keyboard.press('Escape');
                await ventana(pagina).waitFor({ state: 'detached' });
                await quieto(pagina);
            }
            assert.equal(await lugar(pagina), ruta);
            assert.equal(await altura(pagina), antes);
            await pagina.goBack();
            await pagina.waitForURL('**/contacto');
            assert.equal(await ventana(pagina).count(), 0);
            assert.deepEqual(errores, []);
            await cerrar();
        });
    }

    test(`asistente: "atrás" y Escape cierran solo lo de más arriba (${equipo})`, async () => {
        const { pagina, errores, cerrar } = await abrir('/datos', equipo);
        const panel = pagina.locator('.asistente-panel');
        await tocar(pagina, '.indicator-card', 1);
        await ventana(pagina).waitFor();
        for (const salir of [() => pagina.keyboard.press('Escape'), () => pagina.goBack()]) {
            await pagina.keyboard.press('Control+k');
            await panel.waitFor();
            await salir();
            await panel.waitFor({ state: 'detached' });
            await quieto(pagina);
            assert.equal(await ventana(pagina).count(), 1, 'también se cerró la ficha');
            assert.equal(await lugar(pagina), '/datos#ipc');
            assert.ok(await enfocado(pagina, '.indicator-modal'), 'el foco no volvió a la ficha');
        }
        await pagina.keyboard.press('Escape');
        await ventana(pagina).waitFor({ state: 'detached' });
        await quieto(pagina);
        assert.equal(await lugar(pagina), '/datos');

        // Sin ficha debajo: abrir el panel y cerrarlo con "atrás" deja en la misma página.
        await pagina.locator('.recorrido-preguntar').click();
        await panel.waitFor();
        await pagina.goBack();
        await panel.waitFor({ state: 'detached' });
        assert.equal(await lugar(pagina), '/datos');
        await pagina.goBack();
        await pagina.waitForURL('**/contacto');
        assert.deepEqual(errores, []);
        await cerrar();
    });
}

test('asistente: "Ver en el sitio" lleva a la sección y "atrás" vuelve a la página, sin pasos vacíos', async () => {
    const { pagina, cerrar } = await abrir('/datos#pib');
    // La primera vez, desde la página; la segunda, con una ventana abierta debajo.
    for (const conVentana of [false, true]) {
        if (conVentana) {
            await tocar(pagina, 'text=Ver detalle', 0);
            await ventana(pagina).waitFor();
        }
        await pagina.keyboard.press('Control+k');
        await pagina.locator('.asistente-entrada').fill('¿Cómo va?');
        await pagina.keyboard.press('Enter');
        await pagina.getByRole('button', { name: 'Ver en el sitio' }).last().click();
        await pagina.locator('.mk-section').waitFor();
        await quieto(pagina);
        assert.equal(await lugar(pagina), '/datos#mercados');
        assert.equal(await ventana(pagina).count(), 0);
        await pagina.goBack();
        await quieto(pagina);
        assert.equal(await lugar(pagina), '/datos#pib');
    }
    await pagina.goBack();
    await pagina.waitForURL('**/contacto');
    await cerrar();
});

test('enlace directo a una ficha y a un libro: cerrar deja la sección, y "adelante" y recargar no abren nada de más', async () => {
    const { pagina, cerrar } = await abrir('/datos#ipc');
    await ventana(pagina).waitFor();
    await pagina.keyboard.press('Escape');
    await ventana(pagina).waitFor({ state: 'detached' });
    assert.equal(await lugar(pagina), '/datos');
    await pagina.goBack();
    await pagina.waitForURL('**/contacto');

    await pagina.goto(new URL('/datos#biblioteca', pagina.url()).href);
    await tocar(pagina, '[id^="lomo-"]', 2);
    await ventana(pagina).waitFor();
    const libro = await lugar(pagina);
    await pagina.getByRole('button', { name: /^Siguiente/ }).click();
    await pagina.waitForFunction((antes) => !window.location.href.endsWith(antes), libro);
    await pagina.keyboard.press('Escape');
    await ventana(pagina).waitFor({ state: 'detached' });
    assert.equal(await lugar(pagina), '/datos#biblioteca');
    await pagina.goBack();
    await pagina.waitForURL('**/contacto');

    // Recargar con una ventana abierta: la entrada de esa ventana no queda como un "atrás" que no hace nada.
    await pagina.goto(new URL('/datos#pib', pagina.url()).href);
    await tocar(pagina, 'text=Ver detalle', 0);
    await ventana(pagina).waitFor();
    await pagina.reload({ waitUntil: 'networkidle' });
    await quieto(pagina);
    assert.equal(await ventana(pagina).count(), 0);
    await pagina.goForward();
    await quieto(pagina);
    await pagina.goBack();
    await pagina.waitForURL('**/contacto');
    await cerrar();
});

for (const [nombre, [ruta, selector, , cual]] of Object.entries(ABRIR)) {
    test(`${nombre}: Tab no llega a lo que queda detrás y el foco vuelve al cerrar`, async () => {
        const { pagina, cerrar } = await abrir(ruta);
        await tocar(pagina, selector, cual);
        await ventana(pagina).waitFor();
        for (const tecla of ['Tab', 'Shift+Tab']) {
            for (let i = 0; i < 25; i += 1) {
                await pagina.keyboard.press(tecla);
                // En el body, el foco está en la barra del navegador: también pasa con un <dialog>.
                assert.ok(await enfocado(pagina, '.indicator-modal, dialog[open]')
                    || await pagina.evaluate(() => document.activeElement === document.body), `${tecla} ${i + 1}: el foco se escapó`);
            }
        }
        await pagina.keyboard.press('Escape');
        await ventana(pagina).waitFor({ state: 'detached' });
        await quieto(pagina);
        if (selector !== 'text=Ver detalle') assert.ok(await enfocado(pagina, selector), 'el foco no volvió a lo que la abrió');
        await cerrar();
    });
}

for (const [ruta, tarjeta] of [['/datos', '.indicator-card'], ['/datos#regiones', '.regional-pib-card']]) {
    test(`con teclado, el rango de una tarjeta cambia sin abrir la ficha (${ruta})`, async () => {
        const { pagina, cerrar } = await abrir(ruta);
        const rango = pagina.locator(tarjeta).first().getByRole('button', { name: '5A' });
        for (const [boton, tecla] of [[rango, 'Enter'], [pagina.locator(tarjeta).first().getByRole('button', { name: '2A' }), 'Space']]) {
            await boton.press(tecla);
            assert.equal(await boton.getAttribute('aria-pressed'), 'true');
            assert.equal(await ventana(pagina).count(), 0);
        }
        await pagina.locator(tarjeta).first().press('Enter');
        await ventana(pagina).waitFor();
        await cerrar();
    });
}

test('al cambiar de página el foco pasa a su título, y la barra de abajo no tapa lo enfocado', async () => {
    const { pagina, cerrar } = await abrir('/datos#pib');
    const titulo = await pagina.locator('.sigue b').innerText();
    await pagina.locator('.sigue').press('Enter');
    await pagina.locator('h1', { hasText: titulo }).waitFor();
    assert.ok(await enfocado(pagina, 'h1'), 'el foco no pasó al título');
    await pagina.goto(new URL('/datos#fiscal', pagina.url()).href);
    await pagina.reload({ waitUntil: 'networkidle' });
    for (let i = 0; i < 40; i += 1) {
        await pagina.keyboard.press('Tab');
        const tapado = await pagina.evaluate(() => {
            const nodo = document.activeElement;
            if (!nodo.closest('main')) return false;
            return nodo.getBoundingClientRect().top >= document.querySelector('.recorrido').getBoundingClientRect().top;
        });
        assert.equal(tapado, false, `Tab ${i + 1}: la barra tapa el foco`);
    }
    await cerrar();
});

test('Comercio exterior: con teclado se elige un producto, y la ficha del cobre vuelve a la sección con "atrás"', async () => {
    const { pagina, errores, cerrar } = await abrir('/datos#comercio');
    const cobre = pagina.locator('.fiscal-kpi', { hasText: 'Peso del cobre' });
    await cobre.press('Enter');
    assert.equal(await cobre.getAttribute('aria-pressed'), 'true');
    for (const salir of [() => pagina.goBack(), null]) {
        await pagina.getByRole('link', { name: 'Ver el precio del cobre' }).press('Enter');
        await ventana(pagina).waitFor();
        assert.equal(await lugar(pagina), '/datos#cobre');
        if (!salir) break;
        await salir();
        await ventana(pagina).waitFor({ state: 'detached' });
        assert.equal(await lugar(pagina), '/datos#comercio');
        await quieto(pagina);
        await cobre.press('Enter');
    }
    // Cerrada con Escape, "atrás" vuelve a Comercio y no la abre de nuevo.
    await pagina.keyboard.press('Escape');
    await ventana(pagina).waitFor({ state: 'detached' });
    assert.equal(await lugar(pagina), '/datos');
    await pagina.goBack();
    await pagina.locator('.comercio-section').waitFor();
    assert.equal(await ventana(pagina).count(), 0);
    assert.deepEqual(errores, []);
    await cerrar();
});

for (const [ruta, paquete] of [['/datos', 'indicadores'], ['/datos#mercados', 'mercados'], ['/datos#regiones', 'regiones']]) {
    test(`si faltan los datos de ${paquete}, la sección lo dice`, async () => {
        const { pagina, errores, cerrar } = await abrir(ruta, 'escritorio', `**/paquetes/${paquete}.json`);
        await pagina.getByText('No se pudieron cargar los datos').waitFor();
        assert.deepEqual(errores, []);
        await cerrar();
    });
}
