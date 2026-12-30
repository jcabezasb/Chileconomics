// Pide a Vercel que no termine la función hasta que acabe una promesa, aunque la persona ya se haya ido. Es lo mismo que hace
// `waitUntil` del paquete @vercel/functions (lee este mismo símbolo): se copia aquí porque instalarlo trae 17 paquetes para
// usar esta línea. Fuera de Vercel no hay nada que mantener vivo y no hace nada.
const CONTEXTO = Symbol.for('@vercel/request-context');

export const mantenerViva = (promesa) => {
    globalThis[CONTEXTO]?.get?.()?.waitUntil?.(promesa.catch(() => {}));
};
