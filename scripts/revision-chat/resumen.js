// Revisión semanal del chat: con las entradas del registro (api/_lib/registro.js) de una semana arma
// el título y el texto del issue. Solo funciones puras: leer Redis y crear el issue lo hace
// scripts/revision-chat.js.
import { PREFIJO_REGISTRO, quitarDatosPersonales } from '../../api/_lib/registro.js';

const DIA_MS = 24 * 60 * 60 * 1000;
const DIAS_SEMANA = 7;
const EJEMPLOS_POR_CAUSA = 3;
const MAX_PREGUNTA = 200;
const MAX_DATOS = 10;

// Cómo terminó cada pregunta, en palabras, y si cuenta como éxito, falla o ninguna de las dos (la
// persona la detuvo, o el tope del día la rechazó a propósito).
const RESULTADOS = {
    respondio: { texto: 'Respondió', tipo: 'exito' },
    sin_respuesta: { texto: 'El modelo no armó una respuesta', tipo: 'falla' },
    no_puede: { texto: 'El proveedor filtró la pregunta', tipo: 'falla' },
    tiempo_agotado: { texto: 'Se acabó el tiempo', tipo: 'falla' },
    limite_modelos: { texto: 'OpenRouter sin cupo o sin saldo', tipo: 'falla' },
    error_modelo: { texto: 'Error del modelo', tipo: 'falla' },
    error: { texto: 'Error del código', tipo: 'falla' },
    cupo_no_disponible: { texto: 'Redis no respondió (sin cupo diario)', tipo: 'falla' },
    detenida: { texto: 'La persona la detuvo', tipo: 'otro' },
    cupo_agotado: { texto: 'Tope del día alcanzado', tipo: 'otro' }
};
const tipoDe = (resultado) => RESULTADOS[resultado]?.tipo || 'falla';
const textoDe = (resultado) => RESULTADOS[resultado]?.texto || resultado;

// La semana que se revisa: los DIAS_SEMANA días (UTC) anteriores a `hoy`, sin incluirlo.
export const semanaAnterior = (hoy) => {
    const inicioHoy = Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate());
    return Array.from({ length: DIAS_SEMANA }, (_, i) => new Date(inicioHoy - (DIAS_SEMANA - i) * DIA_MS).toISOString().slice(0, 10));
};
// Las listas de producción de esos días: las preguntas y las que rechazó el tope diario, que van aparte.
export const clavesDeLaSemana = (dias) => dias.flatMap((dia) => [`${PREFIJO_REGISTRO}${dia}`, `${PREFIJO_REGISTRO}rechazadas:${dia}`]);

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const partes = (dia) => dia.split('-').map(Number);
// "16 al 22 de diciembre de 2026", "29 de diciembre de 2026 al 4 de enero de 2027"
export const rangoEnPalabras = (desde, hasta) => {
    const [a1, m1, d1] = partes(desde);
    const [a2, m2, d2] = partes(hasta);
    const fin = `${d2} de ${MESES[m2 - 1]} de ${a2}`;
    if (a1 !== a2) return `${d1} de ${MESES[m1 - 1]} de ${a1} al ${fin}`;
    if (m1 !== m2) return `${d1} de ${MESES[m1 - 1]} al ${fin}`;
    return `${d1} al ${fin}`;
};
export const tituloDeLaSemana = (dias) => `Revisión del chat: semana del ${rangoEnPalabras(dias[0], dias[dias.length - 1])}`;

// Acorta una pregunta y le quita lo que parezca dato personal. El registro ya la guarda limpia; se repite
// porque el issue es público.
export const limpiarPregunta = (texto) => {
    if (typeof texto !== 'string') return '';
    const limpio = quitarDatosPersonales(texto).replace(/\s+/g, ' ').trim();
    return limpio.length > MAX_PREGUNTA ? `${limpio.slice(0, MAX_PREGUNTA)}…` : limpio;
};

const segundos = (ms) => `${(ms / 1000).toFixed(1).replace('.', ',')} s`;
const porcentaje = (parte, total) => (total ? `${Math.round((100 * parte) / total)}%` : 'sin datos');
const mediana = (valores) => {
    if (!valores.length) return null;
    const orden = [...valores].sort((a, b) => a - b);
    const medio = Math.floor(orden.length / 2);
    return orden.length % 2 ? orden[medio] : (orden[medio - 1] + orden[medio]) / 2;
};
const percentil90 = (valores) => [...valores].sort((a, b) => a - b)[Math.ceil(valores.length * 0.9) - 1];
// "|" rompe las tablas de Markdown; los saltos de línea también.
const celda = (texto) => String(texto ?? '').replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
// Texto de afuera (preguntas y errores) como código: así una mención (@alguien), un enlace o una imagen
// escritos ahí no quedan activos en el issue, que es público.
const codigo = (texto) => `\`${String(texto ?? '').replace(/`/g, "'").replace(/\s+/g, ' ').trim()}\``;

