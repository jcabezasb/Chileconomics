import { useMemo, useState } from 'react';
import { ArrowLeft, Download, ExternalLink, GitCompare, Table2 } from 'lucide-react';
import { Segmented } from '../../shared/components/controls';
import { downloadCsv, downloadFile } from '../../shared/utils/download';
import { formatNumber } from '../../shared/utils/format';
import LagoFilas from './LagoFilas';
import { CAPAS, FRECUENCIAS, fechaLarga, formatoDe, nombreDescarga, relaciones, tamano, urlVigente, versionesDe } from './lagoView';
import { aCsv, compararTablas, decodificar, tablaDeCambios, tablaDesdeTexto } from './tablas';
import { useArchivos } from './useLago';

const VISTAS = [
    { id: 'datos', label: 'Ver los datos', icon: Table2 },
    { id: 'cambios', label: 'Revisar cambios', icon: GitCompare }
];

const MAXIMO_RELACIONES = 6;

const Aviso = ({ children }) => <p className="lago-vacio" role="status">{children}</p>;

const ErrorDeCarga = ({ url, onReintentar }) => (
    <div className="lago-vacio" role="alert">
        <p>No se pudo abrir este archivo.</p>
        <button type="button" className="lago-boton" onClick={onReintentar}>Intentar de nuevo</button>{' '}
        <a className="sources-link" href={url} target="_blank" rel="noreferrer">Abrir el archivo directo</a>
    </div>
);

// Tablas relacionadas: de dónde sale esta o cuáles se arman con ella.
const Relacionadas = ({ titulo, tablas, onIr }) => {
    const [todas, setTodas] = useState(false);
    if (!tablas.length) return null;
    const visibles = todas ? tablas : tablas.slice(0, MAXIMO_RELACIONES);
    return (
        <div className="lago-relacion">
            <span>{titulo}</span>
            <ul>
                {visibles.map(({ id, nombre }) => (
                    <li key={id}><button type="button" title={nombre} onClick={() => onIr(id)}>{id}</button></li>
                ))}
                {tablas.length > visibles.length ? (
                    <li><button type="button" className="is-mas" onClick={() => setTodas(true)}>y {tablas.length - visibles.length} más</button></li>
                ) : null}
            </ul>
        </div>
    );
};

const DescargarCsv = ({ tabla, nombre, children }) => (
    <button type="button" className="lago-boton" onClick={() => downloadCsv(aCsv(tabla), `${nombre}.csv`)}>
        <Download size={14} strokeWidth={2} aria-hidden="true" />
        {children}
    </button>
);

// Los datos de una versión, con su descarga (el archivo original y como CSV).
const VistaDatos = ({ version, nombre }) => {
    const formato = formatoDe(version.archivo);
    const [hojaElegida, setHoja] = useState('');
    const { loading, error, datos, reintentar } = useArchivos([version.url], async ([bytes]) => {
        if (formato !== 'xlsx') return { bytes, tabla: tablaDesdeTexto(decodificar(bytes), formato) };
        const excel = await import('./excel');
        const libro = excel.abrirExcel(bytes);
        return { bytes, hojas: libro.hojas, tablaDe: (hoja) => excel.tablaDeHoja(libro, hoja) };
    }, version.url);

    const hoja = datos?.hojas?.includes(hojaElegida) ? hojaElegida : datos?.hojas?.[0];
    const tabla = useMemo(() => (datos?.hojas ? datos.tablaDe(hoja) : datos?.tabla), [datos, hoja]);

    if (error) return <ErrorDeCarga url={version.url} onReintentar={reintentar} />;
    if (loading) return <Aviso>Cargando la tabla…</Aviso>;
    return (
        <>
            <div className="lago-acciones">
                {datos.hojas ? (
                    <label className="lago-select">
                        <span>Hoja</span>
                        <select value={hoja} onChange={(event) => setHoja(event.target.value)}>
                            {datos.hojas.map((una) => <option key={una} value={una}>{una}</option>)}
                        </select>
                    </label>
                ) : null}
                <button type="button" className="lago-boton is-principal" onClick={() => downloadFile(datos.bytes, `${nombre}.${formato}`)}>
                    <Download size={14} strokeWidth={2} aria-hidden="true" />
                    Descargar original ({formato.toUpperCase()})
                </button>
                <DescargarCsv tabla={tabla} nombre={hoja ? `${nombre}_${hoja}` : nombre}>
                    {hoja ? 'Descargar la hoja en CSV' : 'Descargar CSV para Excel'}
                </DescargarCsv>
            </div>
            <LagoFilas key={`${version.url}|${hoja}`} tabla={tabla} recientesPrimero />
        </>
    );
};

