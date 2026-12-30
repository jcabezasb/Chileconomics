// Expediente: lo que el asistente necesita para responder, reunido ANTES de llamar al modelo.
//
// Antes, el modelo pedía los datos de a uno y cada pedido era otra llamada (lenta). Ahora este código lee la pregunta,
// reconoce el indicador y el período, y junta de gold: cuánto cambió, su máximo y mínimo, qué parte lo movió, qué más
// pasó en esas fechas y las razones de los informes. El modelo recibe todo de una vez y casi siempre responde en una
// sola llamada. Si la pregunta es de otra cosa, no hay expediente y el modelo usa las herramientas como siempre.
//
// Qué datos explican cada indicador se define en config/expedientes.yaml (gold expedientes.json).
import { agrupar, datoEn, ejecutarHerramienta, entreFechas } from './herramientas.js';
import { esPeriodoLargo } from './biblioteca.js';
import { conFechaAnterior, periodoDe, sumarMeses } from './periodo.js';
import { conSigno, fechaDeChile, numero, sinTildes } from './texto.js';

const MAX_INDICADORES = 2;
const MAX_ANIOS = 16;
const MAX_DOCUMENTOS = 3;
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

const nombraAlguna = (texto, palabras) => palabras.some((p) => new RegExp(`\\b${p}\\b`).test(texto));

const fechaEnPalabras = (fecha, frecuencia) => {
    const [anio, mes, dia] = fecha.split('-').map(Number);
    if (frecuencia === 'A') return String(anio);
    if (frecuencia === 'T') return `trimestre ${Math.ceil(mes / 3)} de ${anio}`;
    return `${frecuencia === 'D' ? `${dia} de ` : ''}${MESES[mes - 1]} de ${anio}`;
};

// Los cambios se calculan con las cifras ya redondeadas: así calzan con las que se muestran ("de 0 a 0,54: +0,54").
const redondeado = (valor) => Number(valor.toFixed(2));

// Último día del período de un dato: el contexto (dólar, tasa) se mira al cierre de ese mes o trimestre.
const cierreDe = (fecha, frecuencia) => {
    if (frecuencia === 'D') return fecha;
    return `${(frecuencia === 'T' ? sumarMeses(fecha, 2) : fecha).slice(0, 7)}-31`;
};

// "4,8%" / "0,5 puntos" / "985,3 pesos por dólar".
const conUnidad = (valor, unidad) => (/^%/.test(unidad || '') ? `${numero(valor)}%` : `${numero(valor)} ${unidad || ''}`.trim());
const cambioDe = (inicio, fin, meta) => (meta.tipo_variacion === 'diferencia' || !inicio.value
    ? `${conSigno(redondeado(fin.value) - redondeado(inicio.value))} puntos`
    : `${conSigno(((fin.value - inicio.value) / Math.abs(inicio.value)) * 100, 1)}%`);

// Los extremos de una serie en un período: { inicio, fin } o null si no lo cubre.
const extremos = (datos, desde, hasta) => {
    const [inicio, fin] = [datoEn(datos, desde) || datos.find((p) => p.date >= desde), datoEn(datos, hasta)];
    return inicio && fin && fin.date > inicio.date ? { inicio, fin } : null;
};

const serieDe = (fuente, clave) => {
    const meta = fuente.meta(clave);
    const datos = meta ? fuente.datos(clave) : null;
    return datos?.length ? { meta, datos } : null;
};

