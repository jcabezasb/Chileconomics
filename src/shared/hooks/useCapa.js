import { useEffect } from 'react';

// Capas: lo que se abre encima de la página (una ventana, una ficha, un libro, el asistente). Este archivo reúne lo que
// todas comparten: "atrás" cierra la de más arriba en vez de salir de la página, Escape también, el teclado no llega a lo
// que queda detrás y, al cerrar, el foco vuelve a lo que la abrió.
//
// Cada capa ocupa una entrada del historial, marcada con `nivel` (1 la primera, 2 la que se abre sobre ella). `sinUrl` indica
// que la entrada repite la dirección de la página: sin su capa no muestra nada, y por eso nunca queda guardada.
const abiertas = []; // de abajo hacia arriba: { nivel, nodo, cerrar }
let sobrante; // espera antes de sacar del historial la entrada de una capa ya cerrada

const nivelActual = () => window.history.state?.nivel || 0;
export const enCapaSinUrl = () => Boolean(window.history.state?.sinUrl);
const avisar = () => window.dispatchEvent(new PopStateEvent('popstate')); // lo escuchan useRoute y quienes leen la dirección

// Espera un instante: si en ese momento se abre otra capa o se va a otra página, esa entrada se aprovecha.
const sacarEntrada = (nivel) => {
    clearTimeout(sobrante);
    sobrante = setTimeout(() => {
        if (enCapaSinUrl() && nivelActual() === nivel) window.history.back();
    });
};

const tomarEntrada = () => {
    clearTimeout(sobrante);
    const libre = enCapaSinUrl() && !abiertas.some(({ nivel }) => nivel === nivelActual());
    if (!libre) window.history.pushState({ nivel: nivelActual() + 1, sinUrl: true }, '');
    return nivelActual();
};

// Lo llama useRoute en cada "atrás" y "adelante": cierra lo que quedó más arriba que la entrada actual, y pasa de largo las
// entradas de una capa que ya no está abierta (por ejemplo, con "adelante" o al recargar).
export const revisarCapas = () => {
    const nivel = nivelActual();
    abiertas.filter((capa) => capa.nivel > nivel).forEach(({ cerrar }) => cerrar());
    if (enCapaSinUrl() && !abiertas.some((capa) => capa.nivel === nivel)) sacarEntrada(nivel);
};

// Lo que se abre con dirección propia (#ipc, #biblioteca/ipom-2026-12): abrir, pasar a otro y cerrar.
export const abrirEnUrl = (url) => {
    window.history.pushState({ nivel: nivelActual() + 1 }, '', url);
    avisar();
};
export const cambiarEnUrl = (url) => {
    window.history.replaceState(window.history.state, '', url);
    avisar();
};
// Si se abrió desde la página, cerrar es volver a ella. Si se entró por un enlace directo no hay a dónde volver: se
// deja en su lugar la dirección de la página (`url`).
export const cerrarEnUrl = (url) => {
    if (nivelActual()) window.history.go(-nivelActual());
    else cambiarEnUrl(url);
};

// Solo se puede usar la capa de más arriba: la página y las demás capas quedan inertes (ni clics, ni teclado, ni lector).
const aislar = () => {
    const arriba = abiertas.at(-1)?.nodo;
    const bloques = [...document.getElementById('root').children, ...abiertas.map(({ nodo }) => nodo)];
    bloques.forEach((bloque) => { bloque.inert = Boolean(arriba) && !bloque.contains(arriba); });
};

// `ref`: el elemento que ocupa toda la pantalla (el fondo y la ventana). `cerrar`: función estable.
// `enUrl`: la capa ya tiene su propia dirección en el historial. Quien la usa pone el foco inicial.
const useCapa = (ref, cerrar, { activa = true, enUrl = false } = {}) => {
    useEffect(() => {
        if (!activa) return undefined;
        const quienAbrio = document.activeElement;
        const capa = { nivel: enUrl ? 0 : tomarEntrada(), nodo: ref.current, cerrar };
        abiertas.push(capa);
        aislar();
        const teclas = ({ key }) => {
            if (key === 'Escape' && abiertas.at(-1) === capa) cerrar();
        };
        document.addEventListener('keydown', teclas);
        return () => {
            document.removeEventListener('keydown', teclas);
            abiertas.splice(abiertas.indexOf(capa), 1);
            capa.nodo.inert = false;
            aislar();
            if (capa.nivel) sacarEntrada(capa.nivel);
            if (quienAbrio?.isConnected) quienAbrio.focus({ preventScroll: true });
        };
    }, [ref, cerrar, activa, enUrl]);
};

export default useCapa;
