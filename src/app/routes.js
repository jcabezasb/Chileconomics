// Rutas del sitio. Vercel redirige todo a index.html (ver vercel.json) y la app elige la vista.

import { DATOS_SECTIONS, DEFAULT_SECTION, sectionFromHash } from '../features/datos/datosSections.js';

export const SECTION_PATHS = {
    landing: '/',
    datos: '/datos',
    blog: '/blog',
    videos: '/videos',
    contacto: '/contacto',
    desarrollo: '/desarrollo'
};

// Artículos del blog con página propia.
export const BLOG_POST_PATHS = {
    'el-precio-como-coordinador': '/blog/el-precio-como-coordinador'
};

export const normalizePath = (pathname) => (
    pathname && pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname || '/'
);

// Todas las páginas en el orden del recorrido (la barra de abajo). Las secciones de Datos son paradas como las demás.
export const PARADAS = [
    { id: 'inicio', nombre: 'Inicio', corto: 'Inicio', href: SECTION_PATHS.landing },
    ...DATOS_SECTIONS.map(({ id, label, corto }) => ({
        id, nombre: label, corto, href: `${SECTION_PATHS.datos}${id === DEFAULT_SECTION ? '' : `#${id}`}`
    })),
    { id: 'blog', nombre: 'Blog', corto: 'Blog', href: SECTION_PATHS.blog },
    { id: 'videos', nombre: 'Videos', corto: 'Videos', href: SECTION_PATHS.videos },
    { id: 'contacto', nombre: 'Contacto', corto: 'Contacto', href: SECTION_PATHS.contacto },
    { id: 'desarrollo', nombre: 'En desarrollo', corto: 'Próximo', href: SECTION_PATHS.desarrollo }
];

// Las del índice de la portada: todas menos la propia portada y el lago, que se abre desde la barra.
export const PARADAS_DE_PORTADA = PARADAS.filter(({ id }) => !['inicio', 'lago'].includes(id));

export const paradaDe = (id) => PARADAS.find((parada) => parada.id === id);

// '/datos#pib' -> { section: 'datos', parada: 'pib' }; '/blog/<slug>' -> { section: 'blogPost', parada: 'blog', slug };
// desconocida -> la portada.
export const resolveRoute = (pathname, hash = '') => {
    const path = normalizePath(pathname);
    const post = Object.entries(BLOG_POST_PATHS).find(([, postPath]) => postPath === path);
    if (post) return { section: 'blogPost', parada: 'blog', slug: post[0] };
    const [section] = Object.entries(SECTION_PATHS).find(([, sectionPath]) => sectionPath === path) || ['landing'];
    if (section === 'landing') return { section, parada: 'inicio' };
    return { section, parada: section === 'datos' ? sectionFromHash(hash) : section };
};
