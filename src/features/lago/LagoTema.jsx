import { useMemo } from 'react';
import { ArrowLeft, Download } from 'lucide-react';
import { Segmented } from '../../shared/components/controls';
import { downloadCsv } from '../../shared/utils/download';
import { formatNumber } from '../../shared/utils/format';
import LagoFilas from './LagoFilas';
import LagoMapa from './LagoMapa';
import { unirTablas } from './esquema';
import { CAPAS, FRECUENCIAS, fechaLarga, formatoDe, tamano, urlVigente } from './lagoView';
import { tablasDeTema } from './mapa';
import { aCsv, decodificar, tablaDesdeTexto } from './tablas';
import { useArchivos } from './useLago';

const ARCHIVOS_SIN_PREGUNTAR = 40; // con más, los datos se bajan recién al pedirlos
const OPCIONES = [
    { id: 'gold', label: 'Lo que muestra el sitio', title: 'Gold: las series y cálculos que leen los gráficos' },
    { id: 'silver', label: 'Datos limpios', title: 'Silver: los datos de la fuente, ordenados' },
    { id: 'bronze', label: 'Copia de la fuente', title: 'Bronze: lo que entregó la fuente, sin tocar' }
];

const Enlaces = ({ titulo, tablas, onIr }) => (tablas.length ? (
    <p className="lago-otras">
        {titulo}{' '}
        {tablas.map(({ id, nombre }) => <button key={id} type="button" onClick={() => onIr(id)}>{nombre}</button>)}
    </p>
) : null);

// Las frecuencias de las tablas que se juntan, de la más usada a la menos usada. En bronze no se separan: ahí las tablas quedan una
// bajo la otra.
const frecuenciasDe = (tablas) => {
    const cuenta = new Map();
    tablas.filter(({ capa, frecuencia }) => capa !== 'bronze' && frecuencia).forEach(({ frecuencia }) => (
        cuenta.set(frecuencia, (cuenta.get(frecuencia) || 0) + 1)
    ));
    return [...cuenta].sort((a, b) => b[1] - a[1]).map(([frecuencia]) => frecuencia);
};

// Los archivos de una capa del tema, bajados y juntos en una sola tabla.
const DatosJuntos = ({ tablas, nombre, onIr }) => {
    // Los Excel y los resúmenes de gold tienen otra forma: se abren uno a uno.
    const aparte = tablas.filter(({ id, archivo }) => formatoDe(archivo) === 'xlsx' || (id.startsWith('gold/') && !id.startsWith('gold/series/')));
    const juntables = tablas.filter((tabla) => !aparte.includes(tabla));
    const { loading, error, datos, reintentar } = useArchivos(juntables.map(({ url }) => url), async (archivos) => (
        unirTablas(archivos.map((bytes, i) => ({ id: juntables[i].id, tabla: tablaDesdeTexto(decodificar(bytes), formatoDe(juntables[i].archivo)) })))
    ), nombre);
    const enlaces = <Enlaces titulo="Tienen otra forma y se abren por separado:" tablas={[...aparte, ...juntables.filter(({ id }) => datos?.otras.includes(id))]} onIr={onIr} />;

    if (!juntables.length) return enlaces;
    if (error) {
        return (
            <div className="lago-vacio" role="alert">
                <p>No se pudieron bajar todos los archivos.</p>
                <button type="button" className="lago-boton" onClick={reintentar}>Intentar de nuevo</button>
            </div>
        );
    }
    if (loading) return <p className="lago-vacio" role="status">Juntando {formatNumber(juntables.length, 0)} tablas…</p>;
    return (
        <>
            <div className="lago-acciones">
                <button type="button" className="lago-boton is-principal" onClick={() => downloadCsv(aCsv(datos.tabla), `${nombre}.csv`)}>
                    <Download size={14} strokeWidth={2} aria-hidden="true" />
                    Descargar en CSV
                </button>
            </div>
            <LagoFilas tabla={datos.tabla} recientesPrimero />
            {enlaces}
        </>
    );
};

