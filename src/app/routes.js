// Rutas del sitio. Vercel redirige todo a index.html (ver vercel.json) y la app elige la vista.

import { DATOS_SECTIONS, DEFAULT_SECTION, sectionFromHash } from '../features/datos/datosSections.js';

export const SECTION_PATHS = {
    landing: '/',
    datos: '/datos',
    laboratorio: '/laboratorio',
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

// Todas las páginas en el orden del recorrido ("Sigue la línea"). Las secciones de Datos son paradas como las demás.
export const PARADAS = [
    { id: 'inicio', nombre: 'Inicio', href: SECTION_PATHS.landing },
    ...DATOS_SECTIONS.map(({ id, label, detalle }) => ({
        id, nombre: label, detalle, href: `${SECTION_PATHS.datos}${id === DEFAULT_SECTION ? '' : `#${id}`}`
    })),
    { id: 'laboratorio', nombre: 'Laboratorio', detalle: 'series de tiempo', href: SECTION_PATHS.laboratorio },
    { id: 'blog', nombre: 'Blog', detalle: 'artículos', href: SECTION_PATHS.blog },
    { id: 'videos', nombre: 'Videos', detalle: 'próximamente', href: SECTION_PATHS.videos },
    { id: 'contacto', nombre: 'Contacto', detalle: 'correo y redes', href: SECTION_PATHS.contacto },
    { id: 'desarrollo', nombre: 'En desarrollo', detalle: 'lo que viene', href: SECTION_PATHS.desarrollo }
];

// Grupos de la barra de abajo: qué páginas abre cada uno, en el orden del recorrido.
const RESPALDO = ['fuentes', 'biblioteca', 'lago'];
const MAS = ['laboratorio', 'blog', 'videos', 'contacto', 'desarrollo'];
export const GRUPOS = [
    { id: 'datos', nombre: 'Datos', paradas: PARADAS.slice(1).filter(({ id }) => ![...RESPALDO, ...MAS].includes(id)) },
    { id: 'respaldo', nombre: 'Respaldo', paradas: PARADAS.filter(({ id }) => RESPALDO.includes(id)) },
    { id: 'mas', nombre: 'Más', paradas: PARADAS.filter(({ id }) => MAS.includes(id)) }
];

// Las del índice de la portada: todas menos la propia portada, el lago y el laboratorio, que se abren desde la barra.
export const PARADAS_DE_PORTADA = PARADAS.filter(({ id }) => !['inicio', 'lago', 'laboratorio'].includes(id));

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