// Qué cambió en una versión respecto de la anterior, dato por dato.
const VistaCambios = ({ version, anterior, nombre }) => {
    const formato = formatoDe(version.archivo);
    const { loading, error, datos, reintentar } = useArchivos([anterior.url, version.url], async (archivos) => {
        let tablas;
        if (formato === 'xlsx') {
            const { abrirExcel, tablaDeCeldas } = await import('./excel');
            tablas = archivos.map((bytes) => tablaDeCeldas(abrirExcel(bytes)));
        } else {
            tablas = archivos.map((bytes) => tablaDesdeTexto(decodificar(bytes), formato));
        }
        const comparacion = compararTablas(...tablas);
        return { ...comparacion, tabla: tablaDeCambios(comparacion) };
    }, `${anterior.url}|${version.url}`);

    if (error) return <ErrorDeCarga url={version.url} onReintentar={reintentar} />;
    if (loading) return <Aviso>Comparando las dos versiones…</Aviso>;
    const { cuenta, cambios, tabla } = datos;
    const partes = [[cuenta.nuevo, 'nueva', 'nuevas'], [cuenta.revisado, 'revisada', 'revisadas'], [cuenta.eliminado, 'eliminada', 'eliminadas']];
    return (
        <>
            <div className="lago-acciones">
                <p className="lago-comparacion">
                    {fechaLarga(anterior.fecha)} → <b>{fechaLarga(version.fecha)}</b>:{' '}
                    {partes.map(([cantidad, una, varias]) => `${formatNumber(cantidad, 0)} ${cantidad === 1 ? una : varias}`).join(', ')}
                    {' '}(filas)
                </p>
                {cambios.length ? <DescargarCsv tabla={tabla} nombre={`${nombre}_cambios`}>Descargar los cambios</DescargarCsv> : null}
            </div>
            {cambios.length ? (
                <LagoFilas key={version.url} tabla={tabla} />
            ) : (
                <Aviso>Los datos son iguales: cambió solo el resto del archivo (textos, orden o formato).</Aviso>
            )}
        </>
    );
};