// Un tema del lago (la inflación, el empleo): cómo se arma cada tabla, qué es cada una y todos sus datos, desde la copia de la
// fuente hasta lo que muestra el sitio. `vista`: la capa y la frecuencia elegidas, que guarda LagoSection.
const LagoTema = ({ tema, lago, vista = {}, onVista, onIr }) => {
    const { capa = 'gold', elegida = null, pedidas = [] } = vista;
    const { repositorio, fuentes } = lago;
    const tablas = useMemo(() => tablasDeTema(tema, lago.tablas).map((tabla) => ({ ...tabla, url: urlVigente(tabla.archivo, repositorio) })), [tema, lago.tablas, repositorio]);
    const ids = useMemo(() => tablas.map(({ id }) => id), [tablas]);
    const deCapa = (id) => tablas.filter((tabla) => tabla.capa === id);
    const suyas = deCapa(capa);
    const usadas = fuentes.filter(({ id }) => tablas.some((tabla) => tabla.fuentes?.includes(id)));
    // Una serie diaria y una mensual en la misma tabla dejarían casi todas las filas vacías: se muestran por separado.
    const frecuencias = frecuenciasDe(suyas);
    const frecuencia = frecuencias.includes(elegida) ? elegida : frecuencias[0];
    const juntas = frecuencias.length > 1 ? suyas.filter((tabla) => (tabla.frecuencia || frecuencias[0]) === frecuencia) : suyas;
    const bytes = suyas.reduce((suma, tabla) => suma + tabla.bytes, 0);
    const listo = suyas.length <= ARCHIVOS_SIN_PREGUNTAR || pedidas.includes(capa);

    return (
        <article className="lago-tabla aparece">
            <div className="lago-regreso">
                <button type="button" className="lago-volver" onClick={() => onIr()}>
                    <ArrowLeft size={15} strokeWidth={2} aria-hidden="true" />
                    Lago de datos
                </button>
            </div>
            <header>
                <p className="lago-capa-nombre">Tema</p>
                <h2 className="lago-titulo">{tema.nombre}</h2>
                <p className="lago-descripcion">{tema.descripcion}</p>
                <p className="lago-tema-fuentes">
                    {usadas.length === 1 ? 'Fuente:' : 'Fuentes:'}
                    {usadas.map(({ id, nombre, enlace, revisada }) => (
                        <a key={id} className="sources-link" href={enlace} target="_blank" rel="noreferrer" title={revisada ? `Revisada el ${fechaLarga(revisada)}` : undefined}>{nombre}</a>
                    ))}
                </p>
            </header>

            <section className="lago-bloque">
                <h3>Cómo se arma</h3>
                <LagoMapa ids={ids} lago={lago} onIr={onIr} />
            </section>

            <section className="lago-bloque">
                <h3>Todos los datos</h3>
                <div className="lago-barra">
                    <Segmented ariaLabel="Capa" options={OPCIONES.filter(({ id }) => deCapa(id).length)} value={capa} onChange={(una) => onVista({ capa: una })} />
                    <span className="lago-cuenta">{suyas.length === 1 ? '1 tabla' : `${formatNumber(suyas.length, 0)} tablas`} · {tamano(bytes)}</span>
                </div>
                {frecuencias.length > 1 && listo ? (
                    <div className="lago-acciones">
                        <Segmented
                            ariaLabel="Frecuencia"
                            options={frecuencias.map((id) => ({ id, label: FRECUENCIAS[id] || id }))}
                            value={frecuencia}
                            onChange={(una) => onVista({ elegida: una })}
                        />
                    </div>
                ) : null}
                {listo ? (
                    <DatosJuntos
                        key={`${capa}|${frecuencia}`}
                        tablas={juntas}
                        nombre={[tema.id, capa, frecuencias.length > 1 && (FRECUENCIAS[frecuencia] || frecuencia).toLowerCase()].filter(Boolean).join('_')}
                        onIr={onIr}
                    />
                ) : (
                    <div className="lago-vacio">
                        <p>Son {formatNumber(suyas.length, 0)} archivos ({tamano(bytes)}).</p>
                        <button type="button" className="lago-boton" onClick={() => onVista({ pedidas: [...pedidas, capa] })}>Cargar todos los datos</button>
                    </div>
                )}
            </section>

            <section className="lago-bloque">
                <h3>Qué es cada tabla</h3>
                <p className="sources-intro">{CAPAS.find(({ id }) => id === capa).label}. {capa === 'bronze' ? 'En los datos de arriba, la columna «tabla» dice de qué archivo es cada fila.' : 'En los datos de arriba, cada columna lleva el nombre de su archivo.'}</p>
                <div className="sources-table-wrap lago-diccionario">
                    <table className="sources-table lago-lista">
                        <thead>
                            <tr>
                                <th scope="col">Tabla</th>
                                <th scope="col">Qué es</th>
                                <th scope="col">Unidad</th>
                                <th scope="col">Frecuencia</th>
                                <th scope="col">Período</th>
                            </tr>
                        </thead>
                        <tbody>
                            {suyas.map(({ id, nombre, descripcion, formula, unidad, frecuencia, desde, hasta }) => (
                                <tr key={id}>
                                    <th scope="row">
                                        <button type="button" className="lago-abrir" onClick={() => onIr(id)}>{nombre}</button>
                                        <small><code>{id.split('/').pop()}</code></small>
                                    </th>
                                    <td data-label="Qué es" className="lago-esquema-texto">
                                        {descripcion}
                                        {formula ? <small>Cálculo: {formula}</small> : null}
                                    </td>
                                    <td data-label="Unidad" className="lago-fuente">{unidad || '—'}</td>
                                    <td data-label="Frecuencia">{FRECUENCIAS[frecuencia] || '—'}</td>
                                    <td data-label="Período">{desde ? `${desde.slice(0, 4)}–${hasta.slice(0, 4)}` : '—'}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </section>
        </article>
    );
};

export default LagoTema;
