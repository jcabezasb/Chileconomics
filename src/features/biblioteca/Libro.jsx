import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, FileText, X } from 'lucide-react';
import Mini from '../../shared/charts/Mini';
import { IconButton } from '../../shared/components/controls';
import { fechaLarga } from '../lago/lagoView';
import { enlaceAPagina, ideasCon, lomoDe, resumenDe, textoDelDato, tramosDePaginas } from './bibliotecaView';

const CIERRE = 260; // ms: lo que dura .libro.se-cierra en biblioteca.css
const sinMovimiento = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const Afuera = ({ href, icon: Icon = ExternalLink, children, ...resto }) => (
    <a className="libro-enlace" href={href} target="_blank" rel="noreferrer" {...resto}>
        <Icon size={14} strokeWidth={2} aria-hidden="true" />
        {children}
    </a>
);

const Paginas = ({ documento, paginas }) => (
    <span className="libro-paginas">
        p. {tramosDePaginas(paginas).map(({ pagina, texto }, i) => {
            const enlace = enlaceAPagina(documento, pagina);
            return (
                <span key={texto}>
                    {i ? ', ' : ''}
                    {enlace ? <a href={enlace} target="_blank" rel="noreferrer" title={`Abrir el PDF en la página ${pagina}`}>{texto}</a> : texto}
                </span>
            );
        })}
    </span>
);

// Desde cero, salvo un dato que baja de cero (el balance fiscal).
const Curva = ({ curva }) => {
    const valores = curva.puntos.map(({ value }) => value);
    return <Mini values={valores} cero={Math.min(...valores) >= 0} />;
};

const Tapa = ({ documento, curva }) => {
    const { titulo, periodo, anio } = lomoDe(documento);
    return (
        <div className="libro-tapa" aria-hidden="true">
            <p>{documento.institucion}</p>
            <b>{titulo}</b>
            <span>{periodo} {anio}</span>
            <div className="libro-tapa-curva">{curva ? <Curva curva={curva} /> : null}</div>
        </div>
    );
};

// Página izquierda: qué documento es, su enlace y las series que ayuda a explicar.
const Ficha = ({ documento, curva, nombres }) => {
    const dato = curva && textoDelDato(curva);
    const campos = [
        ['Publicado', fechaLarga(documento.fecha)],
        ['Datos hasta', fechaLarga(documento.cierre)],
        ['Tipo', documento.tipo],
        ['Páginas', documento.paginas]
    ].filter(([, valor]) => valor);
    return (
        <div className="libro-pagina">
            <p className="libro-institucion">{documento.institucion}</p>
            <h2 className="libro-titulo">{documento.titulo}</h2>
            <div className="libro-enlaces">
                <Afuera href={documento.enlace_pdf || documento.enlace} icon={FileText} data-principal="">
                    {documento.enlace_pdf ? 'Abrir el documento (PDF)' : 'Ir al documento'}
                </Afuera>
                {documento.enlace_pdf ? <Afuera href={documento.enlace}>Página oficial</Afuera> : null}
                {documento.copia_leida ? <Afuera href={documento.copia_leida}>Copia que leímos</Afuera> : null}
            </div>
            <dl className="libro-ficha">
                {campos.map(([titulo, valor]) => <div key={titulo}><dt>{titulo}</dt><dd>{valor}</dd></div>)}
            </dl>
            {curva ? (
                <figure className="libro-curva">
                    <figcaption>
                        <b>{dato.valor}</b> en {dato.cuando}
                        <small>{curva.detalle}, hasta el último dato anterior al informe.</small>
                    </figcaption>
                    <div><Curva curva={curva} /></div>
                </figure>
            ) : null}
            <div className="libro-series">
                <h3>Datos del sitio que ayuda a explicar</h3>
                <ul>
                    {documento.series.map((clave) => (
                        <li key={clave}><a href={`#lago/gold/series/${clave}`}>{nombres?.[clave] || clave}</a></li>
                    ))}
                </ul>
            </div>
        </div>
    );
};

const Ideas = ({ documento, ideas, temas }) => (
    <ul className="libro-ideas">
        {ideas.map(({ tema, texto, paginas }) => (
            <li key={texto}>
                {temas ? <b>{temas[tema]}</b> : null}
                {texto} <Paginas documento={documento} paginas={paginas} />
            </li>
        ))}
    </ul>
);

