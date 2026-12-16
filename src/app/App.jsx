import { Suspense, lazy, useEffect, useState } from 'react';
import { Analytics } from '@vercel/analytics/react';
import { SpeedInsights } from '@vercel/speed-insights/react';
import HeroHeader from './shell/HeroHeader';
import LandingRibbons from './shell/LandingRibbons';
import TopNav from './shell/TopNav';
import useDocumentMeta from './hooks/useDocumentMeta';
import useRoute from './hooks/useRoute';
import useTheme from './hooks/useTheme';
import useRevealOnScroll from './hooks/useRevealOnScroll';
import PlaceholderSection from '../shared/components/PlaceholderSection';
import ContactSection from '../features/contact/ContactSection';
import DevelopmentSection from '../features/development/DevelopmentSection';
import BlogSection from '../features/blog/BlogSection';
import ChatProvider from '../features/chat/ChatProvider';
import PanelAsistente from '../features/chat/PanelAsistente';
import BarraPregunta from '../features/chat/BarraPregunta';
import SemaforoPortada from '../features/semaforo/SemaforoPortada';

// Las vistas pesadas (gráficos, mapa, artículos) se descargan solo cuando se visitan.
const DatosPage = lazy(() => import('../features/datos/DatosPage'));
const BlogPostPriceCoordinator = lazy(() => import('../features/blog-posts/BlogPostPriceCoordinator'));

const VIDEO_ITEMS = [
    {
        title: 'Videos explicativos',
        badge: 'PRÓXIMAMENTE',
        description: 'Series cortas y entrevistas para explicar datos con claridad.'
    }
];

// Secciones que se agregarán al sitio (página En desarrollo). done: true las marca como listas.
const DEVELOPMENT_ITEMS = [
    { id: 'macro-financiero', label: 'Panorama macro-financiero', done: false },
    { id: 'bolsa', label: 'Bolsa de EE.UU. y Chile', done: false },
    { id: 'mercado-laboral', label: 'Mercado laboral: dinámicas y proyecciones', done: false },
    { id: 'desigualdad', label: 'Desigualdad y pobreza', done: false },
    { id: 'mineria', label: 'Industria minera', done: false },
    { id: 'industrias', label: 'Panorama de otras industrias', done: false }
];

const useHasScrolled = () => {
    const [hasScrolled, setHasScrolled] = useState(false);
    useEffect(() => {
        const handleScroll = () => setHasScrolled(window.scrollY > 20);
        handleScroll();
        window.addEventListener('scroll', handleScroll, { passive: true });
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);
    return hasScrolled;
};

const Tracking = () => (
    <>
        <Analytics />
        <SpeedInsights />
    </>
);

function App() {
    const { route, navigate } = useRoute();
    useDocumentMeta(route);
    const { theme, toggleTheme } = useTheme();
    const hasScrolled = useHasScrolled();
    const section = route.section;
    const registerLandingReveal = useRevealOnScroll(0.2, section === 'landing');

    // Los artículos tienen diseño propio, sin la navegación del sitio.
    if (section === 'blogPost') {
        return (
            <>
                <Suspense fallback={null}>
                    <BlogPostPriceCoordinator />
                </Suspense>
                <Tracking />
            </>
        );
    }

    // Abre Datos en una ficha (/datos#ipc) o una sección (/datos#mercados) sin recargar la página.
    const irADatos = (enlace = '/datos') => {
        window.history.pushState({}, '', enlace);
        navigate('datos');
        window.dispatchEvent(new HashChangeEvent('hashchange'));
    };

    // "Ver en el sitio" del asistente: abre la ficha del indicador (/datos#ipc) o, si la serie no tiene
    // ficha, la sección de Datos donde está (/datos#mercados).
    const verEnSitio = ({ seccion, indicador } = {}) => {
        const destino = indicador || (seccion && seccion !== 'indicadores' ? seccion : '');
        irADatos(destino ? `/datos#${destino}` : '/datos');
    };

    return (
        <ChatProvider>
        <div className={`container ${hasScrolled ? 'has-scrolled' : 'intro-only'} ${section === 'landing' ? 'is-landing' : ''}`}>
            <TopNav
                theme={theme}
                onToggleTheme={toggleTheme}
                activeSection={section}
                onSelectSection={navigate}
                isVisible={section !== 'landing'}
            />

            {section === 'landing' ? (
                <>
                    <HeroHeader>
                        <BarraPregunta />
                    </HeroHeader>
                    <LandingRibbons
                        activeSection={section}
                        onSelectSection={navigate}
                        sectionRef={registerLandingReveal(0)}
                    />
                    <SemaforoPortada sectionRef={registerLandingReveal(1)} onIrADatos={irADatos} />
                </>
            ) : null}

            {section === 'datos' ? (
                <Suspense fallback={null}>
                    <DatosPage theme={theme} />
                </Suspense>
            ) : null}

            {section === 'blog' ? <BlogSection /> : null}

            {section === 'videos' ? (
                <PlaceholderSection
                    title="Videos"
                    subtitle="Contenido audiovisual para explicar los datos con claridad y contexto."
                    items={VIDEO_ITEMS}
                />
            ) : null}

            {section === 'contacto' ? <ContactSection /> : null}

            {section === 'desarrollo' ? <DevelopmentSection items={DEVELOPMENT_ITEMS} /> : null}

            <PanelAsistente theme={theme} onVerEnSitio={verEnSitio} />
            <Tracking />
        </div>
        </ChatProvider>
    );
}

export default App;
