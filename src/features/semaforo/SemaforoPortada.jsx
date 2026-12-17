import { Fragment, useState } from 'react';
import { ArrowRight, ChevronDown, Clock } from 'lucide-react';
import HistoriaFranja from './HistoriaFranja';
import useColumnas from './useColumnas';
import useSemaforo from './useSemaforo';

// Columnas de la grilla según el ancho (las mismas de semaforo.css): el detalle de un criterio se abre a
// todo el ancho, debajo de la fila donde está.
const COLUMNAS = [{ hasta: 560, columnas: 1 }, { hasta: 860, columnas: 2 }];
const COLUMNAS_ESCRITORIO = 3;

const idDetalle = (item) => `semaforo-detalle-${item.id}`;

// Un criterio: el color con su estado en palabras (no solo el color), el valor y la fecha del dato.
const Criterio = ({ item, abierto, onAlternar }) => (
    <li className={`semaforo-criterio is-${item.color}${abierto ? ' is-open' : ''}`}>
        <button
            type="button"
            className="semaforo-cabecera"
            aria-expanded={abierto}
            aria-controls={abierto ? idDetalle(item) : undefined}
            onClick={onAlternar}
        >
            <span className="semaforo-fila">
                <span className="semaforo-luz" aria-hidden="true" />
                <span className="semaforo-nombre">{item.nombre}</span>
                <ChevronDown className="semaforo-flecha" size={16} aria-hidden="true" />
            </span>
            <span className="semaforo-fila semaforo-fila-dato">
                <span className="semaforo-valor">{item.valor ?? '—'}</span>
                <span className="semaforo-estado">{item.estado}</span>
            </span>
            <span className="semaforo-medida">
                {item.medida}{item.periodo ? ` · ${item.periodo}` : ''}
            </span>
            {item.cambio ? <span className="semaforo-desde">{item.cambio}</span> : null}
            {item.atrasado ? (
                <span className="semaforo-atrasado">
                    <Clock size={13} aria-hidden="true" /> Dato atrasado: ya debería haber uno más reciente
                </span>
            ) : null}
        </button>
    </li>
);

// La regla, qué dato se mira, el fundamento y el enlace a su ficha en Datos.
const Detalle = ({ item, onIrADatos }) => {
    const irADatos = (event) => {
        // Clic normal: se navega dentro del sitio. Con Ctrl, Cmd o rueda, el navegador abre otra pestaña.
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        onIrADatos(item.enlace);
    };

    return (
        <li id={idDetalle(item)} className={`semaforo-detalle is-${item.color}`} aria-label={`${item.nombre}: regla y fundamento`}>
            <dl>
                <div>
                    <dt>Regla</dt>
                    <dd>{item.regla}</dd>
                </div>
                {item.resumen ? (
                    <div>
                        <dt>Qué se mira</dt>
                        <dd>{item.medida ? `${item.medida}, ${item.resumen}` : item.resumen}.</dd>
                    </div>
                ) : null}
                <div className="semaforo-detalle-ancho">
                    <dt>Por qué</dt>
                    <dd>{item.fundamento}</dd>
                </div>
            </dl>
            {item.historia ? <HistoriaFranja key={item.id} nombre={item.nombre} historia={item.historia} /> : null}
            {item.enlace ? (
                <a className="semaforo-enlace" href={item.enlace} onClick={irADatos}>
                    Ver {item.nombre.toLowerCase()} en Datos <ArrowRight size={14} aria-hidden="true" />
                </a>
            ) : null}
        </li>
    );
};

// Bloque "¿Cómo está la economía?" de la portada (semaforo.json de gold). El color lo decide una regla
// fija sobre el último dato; si falta el dato, se dice, sin inventar un color.
const SemaforoPortada = ({ sectionRef, onIrADatos }) => {
    const { cargando, semaforo } = useSemaforo();
    const [abierto, setAbierto] = useState(null);
    const columnas = useColumnas(COLUMNAS, COLUMNAS_ESCRITORIO);

    const items = semaforo?.items || [];
    const posicionAbierto = items.findIndex((item) => item.id === abierto);
    // Último criterio de la fila del que está abierto: el detalle va justo después.
    const finDeFila = posicionAbierto < 0 ? -1
        : Math.min(items.length, (Math.floor(posicionAbierto / columnas) + 1) * columnas) - 1;

    return (
        <section className="semaforo landing-reveal" aria-labelledby="semaforo-titulo" ref={sectionRef}>
            <header className="semaforo-encabezado">
                <h2 id="semaforo-titulo">¿Cómo está la economía?</h2>
                <p>Un color por criterio, con el último dato. Abre uno para ver la regla, el porqué y la serie.</p>
            </header>
            {semaforo ? (
                <>
                    <ul className="semaforo-lista">
                        {items.map((item, posicion) => (
                            <Fragment key={item.id}>
                                <Criterio
                                    item={item}
                                    abierto={abierto === item.id}
                                    onAlternar={() => setAbierto((actual) => (actual === item.id ? null : item.id))}
                                />
                                {posicion === finDeFila ? <Detalle item={items[posicionAbierto]} onIrADatos={onIrADatos} /> : null}
                            </Fragment>
                        ))}
                    </ul>
                    {semaforo.nota ? <p className="semaforo-nota">{semaforo.nota}</p> : null}
                </>
            ) : null}
            {!cargando && !semaforo ? (
                <p className="semaforo-vacio">El semáforo no está disponible por ahora. Los datos siguen en la sección Datos.</p>
            ) : null}
        </section>
    );
};

export default SemaforoPortada;
