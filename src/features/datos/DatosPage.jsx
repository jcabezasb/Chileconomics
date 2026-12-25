import { Suspense, useEffect, useRef } from 'react';
import { DATOS_SECTIONS } from './datosSections';
import { SECTION_COMPONENTS } from './sections';
import useDatosSection from './useDatosSection';
import useMenuScroll from './useMenuScroll';

// Muestra la sección apenas se monta (con la animación de entrada de .reveal).
const showSection = (element) => {
    if (element) requestAnimationFrame(() => element.classList.add('is-visible'));
};

// Página /datos: un menú con las secciones (indicadores, tasas y mercados, proyecciones, regiones, inversión extranjera,
// PIB, finanzas públicas y fuentes) y debajo solo la sección elegida, para no tener que recorrer la página.
const DatosPage = ({ theme }) => {
    const { section, chooseSection } = useDatosSection();
    const Section = SECTION_COMPONENTS[section];
    const headerRef = useRef(null);
    const { trackRef: menuTrackRef, edges: menuEdges, onScroll: onMenuScroll } = useMenuScroll(section);

    // Al elegir una sección, la página baja hasta dejar el menú fijo arriba: la sección queda a
    // pantalla completa, sin tener que buscarla. Se hace después de dibujar la sección nueva (antes
    // la página puede ser más corta y no alcanza a bajar).
    const scrollPending = useRef(false);
    const select = (id) => {
        scrollPending.current = true;
        chooseSection(id);
    };
    useEffect(() => {
        const header = headerRef.current;
        if (!scrollPending.current || !header) return;
        scrollPending.current = false;
        // Posición natural del menú = fin del encabezado (offsetTop de un elemento fijo cambia al bajar).
        window.scrollTo({ top: header.offsetTop + header.offsetHeight, behavior: 'smooth' });
    }, [section]);

    return (
        <>
            <section className="data-header" ref={headerRef}>
                <h1 className="data-title">DATOS</h1>
            </section>
            <nav className="datos-menu" aria-label="Secciones de datos">
                <div
                    ref={menuTrackRef}
                    className={`datos-menu-track${menuEdges.left ? ' has-more-left' : ''}${menuEdges.right ? ' has-more-right' : ''}`}
                    onScroll={onMenuScroll}
                >
                    {DATOS_SECTIONS.map(({ id, label, icon: Icon }) => (
                        <button
                            key={id}
                            type="button"
                            className={`datos-menu-item${section === id ? ' is-active' : ''}`}
                            aria-current={section === id ? 'page' : undefined}
                            onClick={() => select(id)}
                        >
                            <Icon size={16} strokeWidth={2} aria-hidden="true" />
                            <span>{label}</span>
                        </button>
                    ))}
                </div>
            </nav>
            <div className="datos-panel" key={section}>
                <Suspense fallback={null}>
                    <Section sectionRef={showSection} theme={theme} onSelectSection={select} />
                </Suspense>
            </div>
        </>
    );
};

export default DatosPage;