// Qué datos se consultaron, de más a menos: la clave de la serie (o la herramienta, si no usa clave, como
// finanzas_publicas) y en cuántas preguntas apareció. No cuentan las búsquedas ni lo que terminó en error.
export const datosConsultados = (entradas) => {
    const cuenta = new Map();
    entradas.forEach((e) => {
        const datos = (e.consultas || []).filter((c) => c.ok && c.herramienta !== 'buscar_datos')
            .map((c) => (typeof c.entrada?.clave === 'string' ? c.entrada.clave : c.herramienta));
        new Set(datos).forEach((dato) => cuenta.set(dato, (cuenta.get(dato) || 0) + 1));
    });
    return [...cuenta.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};

/**
 * Arma el issue de la semana.
 * @param {object} opciones
 * @param {Array}   opciones.entradas      entradas del registro de esos días (todas las del ambiente)
 * @param {Array}   opciones.dias          días revisados (AAAA-MM-DD), del más antiguo al más nuevo
 * @param {boolean} [opciones.conPreguntas] si se muestran las preguntas (recortadas y limpias)
 * @param {string}  [opciones.error]       si no se pudo leer el registro, por qué
 * @returns {{ titulo: string, cuerpo: string }}
 */
export const armarRevision = ({ entradas, dias, conPreguntas = true, error = null }) => {
    const titulo = tituloDeLaSemana(dias);
    const encabezado = `Revisión automática del chat del sitio, del ${dias[0]} al ${dias[dias.length - 1]} (días UTC). `
        + 'La arma `.github/workflows/revision-chat.yml` cada miércoles con el registro de 30 días que guarda el chat en Redis.';
    if (error) {
        return { titulo, cuerpo: `${encabezado}\n\n**No se pudo leer el registro:** ${error}\n` };
    }

    const produccion = entradas.filter((e) => e.entorno === 'production' || !e.entorno);
    const otras = entradas.length - produccion.length;
    const lineas = [encabezado, ''];
    if (!produccion.length) {
        lineas.push('**No hubo conversaciones esta semana.**');
        if (otras) lineas.push('', `(Hubo ${otras} preguntas en vistas previas, que no se cuentan.)`);
        return { titulo, cuerpo: `${lineas.join('\n')}\n` };
    }

    const porResultado = new Map();
    produccion.forEach((e) => porResultado.set(e.resultado, [...(porResultado.get(e.resultado) || []), e]));
    const exitos = porResultado.get('respondio') || [];
    const fallas = produccion.filter((e) => tipoDe(e.resultado) === 'falla');
    const tiempos = exitos.map((e) => e.duracion_ms).filter(Number.isFinite);

    lineas.push('## Resumen', '');
    lineas.push(`- **Preguntas:** ${produccion.length}${otras ? ` (más ${otras} en vistas previas, que no se cuentan)` : ''}`);
    lineas.push(`- **Tasa de éxito:** ${porcentaje(exitos.length, exitos.length + fallas.length)} (${exitos.length} respondidas de ${exitos.length + fallas.length}; no cuentan las detenidas ni las rechazadas por el tope del día)`);
    if (tiempos.length) lineas.push(`- **Tiempo de respuesta:** mediana ${segundos(mediana(tiempos))}, 9 de cada 10 en menos de ${segundos(percentil90(tiempos))}, máximo ${segundos(Math.max(...tiempos))}`);
    const consultas = produccion.flatMap((e) => e.consultas || []);
    if (consultas.length) {
        const fallidas = consultas.filter((c) => c.ok === false).length;
        lineas.push(`- **Herramientas pedidas:** ${consultas.length}, con error ${fallidas} (${porcentaje(fallidas, consultas.length)})`);
    }

    const conIntentos = produccion.filter((e) => e.intentos?.length);
    if (conIntentos.length) {
        const llamadas = conIntentos.reduce((suma, e) => suma + e.intentos.length, 0);
        lineas.push(`- **Llamadas a modelos:** ${(llamadas / conIntentos.length).toFixed(1).replace('.', ',')} por pregunta`);
    }
    // Solo las que terminaron: si la persona la detuvo a medio corregir, no se alcanzó a corregir nada.
    const corregidas = produccion.filter((e) => ['respondio', 'sin_respuesta'].includes(e.resultado) && e.revision?.sin_respaldo?.length);
    if (corregidas.length) {
        lineas.push(`- **Revisión de cifras:** en ${corregidas.length} preguntas el modelo escribió una cifra que no estaba en los datos y se corrigió o se sacó antes de mostrarla`);
    }

    lineas.push('', '## Cómo terminaron', '', '| Resultado | Preguntas |', '| --- | ---: |');
    [...porResultado.entries()].sort((a, b) => b[1].length - a[1].length)
        .forEach(([resultado, lista]) => lineas.push(`| ${celda(textoDe(resultado))} (\`${celda(resultado)}\`) | ${lista.length} |`));

    const datos = datosConsultados(produccion);
    if (datos.length) {
        lineas.push('', '## Qué datos se consultaron', '', '| Dato o herramienta | Preguntas |', '| --- | ---: |');
        datos.slice(0, MAX_DATOS).forEach(([dato, n]) => lineas.push(`| ${codigo(celda(dato))} | ${n} |`));
        if (datos.length > MAX_DATOS) lineas.push('', `Y ${datos.length - MAX_DATOS} más.`);
    }

    const modelos = new Map();
    produccion.filter((e) => e.modelo).forEach((e) => {
        const actual = modelos.get(e.modelo) || { total: 0, tiempos: [] };
        actual.total += 1;
        if (Number.isFinite(e.duracion_ms)) actual.tiempos.push(e.duracion_ms);
        modelos.set(e.modelo, actual);
    });
    if (modelos.size) {
        lineas.push('', '## Modelos', '', '| Modelo | Preguntas | Mediana |', '| --- | ---: | ---: |');
        [...modelos.entries()].sort((a, b) => b[1].total - a[1].total)
            .forEach(([modelo, { total, tiempos: t }]) => lineas.push(`| ${celda(modelo)} | ${total} | ${t.length ? segundos(mediana(t)) : ''} |`));
    }

    // Cada llamada a un modelo: cuántas sirvieron y cuánto tardaron. Dice qué modelo conviene sacar o subir en la lista.
    const porModelo = new Map();
    conIntentos.flatMap((e) => e.intentos).forEach((i) => porModelo.set(i.modelo, [...(porModelo.get(i.modelo) || []), i]));
    if (porModelo.size) {
        lineas.push('', '## Llamadas por modelo', '', '| Modelo | Llamadas | Sirvieron | Sin cupo | Mediana |', '| --- | ---: | ---: | ---: | ---: |');
        [...porModelo.entries()].sort((a, b) => b[1].length - a[1].length).forEach(([modelo, lista]) => {
            const buenas = lista.filter((i) => i.estado === 'ok');
            lineas.push(`| ${celda(modelo)} | ${lista.length} | ${buenas.length} | ${lista.filter((i) => i.estado === '429').length} | ${buenas.length ? segundos(mediana(buenas.map((i) => i.ms))) : ''} |`);
        });
    }

    if (fallas.length) {
        lineas.push('', '## Fallas por causa', '');
        const causas = [...porResultado.entries()].filter(([resultado]) => tipoDe(resultado) === 'falla')
            .sort((a, b) => b[1].length - a[1].length);
        causas.forEach(([resultado, lista]) => {
            lineas.push(`### ${textoDe(resultado)} (${lista.length})`, '');
            const errores = new Map();
            lista.filter((e) => e.error).forEach((e) => {
                const clave = `${e.error.tipo}: ${e.error.mensaje}`;
                errores.set(clave, (errores.get(clave) || 0) + 1);
            });
            [...errores.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)
                .forEach(([texto, n]) => lineas.push(`- Error ${codigo(texto)} (${n})`));
            lista.slice(-EJEMPLOS_POR_CAUSA).forEach((e) => {
                const detalle = [e.fecha, Number.isFinite(e.duracion_ms) ? segundos(e.duracion_ms) : null, e.modelo,
                    e.consultas?.length ? `${e.consultas.length} consultas` : null].filter(Boolean).join(' · ');
                const pregunta = conPreguntas ? `: ${codigo(limpiarPregunta(e.pregunta))}` : '';
                lineas.push(`- Ejemplo (${detalle})${pregunta}`);
            });
            lineas.push('');
        });
    } else {
        lineas.push('', 'Sin fallas esta semana.');
    }

    if (conPreguntas && fallas.length) {
        if (lineas[lineas.length - 1] !== '') lineas.push('');
        lineas.push('_Las preguntas van recortadas a 200 caracteres y sin lo que parezca correo, teléfono o RUT. Sin recortar, siguen en el registro de Redis hasta 30 días._');
    }
    return { titulo, cuerpo: `${lineas.join('\n').trimEnd()}\n` };
};