// Las partes tienen que ser de las mismas fechas que el total: si a una le falta un extremo, sus cambios serían de otro período.
const lineasDePartes = (expediente, fuente, { desde, hasta, maximo }, frecuencia) => {
    const pedidas = Object.entries(expediente.partes || {});
    const partes = pedidas.flatMap(([clave, nombre]) => {
        const serie = serieDe(fuente, clave);
        if (!serie) return [];
        // Partes mensuales de un total trimestral (el Imacec en el PIB): el último mes del trimestre, y se dice cuál es.
        const mensual = frecuencia === 'T' && serie.meta.frecuencia === 'M';
        const [d, h] = [desde, hasta].map((fecha) => (mensual ? sumarMeses(fecha, 2) : fecha));
        const tramo = extremos(serie.datos, d, h);
        if (!tramo || tramo.inicio.date.slice(0, 7) !== d.slice(0, 7) || tramo.fin.date.slice(0, 7) !== h.slice(0, 7)) return [];
        const enMaximo = datoEn(serie.datos, maximo.date);
        return [{ nombre, mensual, meta: serie.meta, ...tramo, enMaximo, cambio: redondeado(tramo.fin.value) - redondeado(tramo.inicio.value) }];
    });
    if (expediente.suman && partes.length < pedidas.length) return ['El aporte de cada parte no está disponible para todo ese período.'];
    if (!partes.length) return [];
    partes.sort((a, b) => Math.abs(b.cambio) - Math.abs(a.cambio));
    if (!expediente.suman) {
        const { mensual, inicio, fin } = partes[0];
        const meses = mensual ? `; son datos de un mes, ${fechaEnPalabras(inicio.date, 'M')} y ${fechaEnPalabras(fin.date, 'M')}, no de todo el trimestre` : '';
        return [`Partes (de la que más cambió a la que menos${meses}):`,
            ...partes.map((p) => `- ${p.nombre}: de ${conUnidad(p.inicio.value, p.meta.unidad)} a ${conUnidad(p.fin.value, p.meta.unidad)} (${cambioDe(p.inicio, p.fin, p.meta)})`)];
    }
    const alFinal = [...partes].sort((a, b) => b.fin.value - a.fin.value)[0];
    const lineas = [
        'Puntos que aporta cada parte (suman el total), de la que más movió el cambio a la que menos:',
        ...partes.map((p) => `- ${p.nombre}: aportaba ${numero(p.inicio.value)} puntos y terminó aportando ${numero(p.fin.value)} (${conSigno(p.cambio)})`),
        `La que más aporta al final: ${alFinal.nombre}, ${numero(alFinal.fin.value)} puntos.`
    ];
    if (maximo.date !== partes[0].fin.date && maximo.date !== partes[0].inicio.date && partes.every((p) => p.enMaximo)) {
        const orden = [...partes].sort((a, b) => b.enMaximo.value - a.enMaximo.value);
        lineas.push(`En el máximo (${fechaEnPalabras(maximo.date, frecuencia)}), aportaban: ${orden.map((p) => `${p.nombre} ${numero(p.enMaximo.value)}`).join('; ')}.`);
    }
    return lineas;
};

// Si el indicador es anual, el resto se compara por su promedio de cada año; si no, por el dato al cierre del período.
const tramoDeContexto = (datos, desde, hasta, frecuencia) => {
    if (frecuencia !== 'A') return extremos(datos, cierreDe(desde, frecuencia), cierreDe(hasta, frecuencia));
    const anios = agrupar(datos, 'anio').map((g) => ({ date: g.periodo, value: g.promedio }));
    const [inicio, fin] = [desde, hasta].map((fecha) => anios.find((a) => a.date === fecha.slice(0, 4)));
    return inicio && fin && inicio !== fin ? { inicio, fin } : null;
};

const lineasDeContexto = (claves, fuente, { desde, hasta }, frecuencia) => {
    const lineas = claves.flatMap((clave) => {
        const serie = serieDe(fuente, clave);
        const tramo = serie && tramoDeContexto(serie.datos, desde, hasta, frecuencia);
        if (!tramo) return [];
        const { meta } = serie;
        return [`- ${meta.nombre}: de ${conUnidad(tramo.inicio.value, meta.unidad)} a ${conUnidad(tramo.fin.value, meta.unidad)} (${cambioDe(tramo.inicio, tramo.fin, meta)})`];
    });
    return lineas.length ? [`Qué más pasó entre esas fechas${frecuencia === 'A' ? ', en promedio de cada año' : ''} (coincide en el tiempo; por sí solo no prueba una causa):`, ...lineas] : [];
};

// Las razones de los informes publicados en esas fechas (o hasta 4 meses después, que es cuando las explican).
const razones = (tema, fuente, { desde, hasta }) => {
    const { ok, resultado } = ejecutarHerramienta('buscar_contexto', { tema, desde: desde.slice(0, 7), hasta: sumarMeses(hasta, 4).slice(0, 7) }, fuente);
    // En un período largo van todos los que entrega la herramienta (ya repartidos en el tiempo), no solo los últimos.
    const entregados = ok ? resultado.documentos : [];
    const documentos = esPeriodoLargo(entregados.map((d) => ({ fecha: d.publicado }))) ? entregados : entregados.slice(0, MAX_DOCUMENTOS);
    if (!documentos.length) {
        return { ids: [], lineas: ['Razones: la biblioteca no tiene informes de esas fechas. Explica el movimiento con las partes y el contexto de arriba, y no inventes causas ni sucesos. Cierra con esta frase: "No tengo informes de esa fecha que expliquen la causa".'] };
    }
    return { ids: documentos.map((d) => d.id), lineas: ['Razones según los informes (copia la cita al final de la frase):',
        ...documentos.flatMap((d) => [`${d.documento} (publicado el ${d.publicado}):`, ...d.ideas.map((i) => `- ${i.texto} ${i.cita}`)])] };
};

