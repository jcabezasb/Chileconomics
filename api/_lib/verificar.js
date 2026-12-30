// Revisión de cifras: cada número de la respuesta tiene que estar en los datos que recibió el modelo. Los modelos
// gratuitos rápidos a veces inventan (en una prueba, uno dijo que Aysén tenía el mayor desempleo, con una cifra que no
// existe). El código compara, no opina: si una cifra no calza con ningún dato, no se le muestra a la persona.
import { CITA as CITA_DE_DOCUMENTO } from './biblioteca.js';
import { MARCA } from './graficos.js';
import { sinTildes } from './texto.js';

const NUMERO = /(?<![\w.,])[-−+]?(\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?)(?![\w])/g;
const SIN_UNIDAD = /^\s*(?:%|por ciento\b|puntos?\b|pp\b|pesos\b|dolares\b|millones\b|mil\b)/;

// "1.035,9" -> { valor: 1035.9, decimales: 1 }
const leer = (crudo) => {
    const miles = /^\d{1,3}(\.\d{3})+(,\d+)?$/.test(crudo);
    const limpio = (miles ? crudo.replace(/\./g, '') : crudo).replace(',', '.');
    return { valor: Number(limpio), decimales: (limpio.split('.')[1] || '').length };
};

// El signo que la respuesta afirma: escrito ("+5,2%") o dicho justo antes ("subió un 5,2%", "una caída de 5,2%"). Ante la duda
// no afirma ninguno (0), porque sacar una cifra correcta es peor que dejar pasar una dudosa: "cayó a 4,8%" y "de 5% a 4,8%"
// son niveles; "la caída se redujo" mezcla direcciones; y si sube el déficit (o el peso), el dato del balance (o del dólar) baja.
const CERCA_DE = '(?: (?:en|un|cerca de|casi|alrededor de|aproximadamente|mas de|menos de))*';
const VERBOS_ALZA = 'subio|aumento|crecio|avanzo|repunto|se expandio';
const NOMBRES_ALZA = 'alza|incremento|crecimiento|aumento|repunte|avance';
const VERBOS_BAJA = 'bajo|cayo|disminuyo|retrocedio|se contrajo|descendio';
const NOMBRES_BAJA = 'baja|caida|disminucion|descenso|retroceso|contraccion|reduccion';
const direccion = (verbos, nombres) => new RegExp(`\\b(?:(?:${verbos})|(?:${nombres})(?: anual| real)?(?: fue)?(?: de)?)${CERCA_DE} $`);
const [SUBE, BAJA] = [direccion(VERBOS_ALZA, NOMBRES_ALZA), direccion(VERBOS_BAJA, NOMBRES_BAJA)];
const HABLA_DE_ALZA = new RegExp(`\\b(?:${VERBOS_ALZA}|${NOMBRES_ALZA})\\b`);
const HABLA_DE_BAJA = new RegExp(`\\b(?:${VERBOS_BAJA}|${NOMBRES_BAJA}|redujo|modero|menor|menos)\\b`);
const AL_REVES = /\b(?:deficit|peso|perdida|deuda)\b/;
const DE_A = /^\s*(?:%|puntos?|por ciento)?\s*(?:a|hasta)\s+[-−+]?\d/; // "un alza de 3% a 4%": es un nivel

