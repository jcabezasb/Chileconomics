import { Suspense, lazy, useEffect, useMemo, useRef } from 'react';
import useBcchData from '../../data/bcch/useBcchData';
import OverviewSection from '../overview/OverviewSection';
import RegionalSection from '../regional/RegionalSection';
import PibCompositionSection from '../pib/PibCompositionSection';
import FiscalSection from '../fiscal/FiscalSection';
import IedSection from '../ied/IedSection';
import ProjectionsSection from '../proyecciones/ProjectionsSection';
import MercadosSection from '../mercados/MercadosSection';
import SourcesSection from '../fuentes/SourcesSection';
import { DATOS_SECTIONS } from './datosSections';
import useDatosSection from './useDatosSection';
import useMenuScroll from './useMenuScroll';

// El lago de datos se descarga solo al abrirlo.
const LagoSection = lazy(() => import('../lago/LagoSection'));

const CHART_ORDER = ['ipc', 'dolar', 'desempleo', 'cobre'];

const IMACEC_PLACEHOLDER = {
    id: 'imacec',
    title: 'IMACEC',
    subtitle: 'Índice 2018=100',
    value: '--',
    variation: '',
    trend: 'neutral',
    period: 'Serie en preparación',
    description: 'Indicador Mensual de Actividad Económica'
};

// Muestra la sección apenas se monta (con la animación de entrada de .reveal).
const showSection = (element) => {
    if (element) requestAnimationFrame(() => element.classList.add('is-visible'));
};

// Página /datos: un menú con las secciones (indicadores, tasas y mercados, proyecciones, regiones, inversión extranjera,
// PIB, finanzas públicas, fuentes y lago de datos) y debajo solo la sección elegida, para no tener que recorrer la página.
const DatosPage = ({ theme }) => {
    const { loading, indicators, regionalData, realPibData, populationData, nominalSeries, availablePeriods } = useBcchData();
    const { section, chooseSection } = useDatosSection();
    const headerRef = useRef(null);
    const { trackRef: menuTrackRef, edges: menuEdges, onScroll: onMenuScroll } = useMenuScroll(section);

    const chartIndicators = useMemo(() => (
        indicators
            .filter((indicator) => CHART_ORDER.includes(indicator.id))
            .sort((a, b) => CHART_ORDER.indexOf(a.id) - CHART_ORDER.indexOf(b.id))
    ), [indicators]);

    const imacecIndicator = useMemo(
        () => ({ ...IMACEC_PLACEHOLDER, ...indicators.find((indicator) => indicator.id === 'imacec') }),
        [indicators]
    );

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
                {section === 'indicadores' ? (
                    <OverviewSection
                        sectionRef={showSection}
                        theme={theme}
                        loading={loading}
                        chartIndicators={chartIndicators}
                        imacecIndicator={imacecIndicator}
                    />
                ) : null}
                {section === 'mercados' ? <MercadosSection sectionRef={showSection} /> : null}
                {section === 'proyecciones' ? <ProjectionsSection sectionRef={showSection} /> : null}
                {section === 'regiones' ? (
                    <RegionalSection
                        sectionRef={showSection}
                        theme={theme}
                        loading={loading}
                        regionalData={regionalData}
                        realPibData={realPibData}
                        populationData={populationData}
                    />
                ) : null}
                {section === 'ied' ? <IedSection sectionRef={showSection} /> : null}
                {section === 'pib' ? (
                    <PibCompositionSection
                        sectionRef={showSection}
                        loading={loading}
                        nominalSeries={nominalSeries}
                        availablePeriods={availablePeriods}
                    />
                ) : null}
                {section === 'fiscal' ? <FiscalSection sectionRef={showSection} /> : null}
                {section === 'fuentes' ? <SourcesSection sectionRef={showSection} onSelectSection={select} /> : null}
                {section === 'lago' ? (
                    <Suspense fallback={null}>
                        <LagoSection sectionRef={showSection} />
                    </Suspense>
                ) : null}
            </div>
        </>
    );
};

export default DatosPage;
