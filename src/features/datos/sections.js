import { lazy } from 'react';
import { loadGoldJson, loadPaquete } from '../../data/gold/loadGold';

// Componente de cada sección de Datos. Su código se descarga recién al elegirla, a la vez que sus datos (los
// cargadores guardan lo que ya se pidió, así que la sección no lo vuelve a pedir).
const section = (load, ...data) => lazy(() => {
    data.forEach((request) => request());
    return load();
});

export const SECTION_COMPONENTS = {
    indicadores: section(() => import('../overview/OverviewSection'), () => loadPaquete('indicadores')),
    mercados: section(() => import('../mercados/MercadosSection'), () => loadPaquete('mercados')),
    proyecciones: section(() => import('../proyecciones/ProjectionsSection'), () => loadPaquete('proyecciones')),
    regiones: section(() => import('../regional/RegionalSection'), () => loadPaquete('regiones')),
    ied: section(() => import('../ied/IedSection'), () => loadPaquete('ied'), () => loadGoldJson('ied_paises.json')),
    pib: section(() => import('../pib/PibCompositionSection'), () => loadPaquete('pib')),
    comercio: section(() => import('../comercio/ComercioSection'), () => loadGoldJson('comercio_resumen.json')),
    fiscal: section(() => import('../fiscal/FiscalSection'), () => loadGoldJson('finanzas_publicas.json')),
    fuentes: section(() => import('../fuentes/SourcesSection'), () => loadGoldJson('fuentes.json')),
    biblioteca: section(() => import('../biblioteca/BibliotecaSection'), () => loadGoldJson('biblioteca.json')),
    lago: section(() => import('../lago/LagoSection'), () => loadGoldJson('lago.json'), () => loadGoldJson('lago_versiones.json'))
};