// Una tabla del lago: qué es, de dónde viene, sus datos y sus versiones. `fecha` es la versión pedida en la
// URL; vacía, la vigente.
const LagoTabla = ({ tabla, fecha, lago, versiones, onIr }) => {
    const [vista, setVista] = useState('datos');
    const { repositorio } = lago;
    const suyas = useMemo(() => versionesDe(tabla, versiones, repositorio), [tabla, versiones, repositorio]);
    const { origen, destino } = useMemo(() => relaciones(tabla, lago.tablas), [tabla, lago.tablas]);
    const fuentes = lago.fuentes.filter(({ id }) => tabla.fuentes?.includes(id));
    const capa = CAPAS.find(({ id }) => id === tabla.capa);

    // Una fecha sin versión propia muestra la que estaba vigente ese día.
    const posicion = fecha ? suyas.findIndex((version) => version.fecha <= fecha) : 0;
    const guardada = suyas[posicion];
    // Sin fecha en la URL se muestra lo que hay hoy; con fecha, siempre el archivo de ese día.
    const version = guardada && !fecha
        ? { ...guardada, ref: repositorio.rama, url: urlVigente(guardada.archivo, repositorio) }
        : guardada;
    const anterior = version && suyas[posicion + 1];
    const esVigente = posicion === 0;
    const nombre = nombreDescarga(tabla, version?.fecha);
    const archivo = version?.archivo || tabla.archivo;

    const ficha = [
        ['Unidad', tabla.unidad],
        ['Frecuencia', FRECUENCIAS[tabla.frecuencia]],
        // Período, filas y tamaño son los del archivo vigente: no valen para una versión pasada.
        ['Período', esVigente && tabla.desde && `${fechaLarga(tabla.desde)} a ${fechaLarga(tabla.hasta)}`],
        ['Filas', esVigente && tabla.filas && formatNumber(tabla.filas, 0)],
        ['Código en la fuente', tabla.codigo],
        ['Cálculo', tabla.formula],
        ['Tamaño', esVigente && tamano(tabla.bytes)]
    ].filter(([, valor]) => valor);

    return (
        <article className="lago-tabla">
            <button type="button" className="lago-volver" onClick={() => onIr()}>
                <ArrowLeft size={15} strokeWidth={2} aria-hidden="true" />
                Lago de datos
            </button>
            <header>
                <p className="lago-capa-nombre">{capa.label} · {capa.titulo}</p>
                <h2 className="regional-title">{tabla.nombre}</h2>
                {tabla.descripcion ? <p className="lago-descripcion">{tabla.descripcion}</p> : null}
            </header>

            <dl className="lago-ficha">
                <div>
                    <dt>{fuentes.length > 1 ? 'Fuentes' : 'Fuente'}</dt>
                    <dd>
                        {fuentes.length ? fuentes.map((fuente) => (
                            <span key={fuente.id} className="lago-fuente-enlace">
                                <a className="sources-link" href={fuente.enlace} target="_blank" rel="noreferrer" title={fuente.detalle}>
                                    {fuente.nombre}
                                    <ExternalLink size={12} strokeWidth={2} aria-hidden="true" />
                                </a>
                                {fuente.revisada ? <small>revisada el {fechaLarga(fuente.revisada)}</small> : null}
                            </span>
                        )) : 'Chileconomics'}
                    </dd>
                </div>
                {ficha.map(([titulo, valor]) => (
                    <div key={titulo}>
                        <dt>{titulo}</dt>
                        <dd>{valor}</dd>
                    </div>
                ))}
                <div className="is-ancho">
                    <dt>Archivo</dt>
                    <dd>
                        <a className="sources-link lago-ruta" href={`${repositorio.web}/blob/${version?.ref || repositorio.rama}/${archivo}`} target="_blank" rel="noreferrer">
                            {archivo}
                            <ExternalLink size={12} strokeWidth={2} aria-hidden="true" />
                        </a>
                    </dd>
                </div>
            </dl>

            <Relacionadas titulo="Sale de" tablas={origen} onIr={onIr} />
            <Relacionadas titulo="Se usa en" tablas={destino} onIr={onIr} />

            <div className="lago-barra">
                <Segmented ariaLabel="Qué ver" options={VISTAS} value={vista} onChange={setVista} />
                {suyas.length ? (
                    <label className="lago-select">
                        <span>Versión</span>
                        <select
                            value={version?.fecha || ''}
                            onChange={(event) => onIr(tabla.id, event.target.value === suyas[0].fecha ? '' : event.target.value)}
                        >
                            {version ? null : <option value="">Sin versión</option>}
                            {suyas.map((una, indice) => (
                                <option key={una.fecha} value={una.fecha}>
                                    {fechaLarga(una.fecha)}{indice === 0 ? ' (vigente)' : ''}
                                </option>
                            ))}
                        </select>
                    </label>
                ) : null}
            </div>

            {version && !esVigente ? (
                <p className="lago-pasada">
                    Estás viendo la tabla tal como estaba el {fechaLarga(fecha)}.{' '}
                    <button type="button" className="sources-section-link" onClick={() => onIr(tabla.id)}>Volver a la versión vigente</button>
                </p>
            ) : null}

            {!version ? (
                <Aviso>
                    {suyas.length
                        ? `No hay una versión guardada para esa fecha: la primera es del ${fechaLarga(suyas[suyas.length - 1].fecha)}.`
                        : 'No se pudo cargar la lista de versiones. Recarga la página para intentarlo de nuevo.'}
                </Aviso>
            ) : null}
            {version && vista === 'datos' ? <VistaDatos version={version} nombre={nombre} /> : null}
            {version && vista === 'cambios' && anterior ? <VistaCambios version={guardada} anterior={anterior} nombre={nombre} /> : null}
            {version && vista === 'cambios' && !anterior ? (
                <Aviso>
                    {suyas.length > 1 ? 'Es la primera versión guardada: no hay una anterior con la cual compararla.'
                        : `No ha cambiado desde que se guarda en el lago (${fechaLarga(version.fecha)}).`}
                </Aviso>
            ) : null}

            <p className="sources-footnote">
                Hay una versión por cada día en que la tabla cambió, tal como quedó al terminar ese día (hora UTC). Los
                datos se muestran como están en el archivo, sin redondear ni traducir sus columnas.
            </p>
        </article>
    );
};

export default LagoTabla;
