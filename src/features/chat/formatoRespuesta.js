// Texto del asistente -> bloques simples para mostrar sin HTML: párrafos y listas ("- "), con
// **negritas**. Así no se usa dangerouslySetInnerHTML con texto que viene de un modelo.

// '**4,5%** anual' -> [{ texto: '4,5%', negrita: true }, { texto: ' anual', negrita: false }]
export const partesConNegrita = (linea) => linea
    .split(/(\*\*[^*]+\*\*)/)
    .filter(Boolean)
    .map((parte) => (parte.startsWith('**') && parte.endsWith('**') && parte.length > 4
        ? { texto: parte.slice(2, -2), negrita: true }
        : { texto: parte, negrita: false }));

export const formatoRespuesta = (texto) => {
    const bloques = [];
    String(texto || '').split('\n').forEach((cruda) => {
        const linea = cruda.trim();
        if (!linea) return;
        const item = linea.match(/^[-*•]\s+(.*)$/);
        if (item) {
            const anterior = bloques[bloques.length - 1];
            if (anterior?.tipo === 'lista') anterior.items.push(partesConNegrita(item[1]));
            else bloques.push({ tipo: 'lista', items: [partesConNegrita(item[1])] });
        } else {
            bloques.push({ tipo: 'parrafo', partes: partesConNegrita(linea.replace(/^#+\s*/, '')) });
        }
    });
    return bloques;
};

// Qué datos consultó el asistente, para mostrarlos bajo la respuesta (sin repetir).
export const datosConsultados = (consultas) => Array.from(new Set((consultas || [])
    .filter((c) => c.ok && c.herramienta !== 'buscar_datos')
    .map((c) => c.entrada?.clave || c.entrada?.tema || c.entrada?.partida || c.herramienta)));
