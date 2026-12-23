// La conversación con el modelo: se le pasa la pregunta y el menú de herramientas; cuando pide una
// herramienta, este código la corre con los datos de gold y le devuelve el resultado; se repite hasta
// que el modelo responde con texto (como máximo MAX_VUELTAS veces).
//
// Usa el formato "chat completions" (el de OpenAI), que es el que habla OpenRouter con todos sus modelos.
import { paraMostrar, revisarCitas, idsCitados } from './biblioteca.js';
import { DEFINICIONES, ejecutarHerramienta } from './herramientas.js';
import { graficosDeRespuesta, sacarMarcas } from './graficos.js';
import { INSTRUCCIONES } from './instrucciones.js';
import { textoDePaso } from './pasos.js';

// Cada vuelta es una llamada a OpenRouter. Con 3 alcanza: pedir datos, (si hace falta) pedir otra
// serie y responder. Así una pregunta gasta como máximo 3 llamadas, más una si la respuesta vino sin
// texto (se le pide de nuevo una sola vez).
export const MAX_VUELTAS = 3;
// Varios modelos gratuitos "piensan" antes de responder y ese razonamiento cuenta dentro de
// MAX_TOKENS: con 1500, un modelo que pensaba de más se quedaba sin espacio y terminaba sin escribir
// nada (finish_reason "length"), y el chat mostraba SIN_RESPUESTA. Por eso se pide pensar poco
// (effort "low"), no devolver ese razonamiento (exclude) y se deja más espacio. Con modelos gratuitos
// no cambia el costo; con uno de pago, 3000 es el tope por llamada, no lo que se gasta siempre.
const MAX_TOKENS = 3000;
const RAZONAMIENTO = { effort: 'low', exclude: true };
// Tiempo máximo de una pregunta. Los modelos gratuitos son lentos (una sola llamada puede tardar más
// de 30 segundos), así que se usa casi todo lo que Vercel permite: la función se corta a los
// `maxDuration` segundos de vercel.json (300, el máximo) y se dejan 20 de margen para responder un
// error ordenado. Si se cambia uno, cambiar el otro (una prueba lo revisa).
export const PLAZO_MS = 280000;

export const NO_PUEDO = 'No puedo responder esa pregunta. Prueba preguntando por algún dato de la economía chilena.';
export const SIN_RESPUESTA = 'No alcancé a armar una respuesta. Prueba con una pregunta más concreta.';

// El menú de herramientas en el formato de chat completions.
export const HERRAMIENTAS_CHAT = DEFINICIONES.map(({ name, description, input_schema: parametros }) => ({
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
 * @param {Function} [opciones.avisar]  recibe cada paso ({ tipo: 'paso', texto }) para mostrarlo en vivo
 * @param {number}   [opciones.plazoMs] tiempo máximo total
 * @param {AbortSignal} [opciones.cancelada] se activa si la persona se fue (detuvo o cerró la página)
 * @param {Array}    [opciones.consultas] lista donde se anotan las herramientas pedidas; quien la entrega
 *                                        puede leerla aunque la conversación termine en error
 * @returns {Promise<{respuesta: string, consultas: Array, graficos: Array, documentos: Array, modelo?: string}>}
 */
export const conversar = async ({ llamar, fuente, mensajes, hoy, resumen = '', avisar = () => {}, plazoMs = PLAZO_MS, cancelada, consultas = [] }) => {
    const leidos = new Set(); // documentos que entregó buscar_contexto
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
        { role: 'system', content: `${INSTRUCCIONES}${resumen ? `\n\n${resumen}` : ''}\n\nHoy es ${hoy}.` },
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
        reasoning: RAZONAMIENTO,
        // Respuestas de datos: poca creatividad.
        temperature: 0.2
    }, cancelada ? AbortSignal.any([AbortSignal.timeout(restante), cancelada]) : AbortSignal.timeout(restante));
    const textoDe = (datos) => {
        const contenido = datos.choices?.[0]?.message?.content;
        return typeof contenido === 'string' ? contenido.trim() : '';
    };
    // Por qué vino vacía, para los registros de Vercel: modelo, motivo de término y tokens (nunca el
    // contenido de la conversación).
    const avisarVacia = (datos, que) => console.warn(`Chat: respuesta vacía (${que})`, datos.model || '(sin modelo)',
        'fin', datos.choices?.[0]?.finish_reason, 'tokens', datos.usage?.completion_tokens,
        'razonamiento', datos.usage?.completion_tokens_details?.reasoning_tokens);

    avisar({ tipo: 'paso', texto: 'Leyendo tu pregunta' });
    for (let vuelta = 1; vuelta <= MAX_VUELTAS; vuelta += 1) {
        const restante = termina - Date.now();
        if (restante <= 0) break;
        const ultima = vuelta === MAX_VUELTAS;
        const datos = await pedir(ultima ? 'none' : 'auto', restante);

        const eleccion = datos.choices?.[0];
        const mensaje = eleccion?.message;
        if (eleccion?.finish_reason === 'content_filter') return terminar(NO_PUEDO, datos.model);

        const pedidas = mensaje?.tool_calls || [];
        if (!pedidas.length || ultima) {
            const texto = textoDe(datos);
            if (texto) return terminar(texto, datos.model);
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
            return terminar(segundo || SIN_RESPUESTA, otra.model || datos.model);
        }

        // Se devuelve el turno del modelo (texto y herramientas pedidas) y un mensaje por resultado.
        historial.push({ role: 'assistant', content: mensaje.content || null, tool_calls: pedidas });
        const resultados = pedidas.map((llamada) => resultadoHerramienta(llamada, fuente));
        consultas.push(...resultados.map((r) => r.consulta));
        resultados.flatMap((r) => r.documentos).forEach((id) => leidos.add(id));
        resultados.forEach(({ consulta }) => avisar({ tipo: 'paso', texto: textoDePaso(consulta.herramienta, consulta.entrada, fuente) }));
        historial.push(...resultados.map((r) => r.mensaje));
        avisar({ tipo: 'paso', texto: vuelta + 1 === MAX_VUELTAS ? 'Escribiendo la respuesta' : 'Analizando los datos' });
    }
    return terminar(SIN_RESPUESTA);
};
