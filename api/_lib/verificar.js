// Revisión de cifras: cada número de la respuesta tiene que estar en los datos que recibió el modelo. Los modelos
// gratuitos rápidos a veces inventan (en una prueba, uno dijo que Aysén tenía el mayor desempleo, con una cifra que no
// existe). El código compara, no opina: si una cifra no calza con ningún dato, no se le muestra a la persona.
import { CITA as CITA_DE_DOCUMENTO } from './biblioteca.js';
import { MARCA } from './graficos.js';
import { sinTildes } from './texto.js';

const NUMERO = /(?<![\w.,])[-−+]?(\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?)(?![\w])/g;
const SIN_UNIDAD = /^\s*(?:%|puntos?\b|pp\b|pesos\b|dolares\b|millones\b|mil\b)/;

// "1.035,9" -> { valor: 1035.9, decimales: 1 }
const leer = (crudo) => {
    const miles = /^\d{1,3}(\.\d{3})+(,\d+)?$/.test(crudo);
    const limpio = (miles ? crudo.replace(/\./g, '') : crudo).replace(',', '.');
    return { valor: Number(limpio), decimales: (limpio.split('.')[1] || '').length };
};

// El signo que la respuesta afirma: escrito ("+5,2%") o dicho justo antes ("subió un 5,2%"). "Cayó 5,2%" no afirma ninguno:
// así se cuenta bien un -5,2%.
const SUBE = /\b(?:subio|aumento|crecio|avanzo|alza|incremento|crecimiento)(?: de)?(?: un)? $/;
const signoDe = (escrito, antes) => (escrito === '+' || (!escrito && SUBE.test(sinTildes(antes))) ? 1 : Number(/[-−]/.test(escrito)) * -1);

const numerosDe = (texto) => [...texto.matchAll(NUMERO)].map((m) => ({
    crudo: m[0], ...leer(m[1]), signo: signoDe(m[0].slice(0, -m[1].length), texto.slice(Math.max(0, m.index - 24), m.index)), resto: sinTildes(texto.slice(m.index + m[0].length, m.index + m[0].length + 12))
}));

// Los números de los datos, con su signo. En JSON van con punto decimal ("1035.123"), que en chileno podrían ser miles: valen ambos.
export const numerosEnDatos = (textos) => {
    const valores = new Set();
    textos.forEach((texto) => {
        [...String(texto || '').replace(/\d{4}-\d{2}(-\d{2})?/g, ' ').matchAll(/((?<![\w.,)%])[-−])?(\d+(?:[.,]\d+)*)/g)].forEach(([, menos, crudo]) => {
            const signo = menos ? -1 : 1;
            valores.add(signo * leer(crudo).valor);
            if (/^\d+\.\d+$/.test(crudo)) valores.add(signo * Number(crudo));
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