// Página derecha: el resumen (la primera idea de cada tema) y, por tema, todas sus ideas. Si se abrió desde una búsqueda,
// parte por las ideas que la contienen.
const Resumen = ({ documento, temas, filtros }) => {
    const encontradas = filtros.busqueda.trim() ? ideasCon(documento, filtros.busqueda, filtros.tema) : [];
    const [vista, setVista] = useState(encontradas.length ? 'busqueda' : documento.temas[filtros.tema] ? filtros.tema : 'resumen');
    const vistas = [
        ...(encontradas.length ? [['busqueda', `«${filtros.busqueda.trim()}»`]] : []),
        ['resumen', 'Resumen'],
        ...Object.keys(documento.temas).map((tema) => [tema, temas[tema]])
    ];
    const contenido = {
        busqueda: { titulo: `Ideas con «${filtros.busqueda.trim()}»`, ideas: encontradas, conTema: true },
        resumen: { titulo: 'Resumen', ideas: resumenDe(documento), conTema: true }
    }[vista] || { titulo: temas[vista], ideas: documento.temas[vista] };
    return (
        <div className="libro-pagina">
            <nav className="libro-temas" aria-label="Temas del documento">
                {vistas.map(([id, titulo]) => (
                    <button key={id} type="button" aria-pressed={vista === id} onClick={() => setVista(id)}>{titulo}</button>
                ))}
            </nav>
            <div className="libro-contenido" key={vista}>
                <h3>{contenido.titulo}</h3>
                <Ideas documento={documento} ideas={contenido.ideas} temas={contenido.conTema ? temas : null} />
            </div>
        </div>
    );
};

// Un documento abierto como libro: sale de su lugar en la repisa, se abre la tapa y quedan la ficha a la izquierda y el
// resumen a la derecha. En el teléfono las dos páginas van una bajo la otra.
const Libro = ({ libro, anterior, siguiente, biblioteca, filtros, onAbrir, onCerrar }) => {
    const { documento, curva } = libro;
    const dialogo = useRef(null);
    const [seCierra, setSeCierra] = useState(false);

    // Desde dónde sale el libro: la posición de su lomo respecto del centro de la pantalla.
    useLayoutEffect(() => {
        const nodo = dialogo.current;
        const lomo = document.getElementById(`lomo-${documento.id}`)?.getBoundingClientRect();
        if (lomo) {
            nodo.style.setProperty('--desde-x', `${Math.round(lomo.left + lomo.width / 2 - window.innerWidth / 2)}px`);
            nodo.style.setProperty('--desde-y', `${Math.round(lomo.top + lomo.height / 2 - window.innerHeight / 2)}px`);
        }
        if (!nodo.open) nodo.showModal();
        nodo.scrollTop = 0;
    }, [documento.id]);

    // Al cerrarlo, el foco vuelve al lomo del último libro visto: quien navega con teclado sigue desde ahí.
    const ultimo = useRef(documento.id);
    useEffect(() => {
        ultimo.current = documento.id;
    }, [documento.id]);
    useEffect(() => () => document.getElementById(`lomo-${ultimo.current}`)?.focus({ preventScroll: true }), []);

    useEffect(() => {
        if (!seCierra) return undefined;
        const espera = setTimeout(onCerrar, sinMovimiento() ? 0 : CIERRE);
        return () => clearTimeout(espera);
    }, [seCierra, onCerrar]);

    const cerrar = () => setSeCierra(true);
    const teclas = (event) => {
        const otro = { ArrowLeft: anterior, ArrowRight: siguiente }[event.key];
        if (otro && !event.target.closest('.plot')) onAbrir(otro.id);
    };

    return (
        <dialog
            ref={dialogo}
            className={`libro${seCierra ? ' se-cierra' : ''}`}
            aria-label={documento.nombre_corto}
            onCancel={(event) => {
                event.preventDefault();
                cerrar();
            }}
            onClick={(event) => {
                if (event.target === event.currentTarget || event.target.classList.contains('libro-mesa')) cerrar();
            }}
            onKeyDown={teclas}
        >
            <div className="libro-mesa">
                <div className="libro-barra">
                    <IconButton icon={X} label="Cerrar" onClick={cerrar} />
                    {anterior ? <IconButton icon={ChevronLeft} label={`Anterior: ${anterior.nombre_corto}`} onClick={() => onAbrir(anterior.id)} /> : null}
                    {siguiente ? <IconButton icon={ChevronRight} label={`Siguiente: ${siguiente.nombre_corto}`} onClick={() => onAbrir(siguiente.id)} /> : null}
                    <span>{documento.nombre_corto}</span>
                </div>
                <div className="libro-cuerpo" key={documento.id}>
                    <div className="libro-hoja">
                        <div className="libro-cara"><Ficha documento={documento} curva={curva} nombres={biblioteca.series} /></div>
                        <div className="libro-cara es-tapa"><Tapa documento={documento} curva={curva} /></div>
                    </div>
                    <div className="libro-cara"><Resumen documento={documento} temas={biblioteca.temas} filtros={filtros} /></div>
                </div>
            </div>
        </dialog>
    );
};

export default Libro;
