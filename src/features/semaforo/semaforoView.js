// Semáforo de la economía para la portada. El color, el valor y el plazo para dar un dato por atrasado
// vienen de gold (python/semaforo.py, con las reglas de config/semaforo.yaml); aquí solo se les da formato
// y se compara la fecha del dato con hoy, como en Fuentes.
import { MONTHS_SHORT } from '../../shared/utils/dates';
import { formatNumber } from '../../shared/utils/format';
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

const UN_DECIMAL = { minimumFractionDigits: 1, maximumFractionDigits: 1 };

// 4.83 '%' -> '4,8%'; 1.53 'puntos porcentuales' -> '+1,5 pp' (un cambio, por eso con signo).
export const formatearValor = (valor, unidad) => {
    if (typeof valor !== 'number' || !Number.isFinite(valor)) return null;
    const numero = formatNumber(valor, UN_DECIMAL);
    if (unidad === '%') return `${numero}%`;
    if (unidad === 'puntos porcentuales') return `${valor > 0 ? '+' : ''}${numero} pp`;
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

const prepararItem = (item, hoy) => {
    const valor = formatearValor(item.valor, item.unidad);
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
        fundamento: item.fundamento || '',
        enlace: DESTINOS.has(item.ficha) ? `/datos#${item.ficha}` : null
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
