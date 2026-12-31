// Título, descripción y dirección canónica de cada página, para buscadores y redes sociales.
// index.html trae el título y la descripción de la portada (y nada propio de una página: se entrega en
// todas las rutas); useDocumentMeta pone los de cada página, con su canónica, al cargar y al navegar.
// Las páginas de SITEMAP_PATHS deben estar también en public/sitemap.xml (lo revisa la prueba).
import { BLOG_POST_PATHS, SECTION_PATHS, normalizePath, paradaDe, resolveRoute } from './routes';

export const SITE_URL = 'https://chileconomics.cl';
const SITE_NAME = 'Chileconomics';

const DEFAULT_DESCRIPTION = 'Dashboard macroeconómico de Chile con datos oficiales del Banco Central: actividad, '
    + 'precios, tipo de cambio, empleo y análisis regional.';

const SECTION_META = {
    landing: { title: 'Chileconomics | Dashboard Macroeconómico', description: DEFAULT_DESCRIPTION },
    datos: {
        title: 'Datos de la economía chilena | Chileconomics',
        description: 'Indicadores, tasas y mercados, proyecciones, regiones, inversión extranjera, PIB y finanzas '
            + 'públicas de Chile, con datos del Banco Central, la DIPRES y el FMI.'
    },
    laboratorio: {
        title: 'Laboratorio de series de tiempo | Chileconomics',
        description: 'Aprende a mirar una serie, elegir un modelo ARIMA y revisar sus residuos con la inflación de Chile. '
            + 'Ejercicio académico, con cuadernos de Python.'
    },
    blog: {
        title: 'Blog de divulgación | Chileconomics',
        description: 'Artículos breves para explicar conceptos de economía con datos y gráficos interactivos.'
    },
    videos: { title: 'Videos | Chileconomics', description: DEFAULT_DESCRIPTION },
    contacto: { title: 'Contacto | Chileconomics', description: 'Cómo contactar a Chileconomics.' },
    desarrollo: {
        title: 'En desarrollo | Chileconomics',
        description: 'Secciones que se agregarán a Chileconomics.'
    }
};

const POST_META = {
    'el-precio-como-coordinador': {
        title: 'El precio como coordinador | Chileconomics',
        description: 'El precio resume información dispersa: escasez, costos y valoraciones. Es el número que permite '
            + 'que millones de decisiones descentralizadas se coordinen sin un plan central.'
    }
};

// Páginas con contenido propio que se ofrecen a los buscadores (videos y desarrollo aún no lo tienen).
export const SITEMAP_PATHS = [
    SECTION_PATHS.landing,
    SECTION_PATHS.datos,
    SECTION_PATHS.laboratorio,
    SECTION_PATHS.blog,
    ...Object.values(BLOG_POST_PATHS),
    SECTION_PATHS.contacto
];

// { title, description, url, indexable } de una dirección. Una dirección que no existe muestra la
// portada, pero se marca como no indexable para que no aparezca en los buscadores como copia de ella.
// Las secciones de Datos (/datos#pib) comparten dirección canónica y descripción, pero cada una lleva su nombre.
export const pageMeta = (pathname, hash = '') => {
    const path = normalizePath(pathname);
    const post = Object.entries(BLOG_POST_PATHS).find(([, postPath]) => postPath === path);
    const section = Object.entries(SECTION_PATHS).find(([, sectionPath]) => sectionPath === path);
    const meta = (post && POST_META[post[0]]) || (section && SECTION_META[section[0]]) || SECTION_META.landing;
    const { section: vista, parada } = resolveRoute(pathname, hash);
    const seccionDeDatos = vista === 'datos' && hash.split('/')[0] === `#${parada}` ? `${paradaDe(parada).nombre} | ${SITE_NAME}` : null;
    const known = Boolean(post || section);
    return {
        title: seccionDeDatos || meta.title,
        description: meta.description,
        url: `${SITE_URL}${known ? path : '/'}`,
        indexable: known,
        siteName: SITE_NAME
    };
};
