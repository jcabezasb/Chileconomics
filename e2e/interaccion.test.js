// Lo que la gente hace en el sitio, en un Chrome de verdad: preguntar al asistente, elegir una región, cambiar el período,
// descargar y cambiar el tema. secciones.test.js revisa que cada página se vea; aquí, que los botones hagan lo suyo.
// Ninguna prueba fija una cifra (cambian con cada sincronización) ni espera un tiempo fijo.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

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

// Abre una ruta. `responder` simula al asistente (recibe cada pregunta enviada); sin él, el asistente está apagado.
const abrir = async (ruta, responder) => {
    const pagina = await navegador.newPage({ viewport: { width: 1200, height: 900 }, colorScheme: 'light', reducedMotion: 'reduce' });
    pagina.setDefaultTimeout(10000);
    const errores = [];
    pagina.on('pageerror', (error) => errores.push(error.message));
    await pagina.route('**/api/chat', (pedido) => (
        pedido.request().method() === 'POST' ? responder(pedido) : pedido.fulfill({ json: { activo: Boolean(responder) } })
    ));
    await pagina.route('**/_vercel/**', (pedido) => pedido.fulfill({ contentType: 'text/javascript', body: '' }));
    await pagina.goto(new URL(ruta, servidor.resolvedUrls.local[0]).href, { waitUntil: 'networkidle' });
    return { pagina, errores };
};

// Repite `leer` hasta que cumpla la condición: el sitio dibuja un momento después del clic.
const hasta = async (leer, cumple, mensaje) => {
    const limite = Date.now() + 5000;
    for (;;) {
        const valor = await leer();
        if (cumple(valor)) return valor;
        assert.ok(Date.now() < limite, `${mensaje} (quedó en ${JSON.stringify(valor)})`);
        await new Promise((listo) => { setTimeout(listo, 50); });
    }
};

// Cuántos datos une la línea de un gráfico: un punto de partida (M) y un tramo (L) por cada dato siguiente.
const datosDeLaLinea = (grafico) => grafico.locator('.plot-line').first().evaluate((linea) => linea.getAttribute('d').match(/[ML]/g).length);

const enVivo = (...eventos) => ({
    contentType: 'application/x-ndjson', body: eventos.map((evento) => `${JSON.stringify(evento)}\n`).join('')
});

test('asistente: se envía la pregunta y se ve la respuesta con su gráfico; un error se avisa', async () => {
    const preguntas = [];
    const { pagina, errores } = await abrir('/', (pedido) => {
        preguntas.push(pedido.request().postDataJSON().mensajes);
        return pedido.fulfill(preguntas.length > 1 ? enVivo({ tipo: 'error', error: 'El chat no pudo responder.' }) : enVivo(
            { tipo: 'paso', texto: 'Buscando datos' },
            {
                tipo: 'fin', respuesta: 'Subió a **123 pesos** de prueba.', consultas: [], documentos: [],
                graficos: [{
                    clave: 'dolar', titulo: 'Serie de prueba', unidad: 'pesos', seccion: 'indicadores', indicador: 'dolar',
                    puntos: [100, 110, 105, 123].map((value, i) => ({ date: `2020-0${i + 1}-01`, value }))
                }]
            }
        ));
    });
    await pagina.getByRole('button', { name: /^Preguntar Ctrl/ }).click();
    const panel = pagina.getByRole('dialog', { name: 'Asistente de datos' });
    await panel.getByLabel('Tu pregunta').fill('¿Y el dólar?');
    await panel.getByRole('button', { name: 'Enviar' }).click();
    await panel.locator('.asistente-respuesta').getByText('123 pesos', { exact: true }).waitFor();
    assert.deepEqual(preguntas[0], [{ rol: 'usuario', texto: '¿Y el dólar?' }]);
    await panel.locator('.asistente-grafico .plot-line').waitFor();
    assert.equal(await datosDeLaLinea(panel.locator('.asistente-grafico')), 4);

    // La segunda va con la conversación anterior. Falla: se avisa y lo anterior sigue a la vista.
    await panel.getByLabel('Tu pregunta').fill('¿Y el euro?');
    await panel.getByLabel('Tu pregunta').press('Enter');
    await panel.getByRole('alert').getByText('El chat no pudo responder.').waitFor();
    assert.deepEqual(preguntas[1].map(({ rol }) => rol), ['usuario', 'asistente', 'usuario']);
    assert.equal(await panel.locator('.asistente-respuesta').count(), 1);
    assert.deepEqual(errores, []);
    await pagina.close();
});

