// Límite simple de preguntas por persona (por IP): MAX_PREGUNTAS cada VENTANA_MS.
//
// Ojo: vive en la memoria de cada instancia de la función, así que es un freno básico contra el abuso,
// no una garantía. El tope real lo pone OpenRouter (cupo diario de los modelos gratuitos o
// límite de gasto de la clave).
export const MAX_PREGUNTAS = 15;
export const VENTANA_MS = 10 * 60 * 1000;

const registro = new Map();

export const limitar = (ip, ahora = Date.now()) => {
    const recientes = (registro.get(ip) || []).filter((t) => ahora - t < VENTANA_MS);
    if (recientes.length >= MAX_PREGUNTAS) {
        registro.set(ip, recientes);
        return false;
    }
    recientes.push(ahora);
    registro.set(ip, recientes);
    // Limpieza ocasional para que el mapa no crezca sin fin.
    if (registro.size > 5000) {
        for (const [clave, tiempos] of registro) {
            if (!tiempos.some((t) => ahora - t < VENTANA_MS)) registro.delete(clave);
        }
    }
    return true;
};
