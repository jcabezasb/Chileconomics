// Biblioteca del asistente: los documentos que explican el porqué de los datos (gold biblioteca.json, que
// python/construir_gold.py arma desde las fichas de biblioteca/).
//
// El modelo no escribe enlaces: copia una cita corta, "[ipom-2026-12, p. 4]", que le entrega la herramienta
// buscar_contexto. Aquí se revisa que el documento exista y que la página sea una de las de su ficha, y se
// arma el enlace. Así una cita inventada no llega a la persona.
const CITA = /\s*\[([a-z][a-z0-9]*(?:-[a-z0-9]+)+)\s*(?:,?\s*(?:p\.?|pp\.?|págs?\.?|páginas?)?\s*([\d][\d\s,y-]*))?\]/gi;

export const documentosDe = (fuente) => fuente.leer('biblioteca.json')?.documentos || [];

export const escribirCita = (id, paginas) => `[${id}${paginas.length ? `, p. ${paginas.join(', ')}` : ''}]`;

const paginasDe = (documento) => new Set(Object.values(documento.temas).flat().flatMap((idea) => idea.paginas));

// "4, 31-32" -> [4, 31, 32]
const leerPaginas = (texto) => (texto || '').split(/[,y\s]+/).filter(Boolean).flatMap((tramo) => {
    const [desde, hasta = desde] = tramo.split('-').map(Number);
    if (!desde || !hasta || hasta < desde || hasta - desde > 20) return [];
    return Array.from({ length: hasta - desde + 1 }, (_, i) => desde + i);
});

// "[ipom-2026-12, p. 4; ipom-2026-09, p. 5]" -> una cita por documento.
const separar = (respuesta) => respuesta.replace(/\[([^[\]]*;[^[\]]*)\]/g, (junta, dentro) => {
    const citas = dentro.split(';').map((cita) => `[${cita.trim()}]`);
    return citas.every((cita) => cita.replace(CITA, '') === '') ? citas.join(' ') : junta;
});

// Los documentos citados en un texto (sirve para saber qué citó una respuesta anterior).
export const idsCitados = (texto) => [...separar(texto).matchAll(CITA)].map(([, id]) => id.toLowerCase());

// Deja solo las citas de los documentos que el modelo leyó (`leidos`, un Set de ids), todas escritas igual. Una
// página que no está en la ficha se saca; si el documento no existe o no se leyó, se saca la cita completa.
export const revisarCitas = (respuesta, fuente, leidos) => {
    const documentos = new Map(documentosDe(fuente).filter((d) => leidos.has(d.id)).map((d) => [d.id, d]));
    const citados = new Set();
    const texto = separar(respuesta).replace(CITA, (cita, crudo, numeros) => {
        const id = crudo.toLowerCase();
        const documento = documentos.get(id);
        // Los documentos llevan el año en su id: otro corchete ("[covid-19]") no es una cita y se deja.
        if (!documento) return /-\d{4}/.test(id) ? '' : cita;
        citados.add(id);
        const existen = paginasDe(documento);
        return ` ${escribirCita(id, [...new Set(leerPaginas(numeros))].filter((p) => existen.has(p)))}`;
    });
    return { texto: texto.trim(), citados: [...citados] };
};

// Lo que el sitio necesita para mostrar cada documento y sus enlaces (sin el resumen).
export const paraMostrar = (ids, fuente) => documentosDe(fuente).filter((d) => ids.includes(d.id))
    .map(({ id, nombre_corto, titulo, institucion, fecha, enlace, enlace_pdf, desfase_pdf }) => ({
        id, nombre_corto, titulo, institucion, fecha, enlace, ...(enlace_pdf ? { enlace_pdf, desfase_pdf } : {})
    }));
