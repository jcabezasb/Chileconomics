import { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { loadGoldJson, loadPaquete } from '../../data/gold/loadGold';
import DataReveal from '../../shared/components/DataReveal';
import { abrirEnUrl, cambiarEnUrl, cerrarEnUrl } from '../../shared/hooks/useCapa';
import useAsyncData from '../../shared/hooks/useAsyncData';
import Estanteria from './Estanteria';
import Libro from './Libro';
import { estanterias, hashDeLibro, libroDesdeHash, pasaFiltro, textoDelDato } from './bibliotecaView';
import '../../styles/sources.css';
import '../../styles/lago.css';
import '../../styles/biblioteca.css';

const cargar = async () => {
    const [biblioteca, series] = await Promise.all([loadGoldJson('biblioteca.json'), loadPaquete('linea')]);
    return { biblioteca, series };
};

// Libro abierto, guardado en la URL (#biblioteca/ipom-2026-12): el enlace se puede compartir y el botón "atrás" lo cierra.
const useLibroEnUrl = () => {
    const [hash, setHash] = useState(() => window.location.hash);
    useEffect(() => {
        const leer = () => setHash(window.location.hash);
        window.addEventListener('hashchange', leer);
        window.addEventListener('popstate', leer);
        return () => {
            window.removeEventListener('hashchange', leer);
            window.removeEventListener('popstate', leer);
        };
    }, []);
    return libroDesdeHash(hash);
};
const abrir = (id) => abrirEnUrl(hashDeLibro(id));
const pasarA = (id) => cambiarEnUrl(hashDeLibro(id)); // "anterior" y "siguiente" no agregan pasos a "atrás"
const cerrar = () => cerrarEnUrl(hashDeLibro());

// Biblioteca: los documentos que explican el porqué de los datos. Una estantería por institución y un libro por documento;
// al abrirlo se ve su ficha, el resumen por tema y el enlace al original.
const BibliotecaSection = () => {
    const datos = useAsyncData(cargar);
    const id = useLibroEnUrl();
    const [filtros, setFiltros] = useState({ busqueda: '', tema: '' });
    const biblioteca = datos?.biblioteca;
    const estantes = useMemo(() => (biblioteca ? estanterias(biblioteca, datos.series) : []), [biblioteca, datos]);
    const pasan = useMemo(
        () => new Set((biblioteca?.documentos || []).filter((documento) => pasaFiltro(documento, filtros)).map((documento) => documento.id)),
        [biblioteca, filtros]
    );
    const estante = estantes.find(({ libros }) => libros.some(({ documento }) => documento.id === id));
    const posicion = estante?.libros.findIndex(({ documento }) => documento.id === id);

    let contenido = null;
    if (datos && !biblioteca?.documentos.length) {
        contenido = <p className="lago-vacio">No se pudo cargar la biblioteca. Recarga la página para intentarlo de nuevo.</p>;
    } else if (biblioteca) {
        const total = biblioteca.documentos.length;
        contenido = (
            <>
                <div className="lago-filtros" data-ascii="skip">
                    <label className="lago-buscar">
                        <Search size={15} strokeWidth={2} aria-hidden="true" />
                        <span className="sources-sr">Buscar en los documentos</span>
                        <input
                            type="search"
                            placeholder="Buscar: litio, salarios, 2020…"
                            value={filtros.busqueda}
                            onChange={(event) => setFiltros({ ...filtros, busqueda: event.target.value })}
                        />
                    </label>
                    <label className="lago-select">
                        <span className="sources-sr">Tema</span>
                        <select value={filtros.tema} onChange={(event) => setFiltros({ ...filtros, tema: event.target.value })}>
                            <option value="">Todos los temas</option>
                            {Object.entries(biblioteca.temas).map(([tema, titulo]) => <option key={tema} value={tema}>{titulo}</option>)}
                        </select>
                    </label>
                    <span className="lago-cuenta" aria-live="polite">
                        {pasan.size === total ? `${total} documentos` : `${pasan.size} de ${total} documentos`}
                    </span>
                </div>
                <div className="biblioteca-muebles">
                    {estantes.map((uno) => (
                        <Estanteria key={uno.institucion} estante={uno} pasan={pasan} abierto={id} onAbrir={abrir} />
                    ))}
                </div>
                {estantes.filter(({ maximo }) => maximo).map(({ institucion, maximo: { curva } }) => (
                    <p key={institucion} className="biblioteca-nota">
                        {institucion}: el verde de cada lomo sube con {curva.frase} del mes anterior al informe. El más
                        alto: {textoDelDato(curva).valor}, en {textoDelDato(curva).cuando}.
                    </p>
                ))}
                <p className="sources-footnote">
                    Aquí no se guardan los documentos: cada libro enlaza al original. Los resúmenes son de Chileconomics, hechos con
                    ayuda de inteligencia artificial, y cada idea dice en qué página está. Las cifras son las que daba el documento
                    ese día. Es la misma biblioteca que consulta el asistente para explicar por qué se mueve un dato.
                </p>
            </>
        );
    }

    return (
        <section className="biblioteca-seccion">
            <p className="regional-subtitle">
                Los informes que explican por qué se mueven los datos. Cada estantería es una institución y cada libro, un
                documento: ábrelo para ver su ficha, un resumen con las páginas y el enlace al original.
            </p>
            <DataReveal loading={!datos}>{contenido}</DataReveal>
            {estante ? (
                <Libro
                    libro={estante.libros[posicion]}
                    anterior={estante.libros[posicion - 1]?.documento}
                    siguiente={estante.libros[posicion + 1]?.documento}
                    biblioteca={biblioteca}
                    filtros={filtros}
                    onAbrir={pasarA}
                    onCerrar={cerrar}
                />
            ) : null}
        </section>
    );
};

export default BibliotecaSection;