// Un año está completo cuando ya se publicó su último período, no cuando cambia el calendario.
const anioCompleto = (ultimaFecha, frecuencia, hoy) => {
    if (frecuencia === 'A') return true;
    if (frecuencia === 'D') return ultimaFecha.slice(0, 4) < hoy.slice(0, 4) && ultimaFecha.slice(5, 7) === '12';
    return ultimaFecha.slice(5, 7) === (frecuencia === 'T' ? '10' : '12');
};

// Un año en una línea, con la dirección ya dicha: si solo van los dos cierres, un modelo chico escribe "bajó" cuando subió.
const lineaDeAnio = (anio, a, previo, meta, hoy) => {
    const enCurso = !anioCompleto(a.fecha_cierre, meta.frecuencia, hoy);
    const verbo = !previo || a.cierre === previo.cierre ? '' : a.cierre > previo.cierre ? 'subió, ' : 'bajó, ';
    const cambio = previo ? ` (${cambioDe({ value: previo.cierre }, { value: a.cierre }, meta)} frente al cierre de ${anio - 1})` : '';
    return `- ${anio}: ${verbo}${enCurso ? 'va en' : 'cerró en'} ${numero(a.cierre)}${cambio}${enCurso ? `, con datos hasta ${fechaEnPalabras(a.fecha_cierre, meta.frecuencia)}: el año no está completo` : ''}; `
        + `promedió ${numero(a.promedio)} y estuvo entre ${numero(a.minimo)} y ${numero(a.maximo)}`;
};

const armarUno = (clave, expediente, pregunta, fuente, hoy) => {
    const serie = serieDe(fuente, clave);
    if (!serie) return null;
    const { meta } = serie;
    const datos = serie.datos.filter((d) => d.date <= hoy); // la población trae proyecciones hasta 2070
    if (!datos.length) return null;
    const ultimo = datos.at(-1);
    const periodo = periodoDe(pregunta, ultimo.date, hoy, meta.frecuencia);
    // Un tiempo que no se entiende, o del que aún no hay datos: el modelo busca con las herramientas.
    if (!periodo || periodo.desde > ultimo.date) return null;
    const tramo = extremos(datos, periodo.desde, periodo.hasta);
    if (!tramo) return null;
    const { inicio, fin } = tramo;
    const puntos = entreFechas(datos, inicio.date, fin.date);
    const maximo = puntos.reduce((a, b) => (b.value > a.value ? b : a));
    const minimo = puntos.reduce((a, b) => (b.value < a.value ? b : a));
    const en = (punto) => `${conUnidad(punto.value, meta.unidad)} en ${fechaEnPalabras(punto.date, meta.frecuencia)}`;
    const anios = Object.entries(expediente.anios || {}).filter(([anio]) => anio >= inicio.date.slice(0, 4) && anio <= fin.date.slice(0, 4));
    const rango = { desde: inicio.date, hasta: fin.date, maximo };
    const contexto = expediente.tema ? razones(expediente.tema, fuente, rango) : { lineas: [], ids: [] };
    const lineas = [
        `## ${meta.nombre} (clave "${clave}"), de ${fechaEnPalabras(inicio.date, meta.frecuencia)} a ${fechaEnPalabras(fin.date, meta.frecuencia)}`,
        `Empezó en ${en(inicio)} y ${fin === ultimo && !anioCompleto(fin.date, meta.frecuencia, hoy) ? `va en ${en(fin)}, el último dato` : `terminó en ${en(fin)}`}: cambio de ${cambioDe(inicio, fin, meta)}.`,
        `Máximo del período: ${en(maximo)}. Mínimo: ${en(minimo)}. Promedio: ${conUnidad(agrupar(puntos, 'anio').reduce((s, g) => s + g.promedio * g.observaciones, 0) / puntos.length, meta.unidad)}.`,
        ...(expediente.referencia ? [expediente.referencia] : []),
        ...(meta.frecuencia !== 'A' && anios.length > 1 && anios.length <= MAX_ANIOS
            ? ['Cada año:', ...anios.map(([anio, a]) => lineaDeAnio(anio, a, expediente.anios[anio - 1], meta, hoy))]
            : []),
        ...lineasDePartes(expediente, fuente, rango, meta.frecuencia),
        ...lineasDeContexto(expediente.acompanan || [], fuente, rango, meta.frecuencia),
        ...contexto.lineas
    ];
    return {
        texto: lineas.join('\n'), documentos: contexto.ids,
        consulta: { herramienta: 'expediente', entrada: { clave, ...(periodo.explicito ? { desde: inicio.date, hasta: fin.date } : {}) }, ok: true }
    };
};

