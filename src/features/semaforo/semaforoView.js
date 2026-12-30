// Semáforo de la economía para la portada. El color, el valor y el plazo para dar un dato por atrasado
// vienen de gold (python/semaforo.py, con las reglas de config/semaforo.yaml); aquí solo se les da formato
// y se compara la fecha del dato con hoy, como en Fuentes.
import { MONTHS_SHORT } from '../../shared/utils/dates';
import { formatNumber, formatSigned } from '../../shared/utils/format';
import { DATOS_SECTIONS } from '../datos/datosSections';
import { daysSince } from '../fuentes/sourcesView';
import { FICHAS_INDICADORES } from '../overview/useIndicadorEnUrl';

// Cómo se lee cada color. "sin_datos" es el estado vacío: nunca se muestra un color sin dato.
export const ESTADOS = {
    verde: 'Bien',
    amarillo: 'En observación',
    rojo: 'Mal',
    sin_datos: 'Sin datos'
};

// Destinos de "Ver en Datos": la ficha de un indicador (/datos#ipc) o una sección (/datos#fiscal).
const DESTINOS = new Set([...FICHAS_INDICADORES, ...DATOS_SECTIONS.map((seccion) => seccion.id)]);

// 4.83 '%' -> '4,8%'; 1.53 'puntos porcentuales' -> '+1,5 pp' (un cambio, por eso con signo). Un decimal,
// salvo que gold pida más para que el número no contradiga su color (4,03% es amarillo; "4,0%" sería verde).
export const formatearValor = (valor, unidad, decimales = 1) => {
    if (typeof valor !== 'number' || !Number.isFinite(valor)) return null;
    const cuantos = Number.isInteger(decimales) && decimales > 1 ? decimales : 1;
    const numero = formatNumber(valor, { minimumFractionDigits: cuantos, maximumFractionDigits: cuantos });
    if (unidad === '%') return `${numero}%`;
    if (unidad === 'puntos porcentuales') return `${formatSigned(valor, cuantos)} pp`;
    return unidad ? `${numero} ${unidad}` : numero;
};

// Fecha del dato según su frecuencia: '16 dic 2026', 'nov 2026', 'T3 2026' o '2025'.
export const formatearPeriodo = (fecha, frecuencia) => {
    const [anio, mes, dia] = String(fecha || '').split('-').map(Number);
    if (!anio || !mes) return '';
    if (frecuencia === 'A') return String(anio);
    if (frecuencia === 'T') return `T${Math.ceil(mes / 3)} ${anio}`;
    const mesCorto = MONTHS_SHORT[mes - 1];
    return frecuencia === 'D' && dia ? `${dia} ${mesCorto} ${anio}` : `${mesCorto} ${anio}`;
};

// Atrasado si el dato tiene más días que el plazo de gold (los de config/calidad.yaml).
const estaAtrasado = (fecha, maximoDias, hoy) => {
    if (!Number.isFinite(maximoDias)) return false;
    const dias = daysSince(fecha, hoy);
    return dias !== null && dias > maximoDias;
};

// --- Historia ------------------------------------------------------------------------------------------

const MESES_POR_PERIODO = { A: 12, T: 3 };
// Las series diarias tienen historia mensual (gold toma el último dato de cada mes).
const frecuenciaDeHistoria = (frecuencia) => (frecuencia === 'D' ? 'M' : frecuencia);
const COLORES_HISTORIA = new Set(['verde', 'amarillo', 'rojo']);
const mesDe = (fecha) => Number(fecha.slice(0, 4)) * 12 + Number(fecha.slice(5, 7)) - 1;
const esFecha = (fecha) => typeof fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(fecha);
const mayuscula = (texto) => texto.charAt(0).toUpperCase() + texto.slice(1);

// { desde: '2026-08-01', anterior: 'amarillo' } -> 'Rojo desde ago 2026 · antes amarillo'. Sin cambio dentro
// de la historia guardada: 'Verde desde al menos dic 2016'.
export const formatearCambio = (cambio, color, frecuencia) => {
    if (!cambio || !esFecha(cambio.desde) || !COLORES_HISTORIA.has(color)) return '';
    const desde = formatearPeriodo(cambio.desde, frecuenciaDeHistoria(frecuencia));
    if (!COLORES_HISTORIA.has(cambio.anterior)) return `${mayuscula(color)} desde al menos ${desde}`;
    return `${mayuscula(color)} desde ${desde} · antes ${cambio.anterior}`;
};

