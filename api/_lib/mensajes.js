// Valida la conversación que manda el sitio y la pasa al formato de la API.
// Solo texto: el sitio no guarda los pasos intermedios (herramientas) de turnos anteriores.
const MAX_MENSAJES = 10;
const MAX_CARACTERES = 1000;
// Las respuestas del asistente que el sitio reenvía pueden ser más largas (hasta MAX_TOKENS), pero se
// acotan igual para que nadie mande textos gigantes haciéndolos pasar por respuestas.
const MAX_CARACTERES_ASISTENTE = 8000;

const ROLES = { usuario: 'user', asistente: 'assistant' };

export const validarMensajes = (mensajes) => {
    if (!Array.isArray(mensajes) || !mensajes.length) return { error: 'Falta la pregunta.' };
    const ultimos = mensajes.slice(-MAX_MENSAJES);
    const convertidos = [];
    for (const m of ultimos) {
        // Un texto y Object.hasOwn: solo "usuario" o "asistente" (no propiedades heredadas como "constructor").
        const role = typeof m?.rol === 'string' && Object.hasOwn(ROLES, m.rol) ? ROLES[m.rol] : null;
        const texto = typeof m?.texto === 'string' ? m.texto.trim() : '';
        if (!role || !texto) return { error: 'La conversación no tiene el formato esperado.' };
        if (role === 'user' && texto.length > MAX_CARACTERES) {
            return { error: `La pregunta es muy larga (máximo ${MAX_CARACTERES} caracteres).` };
        }
        if (role === 'assistant' && texto.length > MAX_CARACTERES_ASISTENTE) {
            return { error: 'La conversación es muy larga. Empieza una nueva.' };
        }
        convertidos.push({ role, content: texto });
    }
    // La API necesita que la conversación empiece con el usuario y que el último mensaje sea suyo.
    while (convertidos.length && convertidos[0].role !== 'user') convertidos.shift();
    if (!convertidos.length || convertidos[convertidos.length - 1].role !== 'user') {
        return { error: 'Falta la pregunta.' };
    }
    return { mensajes: convertidos };
};
