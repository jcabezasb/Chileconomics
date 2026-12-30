import { useEffect, useRef, useState } from 'react';
import DataReveal from '../../shared/components/DataReveal';
import LagoCatalogo from './LagoCatalogo';
import LagoTabla from './LagoTabla';
import LagoTema from './LagoTema';
import { temaDe } from './lagoView';
import { useCatalogo, useDestino } from './useLago';
import '../../styles/sources.css';
import '../../styles/lago.css';

const FILTROS_INICIALES = { capa: 'silver', fuente: '', busqueda: '' };

// Lago de datos: todas las tablas que hay detrás del sitio, en sus tres capas (bronze, silver y gold). Se
// pueden abrir, descargar y ver tal como estaban en cualquier fecha guardada.
const LagoSection = () => {
    const { loading, error, lago, versiones } = useCatalogo();
    const { id, fecha, ir } = useDestino();
    // Los filtros, el tema abierto en el mapa y lo elegido en cada tema viven aquí para que sigan puestos al volver de una tabla.
    const [filtros, setFiltros] = useState(FILTROS_INICIALES);
    const [temaAbierto, setTemaAbierto] = useState(null);
    const [vistas, setVistas] = useState({}); // lo elegido en la página de cada tema
    const seccion = useRef(null);
    const tabla = lago?.tablas.find((una) => una.id === id);
    const tema = lago?.temas?.find((uno) => uno.id === temaDe(id));

    // Al abrir una tabla (o volver) la página sube al inicio de la sección: el catálogo es largo.
    const anterior = useRef(id);
    useEffect(() => {
        if (anterior.current === id) return;
        anterior.current = id;
        seccion.current?.scrollIntoView({ block: 'start' });
    }, [id]);

    let contenido = null;
    if (error) {
        contenido = <p className="lago-vacio">No se pudo cargar el catálogo. Recarga la página para intentarlo de nuevo.</p>;
    } else if (tema) {
        contenido = (
            <LagoTema
                key={tema.id}
                tema={tema}
                lago={lago}
                vista={vistas[tema.id]}
                onVista={(cambio) => setVistas((todas) => ({ ...todas, [tema.id]: { ...todas[tema.id], ...cambio } }))}
                onIr={ir}
            />
        );
    } else if (lago && id && !tabla) {
        contenido = (
            <div className="lago-vacio">
                <p>No hay nada en <code>{id}</code>.</p>
                <button type="button" className="sources-section-link" onClick={() => ir()}>Volver al catálogo</button>
            </div>
        );
    } else if (tabla) {
        contenido = <LagoTabla key={tabla.id} tabla={tabla} fecha={fecha} lago={lago} versiones={versiones} onIr={ir} />;
    } else if (lago) {
        contenido = <LagoCatalogo lago={lago} versiones={versiones} filtros={filtros} onFiltrar={setFiltros} tema={temaAbierto} onTema={setTemaAbierto} onAbrir={ir} />;
    }

    return (
        <section className="sources-section lago-seccion" ref={seccion}>
            {id ? null : (
                <p className="regional-subtitle">
                    Todos los datos que hay detrás del sitio, desde el archivo original de cada fuente hasta el número del
                    gráfico. Elige un tema para ver todo lo relacionado, o busca una tabla más abajo.
                </p>
            )}
            <DataReveal loading={loading}>{contenido}</DataReveal>
        </section>
    );
};

export default LagoSection;
