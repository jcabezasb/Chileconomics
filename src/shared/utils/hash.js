// Texto de un '#...' de la URL. Un enlace cortado al copiarlo puede traer un '%' suelto, y decodeURIComponent lanza un
// error que tumbaría la página: en ese caso se usa el texto tal como viene.
export const decodificarHash = (hash) => {
    const texto = String(hash || '');
    try {
        return decodeURIComponent(texto);
    } catch {
        return texto;
    }
};
