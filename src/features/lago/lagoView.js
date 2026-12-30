// Catálogo y versiones de la sección Lago de datos, desde lago.json y lago_versiones.json (los escribe
// python/publicar_lago.py). Funciones puras.
import { MONTHS_SHORT } from '../../shared/utils/dates';
import { formatNumber } from '../../shared/utils/format';
import { decodificarHash } from '../../shared/utils/hash';

export const CAPAS = [
    { id: 'bronze', label: 'Bronze', titulo: 'Copia exacta', texto: 'Lo que entrega cada fuente, sin tocar: Excel, CSV, JSON o XML.' },
    { id: 'silver', label: 'Silver', titulo: 'Datos limpios', texto: 'Los mismos datos, ordenados y validados: una tabla por serie.' },
    { id: 'gold', label: 'Gold', titulo: 'Lo que muestra el sitio', texto: 'Los cálculos (inflación, variaciones, % del PIB) y lo que leen los gráficos.' }
];

export const FRECUENCIAS = { D: 'Diaria', M: 'Mensual', T: 'Trimestral', A: 'Anual' };

const PREFIJO_GOLD = 'public/data/gold/';

// '2026-12-06' -> '6 dic 2026'
export const fechaLarga = (fecha) => {
    const [anio, mes, dia] = String(fecha || '').split('-').map(Number);
    return anio && mes && dia ? `${dia} ${MONTHS_SHORT[mes - 1]} ${anio}` : '';
};

export const formatoDe = (archivo) => archivo.split('.').pop().toLowerCase();

export const tamano = (bytes) => {
    if (bytes >= 1e6) return `${formatNumber(bytes / 1e6)} MB`;
    return `${formatNumber(Math.max(1, bytes / 1e3), 0)} KB`;
};

// Un patrón con * como comodín, igual que en config/lago.yaml ('silver/bcch/*').
// Cada patrón se compara con todas las tablas: su expresión se arma una sola vez.
const expresiones = new Map();
const calza = (id, patron) => {
    if (!expresiones.has(patron)) {
        const partes = patron.split('*').map((parte) => parte.replace(/[.+?^${}()|[\]\\]/g, '\\$&'));
        expresiones.set(patron, new RegExp(`^${partes.join('.*')}$`));
    }
    return expresiones.get(patron).test(id);
};
export const coincide = (id, patrones = []) => (
    !patrones.some((patron) => patron.startsWith('!') && calza(id, patron.slice(1)))
    && patrones.some((patron) => !patron.startsWith('!') && calza(id, patron))
);

const sinTildes = (texto) => String(texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Tablas de una capa que cumplen los filtros, por fuente y nombre. Cada palabra buscada debe aparecer en el
// nombre, la descripción, el código de la fuente o la ruta del archivo.
export const filtrarTablas = (tablas, { capa, fuente = '', busqueda = '' }) => {
    const palabras = sinTildes(busqueda).split(/\s+/).filter(Boolean);
    return tablas
        .filter((tabla) => tabla.capa === capa && (!fuente || tabla.fuentes?.includes(fuente)))
        .filter((tabla) => {
            const texto = sinTildes([tabla.nombre, tabla.descripcion, tabla.codigo, tabla.archivo].join(' '));
            return palabras.every((palabra) => texto.includes(palabra));
        })
        .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true }));
};

export const resumenCapas = (tablas) => CAPAS.map((capa) => {
    const suyas = tablas.filter((tabla) => tabla.capa === capa.id);
    return { ...capa, cantidad: suyas.length, bytes: suyas.reduce((suma, tabla) => suma + tabla.bytes, 0) };
});

// Dirección de un archivo que no tiene commit en el índice. Gold está en el mismo sitio; bronze y silver, en GitHub.
export const urlVigente = (archivo, repositorio) => (
    archivo.startsWith(PREFIJO_GOLD)
        ? `/data/gold/${archivo.slice(PREFIJO_GOLD.length)}`
        : `${repositorio.archivos}/${repositorio.rama}/${archivo}`
);

