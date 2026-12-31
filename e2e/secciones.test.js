// Prueba de humo: abre el sitio ya construido en un Chrome de verdad, en escritorio y en teléfono. Detecta lo que las
// pruebas de funciones no ven: errores de consola, gráficos en blanco, fichas invisibles, páginas que se desbordan o
// que saltan al cargar. Usa el Chrome instalado en el equipo: `npm run build && npm run test:navegador`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { setTimeout as esperar } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { BLOG_POST_PATHS, PARADAS, SECTION_PATHS } from '../src/app/routes.js';

const PANTALLAS = { escritorio: { width: 1200, height: 900 }, telefono: { width: 390, height: 844 } };
const RUTAS = [
    ...Object.values(SECTION_PATHS), ...Object.values(BLOG_POST_PATHS), '/datos#indicadores',
    ...PARADAS.map(({ href }) => href).filter((href) => href.includes('#'))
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
const abrir = async (ruta, pantalla, asistente = {}) => {
    const pagina = await navegador.newPage({ viewport: PANTALLAS[pantalla] });
    const errores = [];
    pagina.on('pageerror', (error) => errores.push(error.message));
    pagina.on('console', (mensaje) => mensaje.type() === 'error' && errores.push(mensaje.text()));
    // Lo que solo existe en Vercel: el asistente (inactivo, salvo que la prueba lo simule) y las métricas.
    await pagina.route('**/api/chat', (pedido) => pedido.fulfill({ json: asistente }));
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
            // En un equipo cargado, la red queda quieta antes de que se dibuje la página: se la espera. Si no llega, abajo falla.
            await pagina.waitForFunction(() => document.querySelector('main')?.innerText.trim().length > 50, null, { timeout: 10000 }).catch(() => {});
            // Un gráfico se dibuja un instante después de aparecer, cuando el navegador lo mide: se le espera. Si no llega, abajo falla.
            await pagina.waitForFunction(() => [...document.querySelectorAll('.plot')].every((grafico) => grafico.querySelector('svg path, svg rect')), null, { timeout: 5000 }).catch(() => {});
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
            if (['indicadores', 'mercados', 'proyecciones', 'comercio', 'fiscal'].some((id) => ruta.endsWith(`#${id}`))) {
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

// Puntos pintados en la curva: 0 si el canvas está en blanco.
const pintados = (pagina) => pagina.locator('.cielo canvas').evaluate((canvas) => (
    canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data.filter((valor, i) => i % 4 === 3 && valor).length
));

test('recorrido: la curva sigue de una página a otra, y el botón atrás vuelve', async () => {
    const { pagina, errores } = await abrir('/datos', 'escritorio');
    const titulo = pagina.locator('h1');
    const actual = pagina.locator('.recorrido nav > [aria-current]');
    assert.ok(await pintados(pagina) > 1000, 'la curva está en blanco');
    await pagina.locator('.cielo canvas').evaluate((canvas) => { canvas.dataset.mismo = 'si'; });

    await pagina.getByRole('button', { name: 'Datos' }).click();
    await pagina.locator('.recorrido').getByRole('link', { name: /^Regiones/ }).click();
    assert.equal(await titulo.innerText(), 'Regiones');
    assert.equal(await actual.innerText(), 'Datos');
    await pagina.locator('.recorrido-paginas').waitFor({ state: 'detached' });
    assert.equal(await pagina.title(), 'Regiones | Chileconomics');
    await pagina.locator('.sigue').click();
    assert.equal(await titulo.innerText(), 'Inversión extranjera');
    assert.equal(await pagina.evaluate(() => window.scrollY), 0);
    assert.equal(await pagina.locator('.cielo canvas').getAttribute('data-mismo'), 'si');

    await pagina.goBack();
    assert.equal(await titulo.innerText(), 'Regiones');
    assert.deepEqual(errores, []);
    await pagina.close();
});

test('teléfono: la barra cabe entera, y cada grupo abre sus páginas y se cierra', async () => {
    const { pagina, errores } = await abrir('/datos#biblioteca', 'telefono', { activo: true, disponible: true });
    const barra = pagina.locator('.recorrido');
    await barra.getByRole('button', { name: 'Preguntar' }).waitFor();
    // 360 px: los teléfonos más angostos usan una barra más apretada (linea.css).
    for (const ancho of [390, 360]) {
        await pagina.setViewportSize({ width: ancho, height: 844 });
        const botones = await barra.locator('nav > *, .recorrido-preguntar').evaluateAll((todos) => todos.map((uno) => {
            const { left, right } = uno.getBoundingClientRect();
            return [Math.round(left), Math.round(right)];
        }));
        assert.equal(botones.length, 5);
        botones.forEach(([izquierda, derecha], i) => {
            assert.ok(izquierda >= (botones[i - 1]?.[1] ?? 0) - 1 && derecha <= ancho, `a ${ancho} px la barra no cabe o se superpone`);
        });
    }
    await pagina.setViewportSize({ width: 390, height: 844 });

    const respaldo = barra.getByRole('button', { name: 'Respaldo' });
    const paginas = barra.locator('.recorrido-paginas');
    await respaldo.click();
    assert.match(await paginas.locator('[aria-current="page"]').innerText(), /^Biblioteca/);
    assert.equal(await paginas.getByRole('link').count(), 3);
    await barra.getByRole('button', { name: 'Datos' }).click();
    assert.equal(await paginas.getByRole('link').count(), 8);

    // Se cierra con Escape (el foco vuelve al botón) y al tocar fuera.
    await pagina.keyboard.press('Escape');
    await paginas.waitFor({ state: 'detached' });
    assert.ok(await barra.getByRole('button', { name: 'Datos' }).evaluate((boton) => boton === document.activeElement));
    await respaldo.click();
    await pagina.mouse.click(195, 200);
    await paginas.waitFor({ state: 'detached' });

    await barra.getByRole('link', { name: 'Inicio' }).click();
    assert.equal(new URL(pagina.url()).pathname, '/');
    assert.deepEqual(errores, []);
    await pagina.close();
});

test('barra: un grupo abierto se cierra con "atrás" y al tocar el espacio libre de la barra', async () => {
    const { pagina, errores } = await abrir('/datos#pib', 'escritorio');
    const barra = pagina.locator('.recorrido');
    const paginas = barra.locator('.recorrido-paginas');
    await barra.getByRole('button', { name: 'Datos' }).click();
    await paginas.getByRole('link', { name: /^Regiones/ }).click();
    await paginas.waitFor({ state: 'detached' });

    await barra.getByRole('button', { name: 'Respaldo' }).click();
    await paginas.waitFor();
    await pagina.goBack();
    await paginas.waitFor({ state: 'detached', timeout: 5000 });

    await barra.getByRole('button', { name: 'Respaldo' }).click();
    await paginas.waitFor();
    const { x, y, width, height } = await barra.locator('nav').boundingBox();
    await pagina.mouse.click(x + width - 5, y + height / 2);
    await paginas.waitFor({ state: 'detached', timeout: 5000 });
    assert.deepEqual(errores, []);
    await pagina.close();
});

for (const equipo of ['escritorio', 'telefono']) {
    test(`"atrás" y "adelante" dejan la página donde uno estaba (${equipo})`, async () => {
        const { pagina, errores } = await abrir('/', equipo);
        const posicion = () => pagina.evaluate(() => Math.round(window.scrollY));
        const ir = async (grupo, nombre) => {
            await pagina.locator('.recorrido').getByRole('button', { name: grupo }).click();
            await pagina.locator('.recorrido-paginas').getByRole('link', { name: nombre }).click();
            await pagina.waitForTimeout(1500);
        };
        await pagina.locator('.indice').waitFor();
        await pagina.evaluate(() => window.scrollTo(0, 900));
        await ir('Datos', /^Tasas y mercados/);
        await pagina.evaluate(() => window.scrollTo(0, 500));
        await ir('Más', /^Contacto/);

        await pagina.goBack();
        await pagina.waitForTimeout(1500);
        assert.equal(await posicion(), 500);
        await pagina.goBack();
        await pagina.waitForTimeout(1500);
        assert.equal(await posicion(), 900);
        await pagina.goForward();
        await pagina.waitForTimeout(1500);
        assert.equal(await posicion(), 500);
        assert.deepEqual(errores, []);
        await pagina.close();
    });
}

test('portada: parte con el nombre del sitio y al bajar muestra las cifras', async () => {
    const { pagina, errores } = await abrir('/', 'escritorio');
    assert.equal((await pagina.locator('h1').innerText()).replace(/\s/g, ''), 'Chileconomics');
    assert.equal(await pagina.locator('.cielo-indicadores').isVisible(), false);
    await pagina.getByRole('button', { name: 'Ver las cifras' }).click();
    await pagina.locator('.cielo-indicadores').waitFor();
    await pagina.getByRole('button', { name: /^Cobre/ }).click();
    assert.match(await pagina.locator('.cielo-cifra').innerText(), /US\$\s*\d/);
    assert.deepEqual(errores, []);
    await pagina.close();
});

test('arrastrar sobre la curva arma una pregunta para el asistente', async () => {
    const { pagina, errores } = await abrir('/datos', 'escritorio', { activo: true });
    await pagina.mouse.move(300, 380);
    await pagina.mouse.down();
    await pagina.mouse.move(700, 380, { steps: 5 });
    await pagina.mouse.up();
    await pagina.getByRole('button', { name: /^¿Qué pasó con la inflación entre .+ y .+\?$/ }).waitFor();

    // Con el teclado: una flecha lee el dato anterior y Escape vuelve al último.
    const curva = pagina.getByRole('slider', { name: /Variación del IPC/ });
    const ultimo = await curva.getAttribute('aria-valuetext');
    await curva.press('Escape');
    await curva.press('ArrowLeft');
    assert.notEqual(await curva.getAttribute('aria-valuetext'), ultimo);
    assert.deepEqual(errores, []);
    await pagina.close();
});

test('una ventana que se está cerrando ya no recibe clics', async () => {
    const { pagina, errores } = await abrir('/datos#regiones', 'escritorio');
    await pagina.getByRole('button', { name: /^PIB Real/ }).first().click();
    const boton = pagina.getByRole('dialog').getByRole('button').first();
    await boton.waitFor();
    // Todo dentro de la página, para mirar justo mientras se cierra (dura un cuarto de segundo).
    const alcanzable = await boton.evaluate(async (nodo) => {
        const { x, y, width, height } = nodo.getBoundingClientRect();
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        while (!nodo.closest('.se-cierra')) await new Promise(requestAnimationFrame);
        return nodo.contains(document.elementFromPoint(x + width / 2, y + height / 2));
    });
    assert.equal(alcanzable, false);
    await pagina.getByRole('dialog').waitFor({ state: 'detached' });
    assert.deepEqual(errores, []);
    await pagina.close();
});

test('lago de datos: del catálogo a una tabla, y el botón atrás vuelve', async () => {
    const { pagina, errores } = await abrir('/datos#lago', 'escritorio');
    // Las tablas se piden a GitHub: aquí se responden con el archivo del repositorio.
    await pagina.route('https://raw.githubusercontent.com/**', (pedido) => {
        const archivo = new URL(pedido.request().url()).pathname.split('/').slice(4).join('/');
        return pedido.fulfill({
            headers: { 'access-control-allow-origin': '*' }, body: readFileSync(new URL(`../${archivo}`, import.meta.url))
        });
    });
    await pagina.getByRole('button', { name: /^Gold/ }).click();
    await pagina.getByPlaceholder(/^Buscar/).fill('dólar observado');
    await pagina.getByRole('button', { name: 'Dólar observado', exact: true }).click();
    await pagina.getByRole('region', { name: 'Filas de la tabla' }).waitFor();
    assert.match(pagina.url(), /#lago\/gold\/series\/dolar$/);
    assert.equal(await pagina.locator('h1').innerText(), 'Lago de datos');
    assert.match(await pagina.locator('.lago-filas tbody tr').first().innerText(), /^\d{4}-\d{2}-\d{2}\s+[\d.,]+$/);

    await pagina.goBack();
    await pagina.getByPlaceholder(/^Buscar/).waitFor();
    assert.deepEqual(errores, []);
    await pagina.close();
});

for (const pantalla of Object.keys(PANTALLAS)) {
    test(`tema del lago en ${pantalla}: mapa, datos de cada capa y esquema de una tabla`, async () => {
        const { pagina, errores } = await abrir('/datos#lago', pantalla);
        await pagina.route('https://raw.githubusercontent.com/**', (pedido) => {
            const archivo = new URL(pedido.request().url()).pathname.split('/').slice(4).join('/');
            return pedido.fulfill({
                headers: { 'access-control-allow-origin': '*' }, body: readFileSync(new URL(`../${archivo}`, import.meta.url))
            });
        });
        // En el mapa, el tema se abre en su lugar: sus tablas por capa y los temas con que las comparte.
        const temas = pagina.getByRole('region', { name: 'Mapa de temas' });
        const inflacion = temas.getByRole('button', { name: /^Inflación \d+ tablas/ });
        await inflacion.click();
        await temas.getByRole('region', { name: 'Gold' }).getByRole('button', { name: 'Inflación anual (IPC)' }).waitFor();
        await temas.getByRole('button', { name: /^Tasas de interés \(/ }).click();
        await temas.getByRole('button', { name: /^Inflación \(/ }).click();
        await temas.getByRole('button', { name: 'Volver al mapa' }).click();
        await temas.getByRole('region', { name: 'Gold' }).waitFor({ state: 'detached' });
        assert.equal(await inflacion.evaluate((boton) => boton === document.activeElement), true, 'el foco no vuelve al tema');
        await inflacion.click();
        await temas.getByRole('button', { name: 'Ver todos los datos' }).click();
        const mapa = pagina.getByRole('region', { name: 'Mapa de relaciones' });
        const encabezados = pagina.locator('.lago-filas thead');
        await encabezados.getByText('inflacion', { exact: true }).waitFor();
        assert.ok(await mapa.locator('path').count() > 10, 'faltan líneas en el mapa');
        // Un lector de pantalla recibe con cada tabla sus relaciones.
        const relacion = await mapa.getByRole('button', { name: /^IPC general bcch/ }).first().evaluate((boton) => (
            document.getElementById(boton.getAttribute('aria-describedby')).textContent));
        assert.match(relacion, /^Se usa en: IPC general/);
        await pagina.getByRole('button', { name: 'Copia de la fuente' }).click();
        await encabezados.getByText('indexDateString').waitFor();

        // Al volver de una tabla con "atrás", el tema sigue en la misma capa y a la misma altura.
        const ultima = pagina.locator('.lago-diccionario .lago-abrir').last();
        const altura = await ultima.evaluate((boton) => {
            window.scrollTo(0, boton.getBoundingClientRect().top + window.scrollY - 300);
            return Math.round(window.scrollY);
        });
        await ultima.click();
        await pagina.locator('.lago-diccionario').waitFor({ state: 'detached' });
        await pagina.waitForTimeout(500);
        await pagina.goBack();
        await encabezados.getByText('indexDateString').waitFor({ timeout: 5000 });
        await pagina.waitForTimeout(500);
        assert.equal(await pagina.evaluate(() => Math.round(window.scrollY)), altura);

        await mapa.getByRole('button', { name: /^IPC general bcch/ }).first().click();
        assert.match(pagina.url(), /#lago\/bronze\/bcch\/ipc_general$/);
        await pagina.getByRole('button', { name: 'Esquema' }).click();
        await pagina.getByText('Fecha del dato como la entrega el Banco Central').waitFor();
        const desborde = await pagina.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        assert.ok(desborde <= 0, `la página se desborda ${desborde} px`);
        assert.deepEqual(errores, []);
        await pagina.close();
    });

    test(`biblioteca en ${pantalla}: buscar, abrir un libro, pasar al siguiente y cerrarlo`, async () => {
        const { pagina, errores } = await abrir('/datos#biblioteca', pantalla);
        assert.ok(await pagina.locator('.estanteria').count() >= 4, 'faltan estanterías');
        await pagina.getByPlaceholder(/^Buscar/).fill('desempleo');
        await pagina.getByRole('button', { name: 'Abrir IPoM septiembre 2026' }).click();
        const libro = pagina.getByRole('dialog', { name: 'IPoM septiembre 2026' });
        await libro.getByRole('heading', { name: 'Ideas con «desempleo»' }).waitFor();
        assert.match(pagina.url(), /#biblioteca\/ipom-2026-09$/);
        await libro.getByRole('button', { name: 'Inflación', exact: true }).click(); // espera a que termine la animación
        await libro.getByRole('heading', { name: 'Inflación', exact: true }).waitFor();
        assert.match(await libro.getByRole('link', { name: 'Ir al documento' }).getAttribute('href'), /^https:\/\/www\.bcentral\.cl\//);

        // El siguiente es el que está al lado en la repisa, sea cual sea: agregar una ficha no debe romper esta prueba.
        const lomos = await pagina.locator('.lomo').evaluateAll((nodos) => nodos.map((nodo) => nodo.getAttribute('aria-label')));
        const vecino = lomos[lomos.indexOf('Abrir IPoM septiembre 2026') + 1];
        await libro.getByRole('button', { name: /^Siguiente/ }).click();
        await pagina.getByRole('dialog', { name: vecino.replace('Abrir ', ''), exact: true }).waitFor();
        await pagina.keyboard.press('Escape');
        await pagina.getByRole('dialog').waitFor({ state: 'detached' });
        assert.match(pagina.url(), /#biblioteca$/);
        // Con teclado se sigue desde el libro que se estaba leyendo.
        await pagina.waitForFunction((lomo) => document.activeElement?.getAttribute('aria-label') === lomo, vecino, { timeout: 3000 });
        assert.deepEqual(errores, []);
        await pagina.close();
    });
}

test('comercio exterior: la historia de cada producto se pide recién al elegirlo', async () => {
    const { pagina, errores } = await abrir('/datos#comercio', 'telefono');
    const pedidos = [];
    pagina.on('request', (pedido) => pedidos.push(new URL(pedido.url()).pathname.split('/').pop()));
    await pagina.getByRole('button', { name: /^Peso del cobre/ }).click();
    await pagina.getByRole('heading', { name: 'Cobre y todo lo demás que se exporta' }).waitFor();
    assert.ok(!pedidos.includes('comercio_exterior.json'), 'el cobre ya viene en el resumen');
    await pagina.getByRole('button', { name: 'Abrir Agro, silvicultura y pesca' }).click();
    await pagina.getByRole('button', { name: 'Fruta', exact: true }).click();
    await pagina.getByRole('heading', { name: 'Fruta', exact: true }).waitFor();
    await pagina.locator('.comercio-grafico .plot path').first().waitFor();
    assert.equal(pedidos.filter((nombre) => nombre === 'comercio_exterior.json').length, 1);
    assert.deepEqual(errores, []);
    await pagina.close();
});

test('comercio exterior: si falla la historia de un producto, elegir otro vuelve a cargarla', async () => {
    const { pagina } = await abrir('/datos#comercio', 'escritorio');
    let soltar;
    const espera = new Promise((listo) => { soltar = listo; });
    let pedidos = 0;
    await pagina.route('**/comercio_exterior.json', async (pedido) => {
        pedidos += 1;
        if (pedidos === 1) return pedido.fulfill({ status: 500, body: '' });
        await espera;
        return pedido.continue();
    });
    await pagina.getByRole('button', { name: 'Minería', exact: true }).click();
    const fallo = pagina.getByText('No se pudo cargar la historia de este producto.');
    await fallo.waitFor();
    await pagina.getByRole('button', { name: 'Industria', exact: true }).click();
    await pagina.getByRole('status', { name: 'Cargando la historia' }).waitFor({ timeout: 3000 });
    assert.equal(await fallo.count(), 0, 'sigue el error anterior mientras se carga');
    soltar();
    await pagina.locator('.comercio-grafico .plot path').first().waitFor();
    await pagina.close();
});

test('asistente: una pregunta que falla o se detiene vuelve al cuadro', async () => {
    const { pagina } = await abrir('/', 'telefono', { activo: true });
    let falla = true;
    const enviados = [];
    await pagina.route('**/api/chat', async (pedido) => {
        enviados.push(pedido.request().postDataJSON().mensajes.map((m) => m.texto));
        if (falla) await pedido.abort('internetdisconnected');
        // Si no falla, se queda esperando: así se puede detener.
    });
    await pagina.keyboard.press('Control+k');
    const cuadro = pagina.locator('.asistente-entrada');
    const pregunta = `¿Inflación? ${'x'.repeat(300)}`;
    await cuadro.fill(pregunta);
    await cuadro.press('Enter');
    assert.match(await pagina.locator('.asistente-error').innerText(), /No hay conexión/);
    assert.equal(await cuadro.inputValue(), pregunta);
    assert.ok(await pagina.locator('.asistente-cuerpo').evaluate((c) => c.scrollWidth <= c.clientWidth), 'una palabra larga se sale del panel');
    if (process.env.CAPTURA) await pagina.screenshot({ path: process.env.CAPTURA });

    falla = false;
    await cuadro.press('Enter');
    await pagina.getByLabel('Detener la respuesta').click();
    assert.equal(await cuadro.inputValue(), pregunta);
    assert.deepEqual(enviados, [[pregunta], [pregunta]]); // la que falló no se manda dos veces
    await pagina.close();
});

// Una pestaña abierta desde antes de publicar pide un trozo de código que ya no existe.
const sinCodigoDe = async (pagina, nombre) => {
    await pagina.route(new RegExp(`/assets/${nombre}-.*\\.js$`), (pedido) => pedido.fulfill({ status: 404, body: 'No existe' }));
    let cargas = 0;
    pagina.on('load', () => { cargas += 1; });
    return () => cargas;
};

for (const bloqueado of [false, true]) {
    test(`una sección que no baja: ${bloqueado ? 'sin sessionStorage no recarga' : 'recarga una vez'} y deja un aviso con el marco vivo`, async () => {
        const { pagina } = await abrir('/datos', 'escritorio');
        if (bloqueado) {
            await pagina.evaluate(() => Object.defineProperty(window, 'sessionStorage', { get() { throw new Error('bloqueado'); } }));
        }
        const cargas = await sinCodigoDe(pagina, 'MercadosSection');
        const ir = async (nombre) => {
            await pagina.locator('.recorrido').getByRole('button', { name: 'Datos' }).click();
            await pagina.locator('.recorrido-paginas').getByRole('link', { name: nombre }).click();
        };
        await ir(/^Tasas y mercados/);
        if (!bloqueado) await pagina.waitForEvent('load');
        const aviso = pagina.getByRole('alert');
        await aviso.getByRole('button', { name: 'Recargar' }).waitFor();
        await pagina.waitForTimeout(1500);
        assert.equal(cargas(), bloqueado ? 0 : 1);
        assert.equal(await pagina.locator('h1').innerText(), 'Tasas y mercados');

        // El resto del sitio sigue funcionando.
        await ir(/^Regiones/);
        await pagina.locator('.regional-pib-card').first().waitFor();
        assert.equal(await aviso.count(), 0);
        await pagina.close();
    });
}

test('si el panel del asistente no baja, la página de abajo sigue', async () => {
    const { pagina } = await abrir('/datos#mercados', 'escritorio', { activo: true, disponible: true });
    await sinCodigoDe(pagina, 'PanelAsistente');
    const preguntar = pagina.getByRole('button', { name: 'Preguntar' });
    await preguntar.click();
    await pagina.waitForEvent('load');
    // El aviso se cierra como cualquier ventana: con su botón, con Escape o con "atrás".
    const aviso = pagina.getByRole('alert');
    for (const cerrar of [
        () => aviso.getByRole('button', { name: 'Cerrar' }).click(),
        () => pagina.keyboard.press('Escape'),
        () => pagina.goBack()
    ]) {
        await preguntar.click();
        await aviso.waitFor();
        await cerrar();
        await aviso.waitFor({ state: 'detached' });
        assert.equal(new URL(pagina.url()).hash, '#mercados');
    }
    await pagina.locator('.mk-chart').first().waitFor();
    await pagina.close();
});

for (const hash of ['#%', '#ied/%E0%A4%A', '#biblioteca/%', '#lago/%E0']) {
    test(`una dirección cortada (/datos${hash}) abre su sección`, async () => {
        const { pagina, errores } = await abrir(`/datos${hash}`, 'escritorio');
        assert.ok((await pagina.locator('.pagina').innerText()).trim().length > 20, 'la página está vacía');
        assert.equal(await pagina.getByRole('alert').count(), 0);
        await pagina.evaluate(() => { window.location.hash = '#100%'; });
        await pagina.locator('.indicator-card').first().waitFor();
        assert.deepEqual(errores, []);
        await pagina.close();
    });
}

test('portada: si las cifras no bajan a la primera, se vuelven a pedir', async () => {
    const { pagina } = await abrir('/contacto', 'escritorio');
    let pedidos = 0;
    await pagina.route('**/paquetes/linea.json', (pedido) => {
        pedidos += 1;
        return pedidos === 1 ? pedido.abort() : pedido.continue();
    });
    await pagina.goto(new URL('/', servidor.resolvedUrls.local[0]).href);
    await pagina.locator('.cielo-indicadores', { hasText: '—' }).waitFor({ state: 'attached' });
    await pagina.locator('.cielo-indicadores', { hasNotText: '—' }).waitFor({ state: 'attached', timeout: 10000 });
    assert.equal(pedidos, 2);
    await pagina.close();
});

test('el enlace al código del sitio está en la barra de arriba y cabe, en verde, en escritorio y en teléfono', async () => {
    for (const [ruta, pantalla] of [['/', 'escritorio'], ['/datos#lago', 'telefono']]) {
        const { pagina, errores } = await abrir(ruta, pantalla);
        if (pantalla === 'telefono') await pagina.setViewportSize({ width: 360, height: 844 });
        const enlace = pagina.getByRole('link', { name: 'Código del sitio en GitHub' });
        assert.equal(await enlace.getAttribute('href'), 'https://github.com/jcabezasb/Chileconomics');
        const { cajas, color, verde, ancho } = await enlace.evaluate((nodo) => {
            const muestra = nodo.parentElement.appendChild(document.createElement('i'));
            muestra.style.color = 'var(--accent-text)';
            const datos = {
                cajas: [...nodo.parentElement.querySelectorAll('a, button, .marca')].map((uno) => uno.getBoundingClientRect())
                    .map(({ left, right }) => [Math.round(left), Math.round(right)]),
                color: getComputedStyle(nodo).color,
                verde: getComputedStyle(muestra).color,
                ancho: window.innerWidth
            };
            muestra.remove();
            return datos;
        });
        assert.equal(color, verde);
        cajas.forEach(([izquierda, derecha], i) => {
            assert.ok(izquierda >= (cajas[i - 1]?.[1] ?? 0) && derecha <= ancho, `${ruta}: la barra de arriba no cabe o se superpone`);
        });
        assert.deepEqual(errores, []);
        await pagina.close();
    }
});