// Preguntas que se responden con una sola herramienta conocida: se corre de inmediato.
const POBLACION = /poblacion|habitantes|cuant[ao]s? (gente|personas|chilenos) (viv|hay en|habia en|somos|eramos)|cuantos (somos|eramos)/;
// La población de un grupo es otra serie: la busca el modelo.
const POBLACION_DE_UN_GRUPO = /ocupad|activa|trabaj|migrante|extranjer|mujer|hombre|edad|mayores|ninos/;
const TEMAS_REGION = [[/desempleo|desocupa|cesantia/, 'desempleo'], [/per capita/, 'pib_per_capita'], [/\bocupad[oa]s?\b|empleo/, 'ocupados'],
    [POBLACION, 'poblacion'], [/crec/, 'crecimiento_pib'], [/pib|economia/, 'pib']];

const esPoblacion = (texto) => POBLACION.test(texto) && !POBLACION_DE_UN_GRUPO.test(texto);
// "¿Y las mujeres?" después de una pregunta por la población también es por un grupo.
const esDeUnGrupo = (texto, anterior = '') => (POBLACION.test(texto) || POBLACION.test(anterior)) && POBLACION_DE_UN_GRUPO.test(texto);

const nombresDeRegiones = (fuente) => fuente.catalogo().series.filter((s) => /^labor_des_reg_/.test(s.clave))
    .map((s) => sinTildes(s.nombre.split(', ').slice(1).join(', '))).filter(Boolean);

// El año de una proyección: null si la pregunta es por varios o por uno que no se entiende ("en dos años").
const anioProyectado = (texto, hoy) => {
    const actual = Number(hoy.slice(0, 4));
    const anios = new Set((texto.match(/\b20\d{2}\b/g) || []).map(Number));
    if (/\b(este ano|(resto|queda) del ano)\b/.test(texto)) anios.add(actual);
    if (/\b(proximo|siguiente) ano\b|\bano (proximo|siguiente|entrante|que viene)\b|\b(este ano|20\d{2}) y el (proximo|siguiente)\b/.test(texto)) anios.add(actual + 1);
    if (anios.size) return anios.size === 1 ? String([...anios][0]) : null;
    if (/\b(anos|ano pasado|ano anterior|subsiguiente|decada|largo plazo)\b/.test(texto)) return null;
    // Sin año: en la segunda mitad interesa más el que viene.
    return String(actual + (Number(hoy.slice(5, 7)) > 6 ? 1 : 0));
};

const herramientaDirecta = (texto, fuente, hoy, esDelPais) => {
    if (/\bsemaforo\b/.test(texto)) return ['semaforo', {}];
    // "Este año" y "el último año" son lo que ya muestra el último dato de cada región.
    const periodo = periodoDe(texto.replace(/\b(este|ultimo) ano\b/g, ' '), hoy, hoy, 'D');
    const conPeriodo = !periodo || periodo.explicito;
    if (/\bregion(es|al|ales)?\b/.test(texto) || nombraAlguna(texto, nombresDeRegiones(fuente))) {
        const tema = TEMAS_REGION.find(([patron]) => patron.test(texto))?.[1];
        if (tema === 'poblacion' && esDeUnGrupo(texto)) return 'modelo';
        // Con un período pedido hace falta la historia de la región: la busca el modelo.
        return tema && !conPeriodo ? ['comparar_regiones', { tema }] : 'modelo';
    }
    if (esPoblacion(texto)) return conPeriodo ? null : ['ultimo_dato', { clave: 'pob_total' }];
    if (/\b(proyec\w+|pronostic\w+|expectativas?|va a crecer|crecera)\b/.test(texto)) {
        // "¿Cuánto crecerá la inflación?" o "¿el consumo?" no es la proyección del PIB.
        if (!/\b(crec\w+|pib|economia|actividad)\b/.test(texto) || !esDelPais) return 'modelo';
        const anio = anioProyectado(texto, hoy);
        return anio ? ['proyecciones_crecimiento', { anio }] : 'modelo';
    }
    return null;
};

const DE_ACTIVIDAD = new Set(['imacec_var12m', 'pib_crecimiento']);

