// Revisión semanal del chat (corre en .github/workflows/revision-chat.yml): lee del registro de Redis
// las preguntas de los 7 días anteriores y abre un issue nuevo con el resumen (si ya existe uno con el
// mismo título, por ejemplo al correrlo a mano dos veces, lo actualiza).
//
// Variables de entorno:
//   CHAT_REDIS_URL      la misma REDIS_URL que usa el chat en Vercel (secreto del repositorio)
//   GITHUB_TOKEN        token con permiso para escribir issues en REPO_REVISION
//   REPO_REVISION       dónde va el issue (dueño/nombre); por defecto, este repositorio (GITHUB_REPOSITORY)
//   SOLO_MOSTRAR=1      no toca GitHub: muestra el issue en la consola (para probar; sin preguntas)
// Las preguntas solo aparecen si REPO_REVISION es privado: en uno público el issue lleva solo números.
import { createClient } from 'redis';
import { armarRevision, clavesDeLaSemana, semanaAnterior } from './revision-chat/resumen.js';

const API = 'https://api.github.com';

const github = async (ruta, { metodo = 'GET', cuerpo } = {}) => {
    const res = await fetch(`${API}${ruta}`, {
        method: metodo,
        headers: {
            Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
            ...(cuerpo ? { 'Content-Type': 'application/json' } : {})
        },
        body: cuerpo ? JSON.stringify(cuerpo) : undefined
    });
    if (!res.ok) throw new Error(`GitHub respondió ${res.status} en ${metodo} ${ruta}: ${(await res.text()).slice(0, 300)}`);
    return res.json();
};

// Lee las listas de esos días. Una entrada que no sea JSON válido se cuenta y se salta.
const leerRegistro = async (url, claves) => {
    const cliente = createClient({ url, socket: { connectTimeout: 10000, reconnectStrategy: false } });
    cliente.on('error', () => {});
    await cliente.connect();
    try {
        const listas = await Promise.all(claves.map((clave) => cliente.lRange(clave, 0, -1)));
        let malas = 0;
        const entradas = listas.flat().flatMap((texto) => {
            try {
                return [JSON.parse(texto)];
            } catch {
                malas += 1;
                return [];
            }
        });
        if (malas) console.warn(`Revisión: ${malas} entradas del registro no eran JSON válido y se saltaron.`);
        return entradas;
    } finally {
        await cliente.quit().catch(() => {});
    }
};

const main = async () => {
    const soloMostrar = process.env.SOLO_MOSTRAR === '1';
    const repo = process.env.REPO_REVISION || process.env.GITHUB_REPOSITORY;
    if (!soloMostrar && (!repo || !process.env.GITHUB_TOKEN)) throw new Error('Faltan GITHUB_TOKEN y el repositorio del issue.');
    const dias = semanaAnterior(new Date());

    const privado = soloMostrar ? false : (await github(`/repos/${repo}`)).private;
    let entradas = [];
    let error = null;
    if (!process.env.CHAT_REDIS_URL) {
        error = 'falta el secreto CHAT_REDIS_URL en el repositorio (Settings > Secrets and variables > Actions).';
    } else {
        try {
            entradas = await leerRegistro(process.env.CHAT_REDIS_URL, clavesDeLaSemana(dias));
        } catch (err) {
            error = `Redis respondió con un error (${err?.message || err}).`;
        }
    }

    const { titulo, cuerpo } = armarRevision({ entradas, dias, conPreguntas: privado === true, error });
    if (soloMostrar) {
        console.log(`${titulo}\n\n${cuerpo}`);
        if (error) throw new Error(error);
        return;
    }
    const abiertos = await github(`/repos/${repo}/issues?state=all&per_page=100&sort=created&direction=desc`);
    const existente = abiertos.find((issue) => !issue.pull_request && issue.title === titulo);
    const issue = existente
        ? await github(`/repos/${repo}/issues/${existente.number}`, { metodo: 'PATCH', cuerpo: { body: cuerpo } })
        : await github(`/repos/${repo}/issues`, { metodo: 'POST', cuerpo: { title: titulo, body: cuerpo } });
    console.log(`Revisión: ${existente ? 'actualizado' : 'creado'} el issue #${issue.number} "${titulo}" (${entradas.length} entradas).`);
    // El issue sale igual, para que la revisión de la semana vea el problema; el flujo queda en rojo.
    if (error) throw new Error(error);
};

main().catch((err) => {
    console.error('Revisión:', err?.message || err);
    process.exitCode = 1;
});
