// Valida la conversación que manda el sitio y la pasa al formato de la API.
// Solo texto: el sitio no guarda los pasos intermedios (herramientas) de turnos anteriores.
export const MAX_MENSAJES = 10;
export const MAX_CARACTERES = 1000;

const ROLES = { usuario: 'user', asistente: 'assistant' };

export const validarMensajes = (mensajes) => {
    if (!Array.isArray(mensajes) || !mensajes.length) return { error: 'Falta la pregunta.' };
    const ultimos = mensajes.slice(-MAX_MENSAJES);
    const convertidos = [];
    for (const m of ultimos) {
        const role = ROLES[m?.rol];
        const texto = typeof m?.texto === 'string' ? m.texto.trim() : '';
        if (!role || !texto) return { error: 'La conversación no tiene el formato esperado.' };
        if (texto.length > MAX_CARACTERES) return { error: `La pregunta es muy larga (máximo ${MAX_CARACTERES} caracteres).` };
        convertidos.push({ role, content: texto });
    }
    // La API necesita que la conversación empiece con el usuario y que el último mensaje sea suyo.
    while (convertidos.length && convertidos[0].role !== 'user') convertidos.shift();
    if (!convertidos.length || convertidos[convertidos.length - 1].role !== 'user') {
        return { error: 'Falta la pregunta.' };
    }
    return { mensajes: convertidos };
};