// Versiones de una tabla, de la más nueva a la más antigua: [{ fecha, archivo, ref, url }]. Hay una por cada
// día en que cambió, tal como estaba al terminar ese día. `ref` es el commit de ese día, así la dirección
// siempre entrega los mismos datos; un día sin commit (índice hecho en un PC) se lee de la rama. Si después de una
// versión la tabla se retiró, `retirada` es el día en que dejó de estar.
export const versionesDe = (tabla, versiones, repositorio) => {
    if (tabla.copias) { // los Excel de bronze: un archivo por versión (el último, si hubo dos en un día)
        const porDia = new Map(tabla.copias);
        return [...porDia].reverse().map(([fecha, archivo]) => ({
            fecha, archivo, ref: repositorio.rama, url: urlVigente(archivo, repositorio)
        }));
    }
    const { archivo } = tabla;
    const cambios = versiones?.cambios?.[archivo] || [];
    const retiros = versiones?.retiros?.[archivo] || [];
    return cambios.map((indice, i) => {
        const [fecha, commit] = versiones.dias[indice];
        const retiro = retiros.find((dia) => dia > indice && !(cambios[i + 1] < dia));
        return {
            fecha,
            archivo,
            ref: commit || repositorio.rama,
            url: commit ? `${repositorio.archivos}/${commit}/${archivo}` : urlVigente(archivo, repositorio),
            ...(retiro === undefined ? {} : { retirada: versiones.dias[retiro][0] })
        };
    }).reverse();
};

// Posición de la versión vigente en una fecha (sin fecha, la última); -1 si ese día la tabla no existía.
export const posicionEn = (suyas, fecha) => {
    if (!fecha) return suyas.length ? 0 : -1;
    const posicion = suyas.findIndex((version) => version.fecha <= fecha);
    return suyas[posicion]?.retirada <= fecha ? -1 : posicion;
};

// Texto de una celda. Los números de las columnas de valores se escriben con coma y puntos de miles; los de las
// columnas que identifican la fila (un año, un decil) van tal cual: 2026, no 2.026.
export const textoDe = (valor, esClave) => {
    if (valor === null || valor === undefined) return '';
    if (typeof valor === 'boolean') return valor ? 'sí' : 'no';
    if (typeof valor === 'number' && !esClave) return formatNumber(valor, { minimumFractionDigits: 0, maximumFractionDigits: 10 });
    return String(valor);
};

// Filas que contienen el texto buscado, como se ve en la tabla (3,4) o como está en el archivo (3.4).
// true y false, solo completos: si no, buscar 's' traería las filas que muestran 'no' (false).
export const filtrarFilas = ({ columnas, filas, claves }, filtro) => {
    const buscado = filtro.trim().toLowerCase();
    if (!buscado) return filas;
    const esClave = columnas.map((columna) => claves.includes(columna));
    return filas.filter((fila) => fila.some((valor, i) => (
        textoDe(valor, esClave[i]).toLowerCase().includes(buscado)
        || (typeof valor === 'number' && String(valor).includes(buscado))
        || (typeof valor === 'boolean' && String(valor) === buscado)
    )));
};

// '#lago/silver/bcch/dolar@2026-12-15' -> { id: 'silver/bcch/dolar', fecha: '2026-12-15' }. Así cada tabla,
// y cada versión de una tabla, tiene un enlace que se puede compartir.
export const destinoDesdeHash = (hash) => {
    const texto = decodificarHash(hash).replace(/^#lago\/?/i, '');
    const [, id = '', fecha = ''] = texto.match(/^(.*?)(?:@(\d{4}-\d{2}-\d{2}))?$/) || [];
    return { id: hash && /^#lago\//i.test(hash) ? id : '', fecha };
};

// El tema abierto en '#lago/tema/inflacion' ('inflacion'); null si es una tabla.
export const temaDe = (id) => id.match(/^tema\/(.+)$/)?.[1] ?? null;

export const hashDe = (id = '', fecha = '') => `#lago${id ? `/${id}` : ''}${id && fecha ? `@${fecha}` : ''}`;

// 'silver/bcch/dolar' y '2026-12-15' -> 'dolar_silver_2026-12-15'
export const nombreDescarga = ({ id, capa }, fecha) => (
    [id.split('/').pop(), capa, fecha].filter(Boolean).join('_')
);
