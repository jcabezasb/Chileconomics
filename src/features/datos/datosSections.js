// Secciones de la página Datos, en el orden del recorrido. El id va en la URL (/datos#proyecciones); `corto` es el
// nombre en la barra de navegación.
export const DATOS_SECTIONS = [
    { id: 'indicadores', label: 'Indicadores', corto: 'Indicadores' },
    { id: 'mercados', label: 'Tasas y mercados', corto: 'Mercados' },
    { id: 'proyecciones', label: 'Proyecciones', corto: 'Proyecciones' },
    { id: 'regiones', label: 'Regiones', corto: 'Regiones' },
    { id: 'ied', label: 'Inversión extranjera', corto: 'Inversión' },
    { id: 'pib', label: 'PIB', corto: 'PIB' },
    { id: 'fiscal', label: 'Finanzas públicas', corto: 'Fiscal' },
    { id: 'fuentes', label: 'Fuentes', corto: 'Fuentes' },
    { id: 'biblioteca', label: 'Biblioteca', corto: 'Biblioteca' },
    { id: 'lago', label: 'Lago de datos', corto: 'Lago' }
];

export const DEFAULT_SECTION = DATOS_SECTIONS[0].id;

// '#proyecciones' -> 'proyecciones'; vacío o desconocido (por ejemplo la ficha '#ipc') -> la primera sección. Después de
// una barra va lo que se abre dentro de la sección ('#lago/silver/bcch/dolar' -> 'lago').
export const sectionFromHash = (hash) => {
    const id = decodeURIComponent(String(hash || '').replace(/^#/, '')).split('/')[0].toLowerCase();
    return DATOS_SECTIONS.some((section) => section.id === id) ? id : DEFAULT_SECTION;
};
