// Texto del asistente -> bloques simples para mostrar sin HTML: párrafos y listas ("- "), con
// **negritas**. Así no se usa dangerouslySetInnerHTML con texto que viene de un modelo.

// '**4,5%** anual' -> [{ texto: '4,5%', negrita: true }, { texto: ' anual', negrita: false }]
export const partesConNegrita = (linea) => linea
    .split(/(\*\*[^*]+\*\*)/)
    .filter(Boolean)
    .map((parte) => (parte.startsWith('**') && parte.endsWith('**') && parte.length > 4
        ? { texto: parte.slice(2, -2), negrita: true }
        : { texto: parte, negrita: false }));

// Citas que el servidor ya revisó: "[ipom-2026-12, p. 4]" -> un número con su enlace y su detalle ("IPoM diciembre
// 2026, p. 4"). La misma cita repite su número (`numeros`: cita -> número). Si hay PDF, abre en la primera página
// citada (la del PDF, que no siempre es la impresa).
const conCitas = (parte, documentos, numeros) => parte.texto
    .split(/(\s*\[[a-z0-9-]+(?:, p\. [\d, ]+)?\])/)
    .filter(Boolean)
    .map((texto) => {
        const [, id, paginas] = texto.match(/^\s*\[([a-z0-9-]+)(?:, p\. ([\d, ]+))?\]$/) || [];
        const documento = documentos.find((d) => d.id === id);
        if (!documento) return { ...parte, texto };
        const pagina = parseInt(paginas, 10);
        const enlace = documento.enlace_pdf
            ? `${documento.enlace_pdf}${pagina ? `#page=${pagina + documento.desfase_pdf}` : ''}`
            : documento.enlace;
        // Sin el espacio de antes: el número va pegado a su frase y no queda solo en otra línea.
        const cita = texto.trim();
        if (!numeros.has(cita)) numeros.set(cita, numeros.size + 1);
        return { cita: numeros.get(cita), detalle: `${documento.nombre_corto}${paginas ? `, p. ${paginas}` : ''}`, enlace };
    });

const partesDe = (linea, documentos, numeros) => partesConNegrita(linea).flatMap((parte) => conCitas(parte, documentos, numeros));

export const formatoRespuesta = (texto, documentos = []) => {
    const bloques = [];
    const numeros = new Map();
    String(texto || '').split('\n').forEach((cruda) => {
        const linea = cruda.trim();
        if (!linea) return;
        const item = linea.match(/^[-*•]\s+(.*)$/);
        if (item) {
            const anterior = bloques[bloques.length - 1];
            if (anterior?.tipo === 'lista') anterior.items.push(partesDe(item[1], documentos, numeros));
            else bloques.push({ tipo: 'lista', items: [partesDe(item[1], documentos, numeros)] });
        } else {
            bloques.push({ tipo: 'parrafo', partes: partesDe(linea.replace(/^#+\s*/, ''), documentos, numeros) });
        }
    });
    return bloques;
};

// Las citas de una respuesta, una vez cada una y en orden, para la lista "Fuentes" del final.
export const referenciasDe = (bloques) => {
    const partes = bloques.flatMap((b) => (b.tipo === 'lista' ? b.items.flat() : b.partes)).filter((p) => p.cita);
    return [...new Map(partes.map((p) => [p.cita, p])).values()];
};

// Qué datos consultó el asistente, para mostrarlos bajo la respuesta (sin repetir). Los documentos van aparte.
export const datosConsultados = (consultas) => Array.from(new Set((consultas || [])
    .filter((c) => c.ok && !['buscar_datos', 'buscar_contexto'].includes(c.herramienta))
    .map((c) => c.entrada?.clave || c.entrada?.tema || c.entrada?.partida || c.herramienta)));