const armar = (mensajes, fuente, hoy) => {
    const anterior = mensajes.slice(0, -1).findLast((m) => m.role === 'user')?.content || '';
    const pregunta = conFechaAnterior(mensajes.at(-1)?.content || '', anterior, hoy);
    const texto = sinTildes(pregunta);
    const { indicadores: definidos = {}, otros_paises: otrosPaises = [] } = fuente.leer('expedientes.json') || {};
    const indicadores = Object.entries(definidos);
    const esDeOtroPais = (t) => nombraAlguna(t, otrosPaises);
    const nombra = (t, e) => nombraAlguna(t, e.palabras) && !nombraAlguna(t, e.no_si_dice || []) && (e.mundial || !esDeOtroPais(t));
    // La pregunta es por la actividad del país: no nombra otro país, otro indicador ni algo que "crece" y es otra serie.
    const esDelPais = !esDeOtroPais(texto) && !indicadores.some(([clave, e]) => (DE_ACTIVIDAD.has(clave)
        ? nombraAlguna(texto, e.no_si_dice || []) : nombraAlguna(texto, e.palabras)));
    if (esDeOtroPais(texto) && esPoblacion(texto)) return null;
    const directa = herramientaDirecta(texto, fuente, hoy, esDelPais);
    if (directa === 'modelo') return null;
    if (directa) {
        const [herramienta, entrada] = directa;
        const { ok, resultado } = ejecutarHerramienta(herramienta, entrada, fuente);
        return ok ? { texto: `Resultado de ${herramienta} ${JSON.stringify(entrada)}: ${JSON.stringify(resultado)}`, consultas: [{ herramienta, entrada, ok }], documentos: [] } : null;
    }
    const deUnGrupo = esDeUnGrupo(texto, sinTildes(anterior));
    const nombrados = (t) => {
        // "¿Cuánto creció la población?": el tema es la población; "creció" no pide el Imacec.
        const genericas = deUnGrupo ? /\b(crec\w+|economia|actividad)\b/g : /\bcrec\w+/g;
        const tema = deUnGrupo || POBLACION.test(t) ? t.replace(genericas, ' ') : t;
        const lista = indicadores.filter(([, e]) => nombra(tema, e));
        const total = esPoblacion(t) && !esDeOtroPais(t) && !/\bregion/.test(t) && !nombraAlguna(t, nombresDeRegiones(fuente));
        return total ? [['pob_total', {}], ...lista] : lista;
    };
    let elegidos = nombrados(texto);
    // "¿Y en Argentina?" o "¿y el déficit comercial?" no siguen con el indicador anterior.
    const cambiaDeTema = esDeOtroPais(texto) || indicadores.some(([, e]) => nombraAlguna(texto, e.palabras));
    // "¿Y en 2021?": el indicador es el de la pregunta anterior.
    if (!elegidos.length && !deUnGrupo && mensajes.length > 1 && texto.length < 60 && !cambiaDeTema) {
        elegidos = nombrados(sinTildes(anterior));
    }
    const armados = elegidos.slice(0, MAX_INDICADORES).map(([clave, e]) => armarUno(clave, e, pregunta, fuente, hoy)).filter(Boolean);
    if (!armados.length) return null;
    return {
        texto: armados.map((a) => a.texto).join('\n\n'),
        consultas: armados.map((a) => a.consulta),
        documentos: [...new Set(armados.flatMap((a) => a.documentos))]
    };
};

/**
 * @param {Array}  mensajes conversación ([{ role, content }]); la última es la pregunta
 * @param {object} fuente   acceso a gold (crearFuente)
 * @param {string} hoy      AAAA-MM-DD
 * @returns {{ texto: string, consultas: Array, documentos: string[] } | null}
 */
export const armarExpediente = (mensajes, fuente, hoy = fechaDeChile()) => {
    try {
        return armar(mensajes, fuente, hoy);
    } catch (error) {
        // El expediente es una ayuda: si algo falla, el modelo sigue con las herramientas.
        console.error('Chat: no se pudo armar el expediente', error?.message);
        return null;
    }
};

/**
 * Los datos de las preguntas anteriores de la conversación, armados de nuevo desde gold: respaldan las cifras que se repiten.
 * No se usan las respuestas anteriores, porque el historial lo manda el navegador y podría venir cambiado.
 */
export const datosAnteriores = (mensajes, fuente, hoy) => mensajes.slice(0, -1).flatMap((m, i) => (
    (m.role === 'user' && armarExpediente(mensajes.slice(0, i + 1), fuente, hoy)?.texto) || []));
