// Biblioteca del asistente: los documentos que explican el porqué de los datos (gold biblioteca.json, que
// python/construir_gold.py arma desde las fichas de biblioteca/).
//
// El modelo no escribe enlaces: copia una cita corta, "[ipom-2026-12, p. 4]", que le entrega la herramienta
// buscar_contexto. Aquí se revisa que el documento exista y que la página sea una de las de su ficha, y se
// arma el enlace. Así una cita inventada no llega a la persona.
import { sacarSinPegar } from './texto.js';

// El id es el nombre de la ficha (documento, año y mes); lo que sigue, hasta cerrar el corchete, son las páginas.
const ID = '[a-z][a-z0-9]*(?:-[a-z0-9]+)*-[0-9]{4}(?:-[0-9]{2})?';
// Un id con algo más al final ("ipom-2026-12-anexo") también se revisa: no existe, así que se saca.
export const CITA = new RegExp(`\\s*\\[(${ID}(?:-[a-z0-9]+)*)(?![a-z0-9-])([^[\\]]*)\\]`, 'gi');
const ENTRE_CITAS = new RegExp(`[;,]\\s*(?=${ID})`, 'i');

export const documentosDe = (fuente) => fuente.leer('biblioteca.json')?.documentos || [];

export const escribirCita = (id, paginas) => `[${id}${paginas.length ? `, p. ${paginas.join(', ')}` : ''}]`;

// Más de dos años y medio entre el primer informe y el último: ahí los más nuevos no alcanzan a contar la historia.
const DIAS_PERIODO_LARGO = 900;
const dia = (documento) => Date.parse(documento.fecha) / 86400000;
export const esPeriodoLargo = (documentos) => documentos.length > 1 && dia(documentos[0]) - dia(documentos.at(-1)) > DIAS_PERIODO_LARGO;

// De una lista del más nuevo al más antiguo, elige `cuantos`. En un período largo los reparte: el primero, el último y
// los más cercanos a fechas intermedias a la misma distancia. En uno corto, los más nuevos.
export const repartirEnElTiempo = (documentos, cuantos) => {
    if (documentos.length <= cuantos || !esPeriodoLargo(documentos)) return documentos.slice(0, cuantos);
    const [fin, inicio] = [dia(documentos[0]), dia(documentos.at(-1))];
    const elegidos = new Set([documentos[0], documentos.at(-1)]);
    for (let i = 1; i < cuantos - 1; i += 1) {
        const buscada = inicio + ((fin - inicio) * i) / (cuantos - 1);
        const libres = documentos.filter((d) => !elegidos.has(d));
        elegidos.add(libres.reduce((a, b) => (Math.abs(dia(b) - buscada) < Math.abs(dia(a) - buscada) ? b : a)));
    }
    return documentos.filter((d) => elegidos.has(d));
};

const paginasDe = (documento) => new Set(Object.values(documento.temas).flat().flatMap((idea) => idea.paginas));

// ", págs. 4, 31-32" -> [4, 31, 32]. Si dice otra cosa que páginas (", recuadro 4"), ninguna.
const leerPaginas = (texto) => {
    const sinPalabras = texto.replace(/p[áa]ginas?|p[áa]gs?|pp?|al?|y/gi, '');
    if (/[^\d\s,./–—-]/.test(sinPalabras)) return [];
    return [...texto.matchAll(/(\d+)(?:\s*(?:[-–—]|al?)\s*(\d+))?/gi)].flatMap(([, primera, ultima = primera]) => {
        const [desde, hasta] = [Number(primera), Number(ultima)];
        if (hasta < desde || hasta - desde > 20) return [];
        return Array.from({ length: hasta - desde + 1 }, (_, i) => desde + i);
    });
};

// "[ipom-2026-12, p. 4; ipom-2026-09, p. 5]" -> una cita por documento.
const separar = (respuesta) => respuesta.replace(CITA, (cita) => cita.split(ENTRE_CITAS).join('] ['));

// Los documentos citados en un texto (sirve para saber qué citó una respuesta anterior).
export const idsCitados = (texto) => [...separar(texto).matchAll(CITA)].map(([, id]) => id.toLowerCase());

// Deja solo las citas de los documentos que el modelo leyó (`leidos`, un Set de ids), todas escritas igual. Una
// página que no está en la ficha se saca; si el documento no existe o no se leyó, se saca la cita completa.
export const revisarCitas = (respuesta, fuente, leidos) => {
    const documentos = new Map(documentosDe(fuente).filter((d) => leidos.has(d.id)).map((d) => [d.id, d]));
    const citados = new Set();
    const texto = separar(respuesta).replace(CITA, (cita, crudo, numeros, ...resto) => {
        const id = crudo.toLowerCase();
        const documento = documentos.get(id);
        if (!documento) return sacarSinPegar(cita, ...resto);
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
