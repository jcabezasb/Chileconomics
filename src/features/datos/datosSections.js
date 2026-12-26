import { Activity, BookOpen, ChartPie, Database, Globe, Landmark, LayoutDashboard, Map as MapIcon, TrendingUp } from 'lucide-react';

// Secciones de la página Datos, en el orden del menú. El id va en la URL (/datos#proyecciones).
export const DATOS_SECTIONS = [
    { id: 'indicadores', label: 'Indicadores', icon: LayoutDashboard },
    { id: 'mercados', label: 'Tasas y mercados', icon: Activity },
    { id: 'proyecciones', label: 'Proyecciones', icon: TrendingUp },
    { id: 'regiones', label: 'Regiones', icon: MapIcon },
    { id: 'ied', label: 'Inversión extranjera', icon: Globe },
    { id: 'pib', label: 'PIB', icon: ChartPie },
    { id: 'fiscal', label: 'Finanzas públicas', icon: Landmark },
    { id: 'fuentes', label: 'Fuentes', icon: BookOpen },
    { id: 'lago', label: 'Lago de datos', icon: Database }
];

export const DEFAULT_SECTION = DATOS_SECTIONS[0].id;

// '#proyecciones' -> 'proyecciones'; vacío o desconocido -> la primera sección. Después de una barra va lo
// que se abre dentro de la sección ('#lago/silver/bcch/dolar' -> 'lago').
export const sectionFromHash = (hash) => {
    const id = decodeURIComponent(String(hash || '').replace(/^#/, '')).split('/')[0].toLowerCase();
    return DATOS_SECTIONS.some((section) => section.id === id) ? id : DEFAULT_SECTION;
};
