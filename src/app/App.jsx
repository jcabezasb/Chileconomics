import { Suspense, lazy, useState } from 'react';
import { Analytics } from '@vercel/analytics/react';
import { SpeedInsights } from '@vercel/speed-insights/react';
import BlogSection from '../features/blog/BlogSection';
import { BLOG_POSTS } from '../features/blog/posts';
import ChatProvider from '../features/chat/ChatProvider';
import ContactSection from '../features/contact/ContactSection';
import { SECTION_COMPONENTS } from '../features/datos/sections';
import DevelopmentSection from '../features/development/DevelopmentSection';
import LimiteDeError from '../shared/components/LimiteDeError';
import PlaceholderSection from '../shared/components/PlaceholderSection';
import useDocumentMeta from './hooks/useDocumentMeta';
import useRoute from './hooks/useRoute';
import useSeriesDeLinea from './hooks/useSeriesDeLinea';
import useTheme from './hooks/useTheme';
import Portada from './Portada';
import Cielo from './linea/Cielo';
import Enlace from './linea/Enlace';
import Logo from './linea/Logo';
import Recorrido from './linea/Recorrido';
import { formatearCifra } from './linea/lineaView';
import { INDICADORES_PORTADA, SERIE_DE_PAGINA, conPuntos } from './linea/series';
import { PARADAS, paradaDe } from './routes';

// Los artículos se descargan solo cuando se visitan (y cada sección de Datos, en features/datos/sections.js). El
// laboratorio, también.
const LaboratorioSection = lazy(() => import('../features/laboratorio/LaboratorioSection'));
const BlogPostPriceCoordinator = lazy(() => import('../features/blog-posts/BlogPostPriceCoordinator'));

const VIDEO_ITEMS = [
    {
        title: 'Videos explicativos',
        badge: 'Próximamente',
        description: 'Series cortas y entrevistas para explicar datos con claridad.'
    }
];

// Secciones que se agregarán al sitio (página En desarrollo).
const DEVELOPMENT_ITEMS = [
    'Panorama macro-financiero',
    'Bolsa de EE.UU. y Chile',
    'Mercado laboral: dinámicas y proyecciones',
    'Desigualdad y pobreza',
    'Industria minera',
    'Panorama de otras industrias'
];

// Código abierto del sitio: el enlace verde de la barra de arriba.
const REPOSITORIO = 'https://github.com/jcabezasb/Chileconomics';

const PAGINAS = {
    laboratorio: () => <LaboratorioSection />,
    blog: (ir) => <BlogSection ir={ir} />,
    blogPost: (ir) => <BlogPostPriceCoordinator ir={ir} />,
    videos: () => <PlaceholderSection subtitle="Contenido audiovisual para explicar los datos con claridad y contexto." items={VIDEO_ITEMS} />,
    contacto: () => <ContactSection />,
    desarrollo: () => <DevelopmentSection items={DEVELOPMENT_ITEMS} />
};

function App() {
    const { route, ir } = useRoute();
    useDocumentMeta(route);
    const { theme, toggleTheme } = useTheme();
    const [indicador, setIndicador] = useState(INDICADORES_PORTADA[0]);

    const { section, parada } = route;
    const portada = section === 'landing';
    const posicion = PARADAS.findIndex(({ id }) => id === parada);
    const siguiente = PARADAS[(posicion + 1) % PARADAS.length];
    const Seccion = SECTION_COMPONENTS[parada];
    const articulo = BLOG_POSTS.find(({ slug }) => slug === route.slug);
    const titulo = portada ? indicador.nombre : articulo?.title || PARADAS[posicion].nombre;
    const pagina = section === 'blogPost' ? route.slug : parada;
    const datos = useSeriesDeLinea(pagina);

    // "Ver en el sitio" del asistente: abre la ficha del indicador (/datos#ipc) o, si la serie no tiene
    // ficha, la sección de Datos donde está (/datos#mercados).
    const verEnSitio = ({ seccion, indicador: ficha } = {}) => {
        ir(ficha ? `/datos#${ficha}` : paradaDe(seccion)?.href || '/datos');
    };

    return (
        <ChatProvider onVerEnSitio={verEnSitio}>
            <header className="barra">
                {portada
                    ? <span className="marca"><Logo /></span>
                    : <Enlace href="/" ir={ir} className="marca"><Logo />Chileconomics</Enlace>}
                <span className="barra-lema">Economía. Datos.</span>
                <a className="barra-codigo" href={REPOSITORIO} target="_blank" rel="noreferrer" aria-label="Código del sitio en GitHub">
                    <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                        <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
                    </svg>
                    <span>GitHub</span>
                </a>
                <button type="button" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}>
                    {theme === 'dark' ? 'Claro' : 'Oscuro'}
                </button>
            </header>

            <main>
                <Cielo
                    titulo={titulo}
                    serie={conPuntos(portada ? indicador : SERIE_DE_PAGINA[parada], datos)}
                    portada={portada}
                    theme={theme}
                >
                    {portada ? (
                        <ul className="cielo-indicadores" aria-label="Elegir indicador">
                            {INDICADORES_PORTADA.map((opcion) => {
                                const ultimo = conPuntos(opcion, datos).puntos.at(-1);
                                return (
                                    <li key={opcion.id}>
                                        <button type="button" aria-pressed={opcion === indicador} onClick={() => setIndicador(opcion)}>
                                            <span>{opcion.nombre}</span>
                                            <span>{ultimo ? formatearCifra(opcion, ultimo.value) : '—'}</span>
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    ) : null}
                </Cielo>
                <div className="pagina" key={pagina}>
                    <LimiteDeError>
                        <Suspense fallback={null}>
                            {portada ? <Portada datos={datos} ir={ir} /> : null}
                            {section === 'datos' ? <Seccion ir={ir} /> : null}
                            {PAGINAS[section]?.(ir)}
                        </Suspense>
                    </LimiteDeError>
                </div>
            </main>

            {portada ? null : (
                <Enlace href={siguiente.href} ir={ir} className="sigue">
                    <span>Sigue la línea</span>
                    <b>{siguiente.nombre}</b>
                </Enlace>
            )}
            <Recorrido parada={parada} ir={ir} />
            <Analytics />
            <SpeedInsights />
        </ChatProvider>
    );
}

export default App;
