// Después de publicar una versión nueva, una pestaña abierta de antes pide archivos de código que ya no existen. Recargar
// trae la versión nueva. Se hace una sola vez por pestaña: la marca queda en sessionStorage y, si no se puede guardar
// (almacenamiento bloqueado), no se recarga y se ve el aviso de LimiteDeError. Así nunca queda recargando sin fin.
const MARCA = 'recargada-por-codigo';

export const puedeRecargar = (ventana) => {
    if (!ventana.navigator.onLine) return false; // sin conexión, recargar dejaría la página de error del navegador
    try {
        const almacen = ventana.sessionStorage;
        if (almacen.getItem(MARCA)) return false;
        almacen.setItem(MARCA, '1');
        return almacen.getItem(MARCA) === '1';
    } catch {
        return false;
    }
};

// Vite avisa con este evento cuando un archivo de código no se pudo bajar.
export const recargarSiFaltaCodigo = () => window.addEventListener('vite:preloadError', () => {
    if (puedeRecargar(window)) window.location.reload();
});
