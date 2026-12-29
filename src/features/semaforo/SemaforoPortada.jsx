import { Fragment, useState } from 'react';
import { ArrowRight, ChevronDown, Clock } from 'lucide-react';
import { useSalida } from '../../shared/hooks/useSalida';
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

// El rango de cada color con sus números (de gold), con el de hoy marcado. Sin rangos, la regla en texto.
const Rangos = ({ item }) => (item.rangos ? (
    <ul className="semaforo-rangos">
        {item.rangos.map((rango) => (
            <li key={rango.color} className={`is-${rango.color}${rango.actual ? ' is-actual' : ''}`}>
                <span className="semaforo-luz" aria-hidden="true" />
                <span className="semaforo-rango-estado">{rango.estado}</span>
                <span className="semaforo-rango-texto">{rango.texto}</span>
                {rango.actual ? <span className="semaforo-rango-hoy">hoy</span> : null}
            </li>
        ))}
    </ul>
) : item.regla);

// La regla, qué dato se mira, el fundamento y el enlace a su ficha en Datos. Se despliega bajo su fila; al pasar a otro
// criterio de la misma fila cambia solo el contenido.
const Detalle = ({ item, seCierra, onIrADatos }) => {
    const irADatos = (event) => {
        // Clic normal: se navega dentro del sitio. Con Ctrl, Cmd o rueda, el navegador abre otra pestaña.
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        onIrADatos(item.enlace);
    };

    return (
        <li id={idDetalle(item)} className={`desplegable ${seCierra ? 'se-cierra' : 'se-abre'}`} inert={seCierra} aria-label={`${item.nombre}: regla y fundamento`}>
            <div>
                <div key={item.id} className={`semaforo-detalle aparece is-${item.color}`}>
                <dl>
                    <div>
                        <dt>Regla</dt>
                        <dd><Rangos item={item} /></dd>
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
                </div>
            </div>
        </li>
    );
};

// Todos los criterios con el rango de cada color, para ver de una vez cómo se decide el semáforo.
const TablaCriterios = ({ items }) => {
    const conRangos = items.filter((item) => item.rangos);
    if (!conRangos.length) return null;
    return (
        <details className="semaforo-criterios">
            <summary>Cómo se decide cada color</summary>
            <div className="semaforo-tabla-marco">
                <table className="semaforo-tabla">
                    <thead>
                        <tr>
                            <th scope="col">Criterio</th>
                            <th scope="col">Qué se mira</th>
                            {conRangos[0].rangos.map((rango) => (
                                <th key={rango.color} scope="col" className={`is-${rango.color}`}>
                                    <span className="semaforo-luz" aria-hidden="true" /> {rango.estado}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {conRangos.map((item) => (
                            <tr key={item.id}>
                                <th scope="row">{item.nombre}</th>
                                <td>{item.medida ? `${item.medida}, ${item.resumen}` : item.resumen}</td>
                                {item.rangos.map((rango) => (
                                    <td key={rango.color} className={`is-${rango.color}${rango.actual ? ' is-actual' : ''}`}>
                                        {/* En celular la tabla se apila y oculta el encabezado: cada regla lleva su color al
                                            lado (semaforo.css). El estado se lee en voz alta; la luz es solo decorativa. */}
                                        <span className="semaforo-celda-estado">
                                            <span className="semaforo-luz" aria-hidden="true" /> {rango.estado}
                                        </span>
                                        {rango.texto}
                                        {rango.actual ? <span className="semaforo-rango-hoy">hoy</span> : null}
                                    </td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </details>
    );
};

// Bloque "¿Cómo está la economía?" de la portada (semaforo.json de gold). El color lo decide una regla
// fija sobre el último dato; si falta el dato, se dice, sin inventar un color.
const SemaforoPortada = ({ onIrADatos }) => {
    const { cargando, semaforo } = useSemaforo();
    const [abierto, setAbierto] = useState(null);
    const detalle = useSalida(abierto);
    const columnas = useColumnas(COLUMNAS, COLUMNAS_ESCRITORIO);

    const items = semaforo?.items || [];
    const posicionAbierto = items.findIndex((item) => item.id === detalle.visible);
    // Último criterio de la fila del que está abierto: el detalle va justo después.
    const finDeFila = posicionAbierto < 0 ? -1
        : Math.min(items.length, (Math.floor(posicionAbierto / columnas) + 1) * columnas) - 1;

    return (
        <section className="semaforo" aria-labelledby="semaforo-titulo">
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
                                {posicion === finDeFila ? <Detalle item={items[posicionAbierto]} seCierra={detalle.seCierra} onIrADatos={onIrADatos} /> : null}
                            </Fragment>
                        ))}
                    </ul>
                    <TablaCriterios items={items} />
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
