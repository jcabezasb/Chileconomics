import { decodificarHash } from '../../shared/utils/hash.js';

// Secciones de la página Datos, en el orden del recorrido. El id va en la URL (/datos#proyecciones); `detalle` dice
// qué trae, en la barra de navegación.
export const DATOS_SECTIONS = [
    { id: 'indicadores', label: 'Indicadores', detalle: 'inflación, dólar, empleo' },
    { id: 'mercados', label: 'Tasas y mercados', detalle: 'bonos, monedas, cobre' },
    { id: 'proyecciones', label: 'Proyecciones', detalle: 'IPoM, FMI, encuestas' },
    { id: 'regiones', label: 'Regiones', detalle: 'PIB, desempleo, población' },
    { id: 'ied', label: 'Inversión extranjera', detalle: 'por país y sector' },
    { id: 'pib', label: 'PIB', detalle: 'de qué se compone' },
    { id: 'comercio', label: 'Comercio exterior', detalle: 'exportaciones, importaciones' },
    { id: 'fiscal', label: 'Finanzas públicas', detalle: 'ingresos y gastos' },
    { id: 'fuentes', label: 'Fuentes', detalle: 'de dónde sale cada dato' },
    { id: 'biblioteca', label: 'Biblioteca', detalle: 'IPoM y otros informes' },
    { id: 'lago', label: 'Lago de datos', detalle: 'todas las tablas' }
];

export const DEFAULT_SECTION = DATOS_SECTIONS[0].id;

// '#proyecciones' -> 'proyecciones'; vacío o desconocido (por ejemplo la ficha '#ipc') -> la primera sección. Después de
// una barra va lo que se abre dentro de la sección ('#lago/silver/bcch/dolar' -> 'lago').
export const sectionFromHash = (hash) => {
    const id = decodificarHash(hash).replace(/^#/, '').split('/')[0].toLowerCase();
    return DATOS_SECTIONS.some((section) => section.id === id) ? id : DEFAULT_SECTION;
};
