// Datos de la sección Comercio exterior (funciones puras, con pruebas en comercioView.test.js). Las sumas de 12 meses,
// las variaciones y los pesos vienen calculados de gold: aquí solo se arman la vista y los textos.
import { MONTHS_LONG, MONTHS_SHORT } from '../../shared/utils/dates';
import { formatNumber } from '../../shared/utils/format';

const NOMBRE_RAIZ = { exportaciones: 'Exportaciones', importaciones: 'Importaciones' };

// '2026-11' -> { corto: 'nov 2026', largo: 'noviembre de 2026' }
export const nombreMes = (periodo) => {
    const [anio, mes] = periodo.split('-');
    return { corto: `${MONTHS_SHORT[mes - 1]} ${anio}`, largo: `${MONTHS_LONG[mes - 1]} de ${anio}` };
};

// Árbol de cada grupo con los números del último mes: [{ id, label, depth, suma, variacion, share, children }].
export const arbolConDatos = (resumen) => Object.entries(NOMBRE_RAIZ).flatMap(([grupo, nombre]) => {
    const conDatos = (nodo, depth) => {
        const dato = resumen.stats[nodo.id] || {};
        return {
            id: nodo.id,
            label: depth === 0 ? nombre : nodo.label,
            depth,
            suma: dato.sum_12m ?? null,
            variacion: dato.var_12m_sum ?? null,
            share: dato.share_total ?? null,
            children: (nodo.children || []).map((hijo) => conDatos(hijo, depth + 1))
        };
    };
    // El total FOB de las importaciones viene como otra raíz, sin partes: se usa solo para la balanza.
    return (resumen.tree[grupo] || []).filter((raiz) => raiz.children?.length).map((raiz) => conDatos(raiz, 0));
});

export const buscarNodo = (nodos, id) => {
    for (const nodo of nodos) {
        const hallado = nodo.id === id ? nodo : buscarNodo(nodo.children, id);
        if (hallado) return hallado;
    }
    return null;
};

// Valores mensuales desde `inicio` ('2003-01') -> [{ date, ...claves }]. columnas: { clave: [valores] }. Se quitan los
// meses del comienzo y del final en que ninguna columna tiene dato; un hueco al medio se mantiene.
export const filasMensuales = (inicio, columnas) => {
    const [anio, mes] = inicio.split('-').map(Number);
    const claves = Object.keys(columnas);
    const largo = Math.max(0, ...claves.map((clave) => columnas[clave]?.length || 0));
    const filas = Array.from({ length: largo }, (_, i) => {
        const n = mes - 1 + i;
        const fila = { date: `${anio + Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}-01` };
        claves.forEach((clave) => {
            fila[clave] = columnas[clave]?.[i] ?? null;
        });
        return fila;
    });
    const conDato = (fila) => claves.some((clave) => fila[clave] !== null);
    const primera = filas.findIndex(conDato);
    return primera < 0 ? [] : filas.slice(primera, filas.findLastIndex(conDato) + 1);
};

// Millones de dólares en la unidad más legible.
export const formatDolares = (millones) => {
    if (!Number.isFinite(millones)) return '--';
    const signo = millones < 0 ? '−' : '';
    const monto = Math.abs(millones);
    return monto >= 1e3 ? `${signo}US$ ${formatNumber(monto / 1e3, 1)} mil millones` : `${signo}US$ ${formatNumber(monto, 0)} millones`;
};

// Para la tabla: siempre en millones, así se comparan las filas a simple vista.
export const formatMillones = (millones) => (Number.isFinite(millones) ? formatNumber(millones, 0) : '--');