test('asistente: detener saca la pregunta y deja el chat listo para otra', async () => {
    let enviadas = 0;
    const { pagina, errores } = await abrir('/', (pedido) => {
        enviadas += 1;
        // La primera nunca se contesta.
        return enviadas > 1 && pedido.fulfill(enVivo({ tipo: 'fin', respuesta: 'Listo.', consultas: [], graficos: [], documentos: [] }));
    });
    await pagina.getByRole('textbox', { name: 'Tu pregunta' }).fill('Una pregunta larga');
    await pagina.getByRole('button', { name: 'Preguntar', exact: true }).click(); // el cuadro de la portada
    const panel = pagina.getByRole('dialog', { name: 'Asistente de datos' });
    const pregunta = panel.locator('.asistente-pregunta');
    await pregunta.waitFor();
    await panel.getByRole('button', { name: 'Detener la respuesta' }).click();
    await pregunta.waitFor({ state: 'detached' });
    await panel.getByLabel('Tu pregunta').fill('Otra');
    await panel.getByRole('button', { name: 'Enviar' }).click();
    await panel.locator('.asistente-respuesta').getByText('Listo.').waitFor();
    assert.deepEqual(errores, []);
    await pagina.close();
});

test('regiones: un clic en el mapa muestra los datos de esa región, y otro clic vuelve al país', async () => {
    const { pagina, errores } = await abrir('/datos#regiones');
    const [mapa] = Object.values(JSON.parse(readFileSync(new URL('../src/assets/chile.json', import.meta.url))).objects);
    const antofagasta = mapa.geometries.findIndex(({ properties }) => properties.Region === 'Antofagasta');
    const titulo = pagina.locator('.regional-highlight');
    const ficha = pagina.locator('.regional-pib-card').first();
    const datos = async () => [await ficha.locator('.regional-pib-value').innerText(), await ficha.locator('.plot-line').getAttribute('d')];
    const [cifra, linea] = await datos();
    assert.match(cifra, /\d/);

    const region = pagina.locator('.macro-map-frame path').nth(antofagasta);
    await region.click();
    await titulo.getByText('Antofagasta', { exact: true }).waitFor();
    await hasta(datos, (otros) => otros[0] !== cifra && otros[1] !== linea && /\d/.test(otros[0]), 'la ficha sigue con los datos del país');

    await region.click();
    await titulo.getByText('Chile (Nacional)', { exact: true }).waitFor();
    await hasta(datos, (otros) => otros[0] === cifra && otros[1] === linea, 'la ficha no vuelve a los datos del país');
    assert.deepEqual(errores, []);
    await pagina.close();
});

test('ficha de un indicador: el período cambia el gráfico, y el CSV trae los mismos datos', async () => {
    const { pagina, errores } = await abrir('/datos#ipc');
    const ficha = pagina.getByRole('dialog');
    const periodo = ficha.getByRole('group', { name: 'Período' });
    const grafico = ficha.locator('.detail-main-chart');
    await grafico.locator('.plot-line').waitFor();
    const elegir = async (nombre, cumple) => {
        await periodo.getByRole('button', { name: nombre, exact: true }).click();
        return hasta(() => datosDeLaLinea(grafico), cumple, `${nombre} no cambia el gráfico`);
    };
    // El IPC es mensual: un año son 12 o 13 datos. "Todo" es más que cinco años.
    const cincoAnios = await elegir('5A', (n) => n >= 60 && n <= 61);
    await elegir('Todo', (n) => n > cincoAnios);
    await elegir('2A', (n) => n >= 24 && n <= 25);
    const unAnio = await elegir('1A', (n) => n >= 12 && n <= 13);

    const [descarga] = await Promise.all([
        pagina.waitForEvent('download'), ficha.getByRole('button', { name: 'Descargar CSV' }).first().click()
    ]);
    assert.equal(descarga.suggestedFilename(), 'ipc-datos.csv');
    const [encabezado, ...filas] = readFileSync(await descarga.path(), 'utf8').trim().split('\r\n');
    assert.equal(encabezado, 'fecha;valor');
    assert.equal(filas.length, unAnio, 'el archivo no trae el período elegido');
    filas.forEach((fila) => assert.match(fila, /^\d{4}-\d{2}-\d{2};-?\d+(,\d+)?$/));
    assert.deepEqual(errores, []);
    await pagina.close();
});

test('tarjeta de un indicador: el período cambia su gráfico sin abrir la ficha', async () => {
    const { pagina, errores } = await abrir('/datos#indicadores');
    const tarjeta = pagina.locator('.indicator-card--featured');
    const elegir = (nombre) => tarjeta.getByRole('button', { name: nombre, exact: true }).click();
    await elegir('Todo');
    const todos = await hasta(() => datosDeLaLinea(tarjeta), (n) => n > 61, '"Todo" no cambia el gráfico');
    await elegir('1A');
    await hasta(() => datosDeLaLinea(tarjeta), (n) => n >= 12 && n < todos, '"1A" no cambia el gráfico');
    assert.equal(await pagina.getByRole('dialog').count(), 0);
    assert.deepEqual(errores, []);
    await pagina.close();
});