const signoDe = (escrito, antes, resto) => {
    if (escrito) return escrito === '+' ? 1 : -1;
    const frase = sinTildes(antes).split(/[.,;:!?(]\s+/).at(-1); // solo lo que va en la misma parte de la frase
    if (DE_A.test(resto) || AL_REVES.test(frase)) return 0;
    if (SUBE.test(frase)) return HABLA_DE_BAJA.test(frase) ? 0 : 1;
    if (BAJA.test(frase)) return HABLA_DE_ALZA.test(frase) ? 0 : -1;
    return 0;
};

const numerosDe = (texto) => [...texto.matchAll(NUMERO)].map((m) => {
    const resto = sinTildes(texto.slice(m.index + m[0].length, m.index + m[0].length + 20));
    return { crudo: m[0], ...leer(m[1]), signo: signoDe(m[0].slice(0, -m[1].length), texto.slice(Math.max(0, m.index - 90), m.index), resto), resto };
});

// Los informes dicen las bajas con palabras ("el consumo cayó 0,3%"): ahí el número vale también como negativo.
const DICE_UNA_BAJA = /\b(?:baj|ca[iy]|cae|disminu|retroce|redu|contrac|contraj|contraer|descen|menor|menos|deficit|negativ|perd|recort|debajo|deprec)/;
// "- 2025: bajó, cerró en 3,4" (expediente.js): 3,4 es un nivel, y el cambio ya va con su signo.
const ANIO_EN_UNA_LINEA = /^- \d{4}: /;
const FRASES = /(?<=[.;:]\s|"|\n)/;

// Los números de los datos, con su signo. En JSON van con punto decimal ("1035.123"), que en chileno podrían ser miles: valen ambos.
export const numerosEnDatos = (textos) => {
    const valores = new Set();
    textos.forEach((texto) => {
        String(texto || '').replace(/\d{4}-\d{2}(-\d{2})?/g, ' ').split(FRASES).forEach((frase) => {
            const baja = !ANIO_EN_UNA_LINEA.test(frase) && DICE_UNA_BAJA.test(sinTildes(frase));
            [...frase.matchAll(/((?<![\w.,)%])[-−])?(\d+(?:[.,]\d+)*)/g)].forEach(([, menos, crudo]) => {
                const leidos = [leer(crudo).valor, ...(/^\d+\.\d+$/.test(crudo) ? [Number(crudo)] : [])];
                leidos.forEach((valor) => {
                    valores.add(menos ? -valor : valor);
                    if (baja) valores.add(-valor);
                });
            });
        });
    });
    valores.delete(NaN);
    return [...valores];
};

const redondea = (dato, { valor, decimales }) => Math.abs(dato - valor) <= 0.5 * 10 ** -decimales + 1e-9;

// Qué no se revisa: los años y los enteros chicos sin unidad ("16 regiones", "12 meses", "2 de cada 3").
const seRevisa = ({ valor, decimales, resto }) => decimales > 0 || SIN_UNIDAD.test(resto) || (valor >= 100 && !(valor >= 1900 && valor <= 2100));

// Solo lo que después se saca o se reescribe (citas de documentos y marcas de gráfico). Otro texto entre corchetes, como
// "[12,3%]", la persona lo ve: se revisa.
const CITA = new RegExp(`${CITA_DE_DOCUMENTO.source}|${MARCA.source}`, 'gi');
// Sin citas ni negritas: "**9**%" se lee igual que "**9%**".
const limpiar = (texto) => texto.replace(CITA, ' ').replace(/\*\*/g, '');

// Las frases de una línea, cada una con sus citas. Corta en un punto seguido de espacio: no rompe "1.035,9" ni "[..., p. 4]".
const frasesDe = (linea) => {
    const citas = [];
    const marcada = linea.replace(CITA, (cita) => `\u0001${citas.push(cita) - 1}\u0002`);
    // eslint-disable-next-line no-control-regex -- marcas propias que no aparecen en un texto
    return (marcada.match(/\S.*?[.!?](?:\*\*)?(?:\s*\u0001\d+\u0002)*(?=\s|$)|\S.*$/g) || [])
        // eslint-disable-next-line no-control-regex
        .map((frase) => frase.replace(/\u0001(\d+)\u0002/g, (_, i) => citas[i]));
};

const conSuSigno = ({ crudo, valor }) => (/^[-−]/.test(crudo) ? -valor : valor);

/** Cifras de `respuesta` que no salen de `datos` (numerosEnDatos): [{ crudo, linea, orden }], con su orden en la línea. */
export const cifrasSinRespaldo = (respuesta, datos) => respuesta.split('\n').flatMap((linea, i) => {
    const numeros = numerosDe(limpiar(linea)).map((n, orden) => ({ ...n, orden }));
    const estan = (n) => datos.some((dato) => {
        if (n.signo * dato < 0) return false;
        const d = Math.abs(dato);
        return redondea(d, n) || (d >= 1000 && (redondea(d / 1000, n) || redondea(d / 1e6, n)));
    });
    const conRespaldo = numeros.filter(estan);
    // También vale la diferencia o la variación entre dos cifras con respaldo de la misma línea ("de 4% a 4,5%: 0,5 puntos").
    const derivada = (n) => conRespaldo.some((a) => conRespaldo.some((b) => a !== b && (
        redondea(Math.abs(a.valor - b.valor), n) || redondea(Math.abs(conSuSigno(a) - conSuSigno(b)), n) || (a.valor - b.valor >= 1000 && redondea((a.valor - b.valor) / 1000, n)) || (b.valor !== 0 && redondea(Math.abs(a.valor / b.valor - 1) * 100, n)))));
    return numeros.filter((n) => seRevisa(n) && !estan(n) && !derivada(n)).map(({ crudo, orden }) => ({ crudo, linea: i, orden }));
});

// Una línea sin las frases que tienen una cifra sin respaldo ('' si no queda nada).
const limpiarLinea = (linea, datos) => {
    // Se decide con la línea completa: "el aumento fue 0,5 puntos" se apoya en las cifras de la frase anterior.
    const malas = new Set(cifrasSinRespaldo(linea, datos).map((c) => c.orden));
    if (!malas.size) return linea;
    if (/^\s*[-*•]\s/.test(linea)) return '';
    const frases = frasesDe(linea);
    let vistas = 0;
    const quedan = frases.filter((frase) => {
        const desde = vistas;
        vistas += numerosDe(limpiar(frase)).length;
        return ![...malas].some((orden) => orden >= desde && orden < vistas);
    });
    // Lo que queda se revisa de nuevo: pudo irse la frase en que se apoyaba otra cifra.
    return quedan.length < frases.length ? limpiarLinea(quedan.join(' '), datos) : '';
};

/** Saca las frases que tienen una cifra sin respaldo. */
export const sacarSinRespaldo = (respuesta, datos) => respuesta.split('\n')
    .flatMap((linea) => (linea.trim() ? [limpiarLinea(linea, datos)].filter(Boolean) : [linea])).join('\n').trim();

// Hasta la última frase completa de un texto que quedó cortado ('' si no hay ninguna). "2." al comienzo de una línea es el
// número de una lista, no el final de una frase.
export const hastaUltimaFrase = (texto) => (texto.match(/^[\s\S]*(?<!(?:^|\n)\s*\d{1,2})[.!?](?:\*\*)?(?:\s*\[[^\]\n]*\])*(?=\s|$)/)?.[0] || '').trim();