// Historia de gold -> posiciones en la franja, contadas en meses desde el primer período:
// { meses, puntos: [{ fecha, periodo, valor, color, estado, inicio, largo }], tramos, anios }.
// Un tramo junta períodos seguidos del mismo color (un hueco sin dato lo corta). null si no hay historia.
export const prepararHistoria = (historia, frecuencia, unidad) => {
    const frecuenciaHistoria = frecuenciaDeHistoria(frecuencia);
    const largo = MESES_POR_PERIODO[frecuenciaHistoria] || 1;
    const validos = (Array.isArray(historia) ? historia : [])
        .filter((punto) => esFecha(punto?.fecha) && COLORES_HISTORIA.has(punto.color));
    if (!validos.length) return null;

    const primero = mesDe(validos[0].fecha);
    const puntos = validos.map((punto) => ({
        fecha: punto.fecha,
        periodo: formatearPeriodo(punto.fecha, frecuenciaHistoria),
        valor: formatearValor(punto.valor, unidad, punto.decimales),
        color: punto.color,
        estado: ESTADOS[punto.color],
        inicio: mesDe(punto.fecha) - primero,
        largo
    }));

    const tramos = [];
    for (const punto of puntos) {
        const ultimo = tramos[tramos.length - 1];
        if (ultimo && ultimo.color === punto.color && ultimo.inicio + ultimo.largo === punto.inicio) {
            ultimo.largo += punto.largo;
            ultimo.hasta = punto.periodo;
        } else {
            tramos.push({ color: punto.color, estado: punto.estado, inicio: punto.inicio, largo: punto.largo,
                desde: punto.periodo, hasta: punto.periodo });
        }
    }

    const fin = puntos[puntos.length - 1];
    const meses = fin.inicio + fin.largo;
    const primerAnio = Number(validos[0].fecha.slice(0, 4));
    const anios = [];
    for (let anio = primerAnio + 1; anio * 12 - primero < meses; anio += 1) {
        anios.push({ anio, inicio: anio * 12 - primero });
    }
    if (validos[0].fecha.slice(5, 7) === '01') anios.unshift({ anio: primerAnio, inicio: 0 });
    return { meses, puntos, tramos, anios };
};

const COLORES = ['verde', 'amarillo', 'rojo'];

// Rangos de gold ({ verde, amarillo, rojo }, en texto con sus números) -> lista en orden, con el color de
// hoy marcado. Si falta alguno, null: mejor no mostrar una regla a medias.
const prepararRangos = (rangos, colorActual) => {
    if (!rangos || !COLORES.every((color) => typeof rangos[color] === 'string' && rangos[color])) return null;
    return COLORES.map((color) => ({ color, estado: ESTADOS[color], texto: rangos[color], actual: color === colorActual }));
};

const prepararItem = (item, hoy) => {
    const valor = formatearValor(item.valor, item.unidad, item.decimales);
    const color = valor !== null && ESTADOS[item.color] && item.color !== 'sin_datos' ? item.color : 'sin_datos';
    return {
        id: item.id,
        nombre: item.nombre,
        color,
        estado: ESTADOS[color],
        valor: color === 'sin_datos' ? null : valor,
        periodo: color === 'sin_datos' ? '' : formatearPeriodo(item.fecha, item.frecuencia),
        medida: item.medida || '',
        resumen: item.resumen || '',
        atrasado: color !== 'sin_datos' && estaAtrasado(item.fecha, item.maximo_dias, hoy),
        regla: item.regla || '',
        rangos: prepararRangos(item.rangos, color),
        fundamento: item.fundamento || '',
        enlace: DESTINOS.has(item.ficha) ? `/datos#${item.ficha}` : null,
        cambio: color === 'sin_datos' ? '' : formatearCambio(item.cambio, color, item.frecuencia),
        historia: prepararHistoria(item.historia, item.frecuencia, item.unidad)
    };
};

// semaforo.json -> { nota, items } listo para mostrar, o null si el archivo no sirve (la portada
// muestra entonces su estado vacío).
export const prepararSemaforo = (payload, hoy = new Date()) => {
    const items = payload?.items;
    if (!Array.isArray(items) || !items.length) return null;
    if (!items.every((item) => item && typeof item.id === 'string' && typeof item.nombre === 'string')) return null;
    return { nota: typeof payload.nota === 'string' ? payload.nota : '', items: items.map((item) => prepararItem(item, hoy)) };
};