test('claro y oscuro: cambia los colores y se recuerda al volver', async () => {
    const { pagina, errores } = await abrir('/contacto');
    const fondo = () => pagina.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const claro = await fondo();
    await pagina.getByRole('button', { name: 'Cambiar a modo oscuro' }).click();
    const volver = pagina.getByRole('button', { name: 'Cambiar a modo claro' });
    await volver.waitFor();
    const oscuro = await hasta(fondo, (color) => color !== claro, 'el fondo no cambia');
    await pagina.reload({ waitUntil: 'networkidle' });
    assert.equal(await fondo(), oscuro, 'al recargar se pierde el tema elegido');
    await volver.click();
    await hasta(fondo, (color) => color === claro, 'no vuelve al modo claro');
    assert.deepEqual(errores, []);
    await pagina.close();
});

// La trama de puntos bajo la línea también es un dibujo: que haya "algo" no basta. Cada gráfico necesita su línea o sus barras.
test('cada gráfico dibuja su línea o sus barras', { concurrency: 4 }, async (t) => {
    const paginas = ['/', '/datos#indicadores', '/datos#regiones', '/datos#pib', '/datos#mercados', '/datos#proyecciones', '/datos#fiscal', '/datos#comercio', '/datos#ied'];
    await Promise.all(paginas.map((ruta) => t.test(ruta, async () => {
        const { pagina } = await abrir(ruta);
        await pagina.locator('.plot svg').first().waitFor();
        const graficos = await pagina.locator('.plot').evaluateAll((todos) => todos.map((grafico) => ({
            lineas: [...grafico.querySelectorAll('.plot-line')].map((linea) => linea.getTotalLength()),
            barras: [...grafico.querySelectorAll('.plot-bar rect')].filter((barra) => barra.getBBox().height > 0).length
        })));
        graficos.forEach(({ lineas, barras }, i) => {
            assert.ok(barras > 0 || lineas.some((largo) => largo > 50), `el gráfico ${i + 1} de ${graficos.length} no tiene línea ni barras`);
            assert.ok(lineas.every((largo) => largo > 0), `el gráfico ${i + 1} tiene una línea vacía`);
        });
        await pagina.close();
    })));
});

test('laboratorio: mover los rezagos cambia el modelo, y cada paso tiene su dirección', async () => {
    const { pagina, errores } = await abrir('/laboratorio');
    await pagina.getByRole('heading', { name: 'Autocorrelación (ACF)' }).waitFor();
    await pagina.getByRole('button', { name: '2. Elegir' }).click();
    assert.equal(new URL(pagina.url()).hash, '#inflacion/elegir');
    const cifras = pagina.locator('.lab-cifras');
    const alInicio = await cifras.innerText();
    await pagina.getByRole('group', { name: /^p:/ }).getByRole('button', { name: '2' }).click();
    await hasta(() => cifras.innerText(), (texto) => texto !== alInicio, 'las cifras siguen iguales');
    await pagina.getByRole('button', { name: 'El de menor AIC' }).click();
    const aic = cifras.locator('div').filter({ has: pagina.getByText('AIC', { exact: true }) });
    await hasta(() => aic.innerText(), (texto) => /\b1\.º de/.test(texto), 'no quedó en el de menor AIC');
    // La respuesta parte oculta, y vuelve a estarlo al cambiar de paso.
    await pagina.getByRole('button', { name: 'Ver respuesta' }).click();
    await pagina.getByRole('button', { name: 'Ver respuesta' }).waitFor({ state: 'detached' });
    assert.ok(await pagina.locator('.lab-pregunta p').first().evaluate((respuesta) => respuesta === document.activeElement));
    await pagina.getByRole('button', { name: '1. Mirar' }).click();
    await pagina.getByRole('button', { name: 'Ver respuesta' }).waitFor();
    assert.deepEqual(errores, []);
    await pagina.close();
});

test('laboratorio: sin sus datos lo avisa y deja el cuaderno a mano', async () => {
    const pagina = await navegador.newPage();
    pagina.setDefaultTimeout(10000);
    await pagina.route('**/laboratorio/inflacion.json', (pedido) => pedido.fulfill({ status: 404, body: '' }));
    await pagina.goto(new URL('/laboratorio', servidor.resolvedUrls.local[0]).href);
    await pagina.locator('.laboratorio .sin-datos').waitFor();
    assert.match(await pagina.getByRole('link', { name: 'Abrir en Google Colab' }).getAttribute('href'), /01-mirar\.ipynb$/);
    await pagina.close();
});
