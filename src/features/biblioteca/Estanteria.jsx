import { tramaBarra } from '../../shared/charts/trama';
import { textoDelDato } from './bibliotecaView';

const ALTO = 160; // px del lomo sobre la fecha (el alto de .lomo menos el de .lomo-fecha, en biblioteca.css)

// La trama del lomo: sube con el dato del momento, igual que una barra de los gráficos.
const TramaLomo = ({ grosor, nivel }) => {
    const ancho = grosor - 2;
    const borde = ALTO - nivel * (ALTO - 14);
    return (
        <svg className="lomo-trama" width={ancho} height={ALTO} aria-hidden="true">
            <path className="plot-trama" d={tramaBarra(0, ancho, ALTO, borde)} />
            <path className="lomo-borde" d={`M0,${borde}h${ancho}`} />
        </svg>
    );
};

const Lomo = ({ libro, apagado, afuera, onAbrir }) => {
    const { documento, lomo, grosor, nivel, curva } = libro;
    const dato = nivel === undefined ? null : textoDelDato(curva);
    return (
        <li className={`lomo-lugar${afuera ? ' esta-afuera' : ''}`} style={{ '--grosor': `${grosor}px` }}>
            <button
                type="button"
                id={`lomo-${documento.id}`}
                className={`lomo${apagado ? ' esta-apagado' : ''}${documento.paginas < 10 ? ' es-bajo' : ''}`}
                aria-label={`Abrir ${documento.nombre_corto}`}
                title={[documento.nombre_corto, `${documento.paginas} páginas`, dato && `${curva.detalle}: ${dato.valor} en ${dato.cuando}`]
                    .filter(Boolean).join('\n')}
                onClick={() => onAbrir(documento.id)}
            >
                {dato ? <TramaLomo grosor={grosor} nivel={nivel} /> : null}
                <span className={`lomo-titulo${lomo.titulo.length < 8 ? ' es-corto' : ''}`}><span>{lomo.titulo}</span></span>
                <span className="lomo-fecha"><span>{lomo.periodo}</span><b>{lomo.anio}</b></span>
            </button>
        </li>
    );
};

// Una estantería: la placa con el nombre de la institución y sus libros, del más antiguo al más nuevo. Las repisas se
// agregan solas cuando los libros no caben en una.
const Estanteria = ({ estante, pasan, abierto, onAbrir }) => {
    const { institucion, libros, desde, hasta, maximo } = estante;
    const dato = maximo && textoDelDato(maximo.curva);
    return (
        <section className="estanteria" style={{ '--libros': libros.length }} aria-label={institucion}>
            <header className="estanteria-placa">
                <h2>{institucion}</h2>
                <p>{libros.length === 1 ? '1 documento' : `${libros.length} documentos`} · {desde === hasta ? desde : `${desde}–${hasta}`}</p>
            </header>
            <ul className="estanteria-repisas">
                {libros.map((libro) => (
                    <Lomo
                        key={libro.documento.id}
                        libro={libro}
                        apagado={!pasan.has(libro.documento.id)}
                        afuera={abierto === libro.documento.id}
                        onAbrir={onAbrir}
                    />
                ))}
            </ul>
            {dato ? (
                <p className="estanteria-nota">
                    El verde de cada lomo sube con {maximo.curva.frase} del mes anterior al informe. El más alto: {dato.valor}, en {dato.cuando}.
                </p>
            ) : null}
        </section>
    );
};

export default Estanteria;
