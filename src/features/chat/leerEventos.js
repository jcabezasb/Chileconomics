// Lee una respuesta en vivo del chat (una línea JSON por evento) y llama a `alEvento` con cada una.
// Las líneas pueden llegar partidas entre trozos: se guarda el resto hasta que llega el salto de línea.
export const separarLineas = (pendiente, trozo) => {
    const partes = (pendiente + trozo).split('\n');
    const resto = partes.pop();
    const eventos = partes.map((l) => l.trim()).filter(Boolean).flatMap((linea) => {
        try {
            return [JSON.parse(linea)];
        } catch {
            return [];
        }
    });
    return { eventos, resto };
};

// Termina con el evento final ("fin" o "error"), sin esperar a que el servidor cierre la conexión: antes
// de cerrarla, el servidor guarda el registro de la pregunta y eso puede tardar.
export const leerEventos = async (respuesta, alEvento) => {
    const lector = respuesta.body.getReader();
    const decodificar = new TextDecoder();
    let pendiente = '';
    for (;;) {
        const { value, done } = await lector.read();
        const { eventos, resto } = separarLineas(pendiente, done ? '\n' : decodificar.decode(value, { stream: true }));
        pendiente = resto;
        eventos.forEach(alEvento);
        if (done || eventos.some((e) => e?.tipo === 'fin' || e?.tipo === 'error')) return;
    }
};
