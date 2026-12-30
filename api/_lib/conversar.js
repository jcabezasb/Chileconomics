// La conversación con el modelo: se le pasa la pregunta y el menú de herramientas; cuando pide una
// herramienta, este código la corre con los datos de gold y le devuelve el resultado; se repite hasta
// que el modelo responde con texto (como máximo MAX_VUELTAS veces).
//
// Usa el formato "chat completions" (el de OpenAI), que es el que habla OpenRouter con todos sus modelos.
import { paraMostrar, revisarCitas, idsCitados } from './biblioteca.js';
import { DEFINICIONES, ejecutarHerramienta } from './herramientas.js';
import { graficosDeRespuesta, sacarMarcas } from './graficos.js';
import { INSTRUCCIONES } from './instrucciones.js';
import { herramientasPedidas } from './openrouter.js';
import { textoDePaso } from './pasos.js';
import { cifrasSinRespaldo, hastaUltimaFrase, numerosEnDatos, sacarSinRespaldo } from './verificar.js';

// Con el expediente (expediente.js) la mayoría de las preguntas se responde en la primera vuelta. Si hace falta otro dato,
// quedan dos más: pedirlo y responder.
export const MAX_VUELTAS = 3;
const MAX_TOKENS = 3000; // incluye lo que el modelo "piensa" antes de escribir (openrouter.js pide que sea poco)
// Tiempo máximo de una pregunta: bastante más que lo normal (unos segundos), para el caso en que varios modelos fallen
// seguido. Vercel corta la función a los `maxDuration` segundos de vercel.json; una prueba revisa que quede margen.
export const PLAZO_MS = 60000;

// Tope de herramientas por ronda: una respuesta usa una a tres, y un modelo descontrolado puede pedir cientos.
export const MAX_HERRAMIENTAS = 8;

export const NO_PUEDO = 'No puedo responder esa pregunta. Prueba preguntando por algún dato de la economía chilena.';
export const SIN_RESPUESTA = 'No alcancé a armar una respuesta. Prueba con una pregunta más concreta.';

// El menú de herramientas en el formato de chat completions.
const HERRAMIENTAS_CHAT = DEFINICIONES.map(({ name, description, input_schema: parametros }) => ({
    type: 'function',
    function: { name, description, parameters: parametros }
}));

// Los argumentos llegan como texto JSON; si el modelo los escribió mal, se le avisa como error.
const leerArgumentos = (texto) => {
    try {
        const valor = JSON.parse(texto || '{}');
        return valor && typeof valor === 'object' && !Array.isArray(valor) ? valor : null;
    } catch {
        return null;
    }
};

// Corre una herramienta pedida y arma el mensaje "tool" con su resultado (o el error, para que el
// modelo lo lea y corrija la pregunta en vez de inventar).
const resultadoHerramienta = (llamada, fuente) => {
    // El modelo puede mandar cualquier cosa como nombre: si no es texto, se trata como herramienta inexistente.
    const pedido = llamada.function?.name;
    const nombre = typeof pedido === 'string' ? pedido : '';
    const entrada = leerArgumentos(llamada.function?.arguments);
    const { ok, resultado, error } = entrada
        ? ejecutarHerramienta(nombre, entrada, fuente)
        : { ok: false, error: 'Los argumentos no son un JSON válido. Vuelve a pedir la herramienta.' };
    return {
        consulta: { herramienta: nombre, entrada: entrada || {}, ok },
        documentos: (ok && nombre === 'buscar_contexto' && resultado.documentos.map((d) => d.id)) || [],
        mensaje: { role: 'tool', tool_call_id: llamada.id, content: ok ? JSON.stringify(resultado) : `Error: ${error}` }
    };
};

/**
 * Responde una conversación.
 * @param {object} opciones
 * @param {Function} opciones.llamar   envía una petición al modelo (crearLlamada en openrouter.js)
 * @param {object}   opciones.fuente   acceso a gold (crearFuente)
 * @param {Array}    opciones.mensajes [{ role: 'user' | 'assistant', content: string }], el último del usuario
 * @param {string}   [opciones.hoy]    fecha AAAA-MM-DD
 * @param {string}   [opciones.resumen] últimos datos de gold (armarResumen), para ahorrar llamadas
 * @param {object}   [opciones.expediente] datos ya reunidos para esta pregunta (armarExpediente)
 * @param {string[]} [opciones.datosPrevios] datos de gold de las preguntas anteriores (datosAnteriores)
 * @param {object}   [opciones.revision] se anota aquí el resultado de la revisión de cifras, para el registro
 * @param {Function} [opciones.avisar]  recibe cada paso ({ tipo: 'paso', texto }) para mostrarlo en vivo
 * @param {number}   [opciones.plazoMs] tiempo máximo total
 * @param {AbortSignal} [opciones.cancelada] se activa si la persona se fue (detuvo o cerró la página)
 * @param {Array}    [opciones.consultas] lista donde se anotan las herramientas pedidas; quien la entrega
 *                                        puede leerla aunque la conversación termine en error
 * @returns {Promise<{respuesta: string, consultas: Array, graficos: Array, documentos: Array, modelo?: string}>}
 */
