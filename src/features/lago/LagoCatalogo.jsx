import { useMemo, useState } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import { formatNumber } from '../../shared/utils/format';
import { CAPAS, fechaLarga, filtrarTablas, formatoDe, resumenCapas, tamano, versionesDe } from './lagoView';
import { tablasDeTema } from './mapa';

const POR_PAGINA = 50;
const EMPTY = '—';

// Los temas del lago, con cuántas tablas tiene cada uno en cada capa.
const Temas = ({ temas, tablas, onAbrir }) => (
    <section className="lago-bloque" aria-label="Temas">
        <h3>Por tema</h3>
        <ul className="lago-temas">
            {temas.map((tema) => {
                const suyas = tablasDeTema(tema, tablas);
                return (
                    <li key={tema.id}>
                        <button type="button" onClick={() => onAbrir(`tema/${tema.id}`)}>
                            <b>{tema.nombre}</b>
                            <span>{tema.descripcion}</span>
                            <small>
                                {CAPAS.map(({ id, label }) => `${label} ${formatNumber(suyas.filter(({ capa }) => capa === id).length, 0)}`).join(' → ')}
                            </small>
                        </button>
                    </li>
                );
            })}
        </ul>
    </section>
);

// Catálogo: las tres capas arriba (se elige una), buscador y filtro por fuente, y la lista de tablas.
const LagoCatalogo = ({ lago, versiones, filtros, onFiltrar, onAbrir }) => {
    const { tablas, fuentes, repositorio } = lago;
    const capas = useMemo(() => resumenCapas(tablas), [tablas]);
    const encontradas = useMemo(() => filtrarTablas(tablas, filtros), [tablas, filtros]);
    const nombres = useMemo(() => Object.fromEntries(fuentes.map((fuente) => [fuente.id, fuente.nombre])), [fuentes]);

    // "Mostrar más" vuelve a empezar cada vez que cambian los filtros.
    const [visibles, setVisibles] = useState({ filtros, cantidad: POR_PAGINA });
    const cantidad = visibles.filtros === filtros ? visibles.cantidad : POR_PAGINA;
    const cambiar = (cambio) => onFiltrar({ ...filtros, ...cambio });

    return (
        <>
            <Temas temas={lago.temas || []} tablas={tablas} onAbrir={onAbrir} />
            <h3 className="lago-subtitulo">Todas las tablas</h3>
            <div className="lago-capas" role="group" aria-label="Capa del lago">
                {capas.map(({ id, label, titulo, texto, cantidad: total, bytes }, indice) => (
                    <div key={id} className="lago-capa-paso">
                        {indice ? <ArrowRight className="lago-capa-flecha" size={16} aria-hidden="true" /> : null}
                        <button
                            type="button"
                            className={`lago-capa${filtros.capa === id ? ' is-active' : ''}`}
                            aria-pressed={filtros.capa === id}
                            onClick={() => cambiar({ capa: id })}
                        >
                            <span className="lago-capa-nombre">{label}</span>
                            <b>{titulo}</b>
                            <span className="lago-capa-texto">{texto}</span>
                            <span className="lago-capa-cuenta">{formatNumber(total, 0)} tablas · {tamano(bytes)}</span>
                        </button>
                    </div>
                ))}
            </div>

            <div className="lago-filtros">
                <label className="lago-buscar">
                    <Search size={15} strokeWidth={2} aria-hidden="true" />
                    <span className="sources-sr">Buscar una tabla</span>
                    <input
                        type="search"
                        placeholder="Buscar: dólar, IPC, F073…"
                        value={filtros.busqueda}
                        onChange={(event) => cambiar({ busqueda: event.target.value })}
                    />
                </label>
                <label className="lago-select">
                    <span className="sources-sr">Fuente</span>
                    <select value={filtros.fuente} onChange={(event) => cambiar({ fuente: event.target.value })}>
                        <option value="">Todas las fuentes</option>
                        {fuentes.map(({ id, nombre }) => <option key={id} value={id}>{nombre}</option>)}
                    </select>
                </label>
                <span className="lago-cuenta" aria-live="polite">
                    {encontradas.length === 1 ? '1 tabla' : `${formatNumber(encontradas.length, 0)} tablas`}
                </span>
            </div>

            {encontradas.length ? (
                <div className="sources-table-wrap">
                    <table className="sources-table lago-lista">
                        <thead>
                            <tr>
                                <th scope="col">Tabla</th>
                                <th scope="col">Fuente</th>
                                <th scope="col">Período</th>
                                <th scope="col">Formato</th>
                                <th scope="col">Último cambio</th>
                                <th scope="col" className="is-num">Versiones</th>
                            </tr>
                        </thead>
                        <tbody>
                            {encontradas.slice(0, cantidad).map((tabla) => {
                                const suyas = versionesDe(tabla, versiones, repositorio);
                                return (
                                    <tr key={tabla.id}>
                                        <th scope="row">
                                            <button type="button" className="lago-abrir" onClick={() => onAbrir(tabla.id)}>
                                                {tabla.nombre}
                                            </button>
                                            <small><code>{tabla.id}</code></small>
                                        </th>
                                        <td data-label="Fuente" className="lago-fuente">
                                            {tabla.fuentes?.map((fuente) => nombres[fuente]).join(', ') || 'Chileconomics'}
                                        </td>
                                        <td data-label="Período">
                                            {tabla.desde ? `${tabla.desde.slice(0, 4)}–${tabla.hasta.slice(0, 4)}` : EMPTY}
                                        </td>
                                        <td data-label="Formato">{formatoDe(tabla.archivo).toUpperCase()} · {tamano(tabla.bytes)}</td>
                                        <td data-label="Último cambio">{fechaLarga(suyas[0]?.fecha) || EMPTY}</td>
                                        <td data-label="Versiones" className="is-num">{suyas.length ? formatNumber(suyas.length, 0) : EMPTY}</td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            ) : (
                <p className="lago-vacio">Ninguna tabla de esta capa coincide con la búsqueda.</p>
            )}

            {encontradas.length > cantidad ? (
                <button type="button" className="lago-boton lago-mas" onClick={() => setVisibles({ filtros, cantidad: cantidad + POR_PAGINA })}>
                    Mostrar más ({formatNumber(encontradas.length - cantidad, 0)} restantes)
                </button>
            ) : null}

            <p className="sources-footnote">
                Los archivos están en el{' '}
                <a className="sources-link" href={`${repositorio.web}/tree/${repositorio.rama}/data`} target="_blank" rel="noreferrer">
                    repositorio público del proyecto
                </a>. Se revisan varias veces al día y se guarda una versión nueva solo cuando la fuente cambia algo.
            </p>
        </>
    );
};

export default LagoCatalogo;
