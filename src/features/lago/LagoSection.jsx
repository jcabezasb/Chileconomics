import { useEffect, useRef, useState } from 'react';
import DataReveal from '../../shared/components/DataReveal';
import LagoCatalogo from './LagoCatalogo';
import LagoTabla from './LagoTabla';
import { useCatalogo, useDestino } from './useLago';
import '../../styles/sources.css';
import '../../styles/lago.css';

const FILTROS_INICIALES = { capa: 'silver', fuente: '', busqueda: '' };

// Lago de datos: todas las tablas que hay detrás del sitio, en sus tres capas (bronze, silver y gold). Se
// pueden abrir, descargar y ver tal como estaban en cualquier fecha guardada.
const LagoSection = ({ sectionRef }) => {
    const { loading, error, lago, versiones } = useCatalogo();
    const { id, fecha, ir } = useDestino();
    // Los filtros viven aquí para que sigan puestos al volver de una tabla.
    const [filtros, setFiltros] = useState(FILTROS_INICIALES);
    const tarjeta = useRef(null);
    const tabla = lago?.tablas.find((una) => una.id === id);

    // Al abrir una tabla (o volver) la página sube al inicio de la sección: el catálogo es largo.
    const anterior = useRef(id);
    useEffect(() => {
        if (anterior.current === id) return;
        anterior.current = id;
        tarjeta.current?.scrollIntoView({ block: 'start' });
    }, [id]);

    let contenido = null;
    if (error) {
        contenido = <p className="lago-vacio">No se pudo cargar el catálogo. Recarga la página para intentarlo de nuevo.</p>;
    } else if (lago && id && !tabla) {
        contenido = (
            <div className="lago-vacio">
                <p>No hay ninguna tabla en <code>{id}</code>.</p>
                <button type="button" className="sources-section-link" onClick={() => ir()}>Volver al catálogo</button>
            </div>
        );
    } else if (tabla) {
        contenido = <LagoTabla key={tabla.id} tabla={tabla} fecha={fecha} lago={lago} versiones={versiones} onIr={ir} />;
    } else if (lago) {
        contenido = <LagoCatalogo lago={lago} versiones={versiones} filtros={filtros} onFiltrar={setFiltros} onAbrir={ir} />;
    }

    return (
        <section className="sources-section reveal reveal-delay-1" ref={sectionRef}>
            <div className="regional-card sources-card lago-card" ref={tarjeta}>
                {id ? null : (
                    <div className="sources-header">
                        <h2 className="regional-title">Lago de datos</h2>
                        <p className="regional-subtitle">
                            Todas las tablas que hay detrás del sitio, desde el archivo original de cada fuente hasta el
                            dato del gráfico. Puedes abrirlas, descargarlas y ver cómo estaban en cada fecha.
                        </p>
                    </div>
                )}
                <DataReveal loading={loading}>{contenido}</DataReveal>
            </div>
        </section>
    );
};

export default LagoSection;