export const conversar = async ({ llamar, fuente, mensajes, hoy, resumen = '', expediente = null, avisar = () => {}, plazoMs = PLAZO_MS, cancelada, consultas = [], revision = {}, datosPrevios = [] }) => {
    const leidos = new Set(expediente?.documentos); // documentos que recibió el modelo
    consultas.push(...(expediente?.consultas || []));
    // En una conversación que sigue, se puede volver a citar lo que ya citó una respuesta anterior.
    // El historial lo manda el navegador: quien lo altere solo cambia lo que ve en su propia pantalla.
    const anteriores = mensajes.filter((m) => m.role === 'assistant').flatMap((m) => idsCitados(m.content));
    const terminar = (respuesta, modelo) => {
        const { texto: sinMarcas, claves } = sacarMarcas(respuesta);
        const { texto, citados } = revisarCitas(sinMarcas, fuente, new Set([...leidos, ...anteriores]));
        return {
            respuesta: texto || SIN_RESPUESTA, consultas, modelo,
            graficos: graficosDeRespuesta(consultas, claves, fuente),
            documentos: paraMostrar([...leidos, ...citados], fuente)
        };
    };
    const historial = [
        { role: 'system', content: `${INSTRUCCIONES}${resumen ? `\n\n${resumen}` : ''}${expediente ? `\n\n# Expediente de esta pregunta (datos de Chile)\n${expediente.texto}` : ''}\n\nHoy es ${hoy}.` },
        ...mensajes
    ];
    const termina = Date.now() + plazoMs;
    const pedir = (eleccionHerramientas, restante) => llamar({
        messages: historial,
        // Las herramientas van en cada petición; con "none" ya no puede pedirlas y tiene que
        // responder con lo que tiene.
        tools: HERRAMIENTAS_CHAT,
        tool_choice: eleccionHerramientas,
        max_tokens: MAX_TOKENS,
        // Respuestas de datos: poca creatividad.
        temperature: 0.2
    }, cancelada ? AbortSignal.any([AbortSignal.timeout(restante), cancelada]) : AbortSignal.timeout(restante));
    const textoDe = (datos) => {
        const contenido = datos.choices?.[0]?.message?.content;
        if (typeof contenido !== 'string') return '';
        // Se quedó sin espacio a mitad de una frase: se muestra hasta la última completa.
        return datos.choices[0].finish_reason === 'length' ? hastaUltimaFrase(contenido) : contenido.trim();
    };
    // Por qué vino vacía, para los registros de Vercel: modelo, motivo de término y tokens (nunca el
    // contenido de la conversación).
    const avisarVacia = (datos, que) => console.warn(`Chat: respuesta vacía (${que})`, datos.model || '(sin modelo)',
        'fin', datos.choices?.[0]?.finish_reason, 'tokens', datos.usage?.completion_tokens,
        'razonamiento', datos.usage?.completion_tokens_details?.reasoning_tokens);

    // De aquí tienen que salir las cifras de la respuesta: solo de gold. Los mensajes no cuentan: ni la pregunta ("¿la
    // inflación fue 12,3%?" no hace que 12,3% sea un dato) ni el historial, que lo manda el navegador.
    const datosLeidos = [resumen, expediente?.texto, ...datosPrevios];
    // Corre las herramientas que pidió el modelo y le devuelve su turno y un mensaje por resultado.
    const consultar = (mensaje) => {
        const pedidas = herramientasPedidas(mensaje).slice(0, MAX_HERRAMIENTAS);
        historial.push({ role: 'assistant', content: mensaje.content || null, tool_calls: pedidas });
        const resultados = pedidas.map((llamada) => resultadoHerramienta(llamada, fuente));
        consultas.push(...resultados.map((r) => r.consulta));
        resultados.flatMap((r) => r.documentos).forEach((id) => leidos.add(id));
        resultados.forEach(({ consulta }) => avisar({ tipo: 'paso', texto: textoDePaso(consulta.herramienta, consulta.entrada, fuente) }));
        historial.push(...resultados.map((r) => r.mensaje));
        // Un error no es un dato: puede repetir lo que escribió el modelo ("no existe la serie 12,3").
        datosLeidos.push(...resultados.filter((r) => r.consulta.ok).map((r) => r.mensaje.content));
    };
    // Revisa las cifras. Si alguna no está en los datos, se le pide una vez que corrija (y puede consultar el dato que le
    // falte: por ejemplo, uno que leyó en una pregunta anterior); lo que siga sin respaldo se saca.
    const revisar = async (texto, datos) => {
        const malas = cifrasSinRespaldo(texto, numerosEnDatos(datosLeidos));
        if (!malas.length) return terminar(texto, datos.model);
        revision.sin_respaldo = malas.map((m) => m.crudo);
        avisar({ tipo: 'paso', texto: 'Revisando las cifras' });
        historial.push({ role: 'assistant', content: texto }, {
            role: 'user',
            content: `Revisión automática: estas cifras no están en los datos que recibiste: ${revision.sin_respaldo.join(', ')}. `
                + 'Escribe de nuevo la respuesta completa solo con cifras de los datos, copiadas tal cual. Si falta el dato, pídelo con una herramienta; si no existe, dilo. No menciones esta revisión.'
        });
        let corregida = '';
        let modelo = datos.model;
        try {
            for (const eleccion of ['auto', 'auto', 'none']) { // buscar la serie, leerla y responder
                const quedan = termina - Date.now();
                if (quedan <= 0) break;
                const otra = await pedir(eleccion, quedan);
                if (otra.choices?.[0]?.finish_reason === 'content_filter') return terminar(NO_PUEDO, otra.model);
                corregida = textoDe(otra);
                modelo = otra.model || modelo;
                const mensaje = otra.choices?.[0]?.message;
                if (eleccion === 'none' || !herramientasPedidas(mensaje).length) break;
                corregida = '';
                consultar(mensaje);
            }
        } catch (error) {
            // Si la persona se fue, se termina; si fallaron los modelos, queda la primera respuesta sin esas cifras.
            if (cancelada?.aborted) throw error;
        }
        const base = corregida || texto;
        const respaldo = numerosEnDatos(datosLeidos);
        revision.sacadas = cifrasSinRespaldo(base, respaldo).map((m) => m.crudo);
        return terminar(revision.sacadas.length ? sacarSinRespaldo(base, respaldo) : base, modelo);
    };

    avisar({ tipo: 'paso', texto: 'Leyendo tu pregunta' });
    (expediente?.consultas || []).forEach(({ herramienta, entrada }) => avisar({ tipo: 'paso', texto: textoDePaso(herramienta, entrada, fuente) }));
    if (expediente) avisar({ tipo: 'paso', texto: 'Escribiendo la respuesta' });
    for (let vuelta = 1; vuelta <= MAX_VUELTAS; vuelta += 1) {
        const restante = termina - Date.now();
        if (restante <= 0) break;
        const ultima = vuelta === MAX_VUELTAS;
        const datos = await pedir(ultima ? 'none' : 'auto', restante);

        const eleccion = datos.choices?.[0];
        const mensaje = eleccion?.message;
        if (eleccion?.finish_reason === 'content_filter') return terminar(NO_PUEDO, datos.model);

        if (!herramientasPedidas(mensaje).length || ultima) {
            const texto = textoDe(datos);
            if (texto) return revisar(texto, datos);
            // Sin texto (se quedó sin espacio pensando, o pidió herramientas cuando ya no podía): se le
            // pide la respuesta una sola vez más, sin herramientas. Con "openrouter/free" puede tocar
            // otro modelo, y los datos ya consultados siguen en el historial.
            avisarVacia(datos, 'se pide de nuevo');
            const quedan = termina - Date.now();
            if (quedan <= 0) return terminar(SIN_RESPUESTA, datos.model);
            const otra = await pedir('none', quedan);
            if (otra.choices?.[0]?.finish_reason === 'content_filter') return terminar(NO_PUEDO, otra.model);
            const segundo = textoDe(otra);
            if (!segundo) avisarVacia(otra, 'de nuevo vacía');
            return segundo ? revisar(segundo, otra) : terminar(SIN_RESPUESTA, otra.model || datos.model);
        }

        consultar(mensaje);
        avisar({ tipo: 'paso', texto: vuelta + 1 === MAX_VUELTAS ? 'Escribiendo la respuesta' : 'Analizando los datos' });
    }
    return terminar(SIN_RESPUESTA);
};
