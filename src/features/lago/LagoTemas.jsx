import { Fragment, useMemo, useRef } from 'react';
import { flushSync } from 'react-dom';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { formatNumber } from '../../shared/utils/format';
import { CAPAS } from './lagoView';
import { cuadritos, mapaDeTemas } from './mapa';

const TABLAS_ANCHO = 200; // en el celular, un tema con una capa más grande que esto ocupa la fila entera

const cuantas = (cantidad) => (cantidad === 1 ? '1 tabla' : `${formatNumber(cantidad, 0)} tablas`);

// Aplica el cambio dejando que cada bloque viaje a su nuevo lugar (movimiento.css). Donde el navegador no sabe hacerlo, o si el
// visitante prefiere menos movimiento, cambia de una vez.
const conMovimiento = (cambio) => {
    const quieto = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (quieto || !document.startViewTransition) cambio();
    else document.startViewTransition(cambio);
};

const Cuadritos = ({ porCapa }) => (
    <span className="lago-cuadritos" aria-hidden="true">
        {porCapa.filter(({ tablas }) => tablas.length).map(({ id, tablas }) => {
            const { ancho, alto, trazo } = cuadritos(tablas.length);
            return <svg key={id} className={`capa-${id}`} width={ancho} height={alto} viewBox={`0 0 ${ancho} ${alto}`}><path d={trazo} /></svg>;
        })}
    </span>
);

// Lo que hay dentro de un tema: sus tablas en orden, de la copia de la fuente a lo que muestra el sitio.
const Detalle = ({ tema, porCapa, vecinos, onCerrar, onElegir, onAbrir }) => (
    <div className="lago-tema-detalle aparece">
        <div className="lago-tema-acciones">
            <button type="button" className="lago-boton" onClick={onCerrar}>
                <ArrowLeft size={14} strokeWidth={2} aria-hidden="true" />
                Volver al mapa
            </button>
            <button type="button" className="lago-boton is-principal" onClick={() => onAbrir(`tema/${tema.id}`)}>
                Ver todos los datos
                <ArrowRight size={14} strokeWidth={2} aria-hidden="true" />
            </button>
        </div>
        <p className="lago-descripcion">{tema.descripcion}</p>
        <div className="lago-tema-capas">
            {porCapa.map(({ id, label, titulo, tablas }, i) => (
                <Fragment key={id}>
                    {i ? <ArrowRight className="lago-tema-flecha" size={16} aria-hidden="true" /> : null}
                    <section className={`lago-tema-capa capa-${id}`} aria-label={label}>
                        <h3>{label} <small>{titulo} · {cuantas(tablas.length)}</small></h3>
                        <ul>
                            {tablas.map((tabla) => (
                                <li key={tabla.id}><button type="button" onClick={() => onAbrir(tabla.id)}>{tabla.nombre}</button></li>
                            ))}
                        </ul>
                    </section>
                </Fragment>
            ))}
        </div>
        {vecinos.length ? (
            <p className="lago-otras">
                Comparte tablas con:{' '}
                {vecinos.map(({ tema: otro, cantidad }) => (
                    <button key={otro.id} type="button" onClick={() => onElegir(otro.id)}>{otro.nombre} ({formatNumber(cantidad, 0)})</button>
                ))}
            </p>
        ) : null}
    </div>
);

// Mapa del lago: un bloque por tema, con un cuadrito por tabla del color de su capa. Al elegir uno se abre en su lugar.
const LagoTemas = ({ lago, elegido, onElegir, onAbrir }) => {
    const mapa = useMemo(() => mapaDeTemas(lago), [lago]);
    const lista = useRef(null);

    // `sigue` es el tema que queda a la vista y con el foco: el que se abrió o el que se acaba de cerrar.
    const elegir = (nuevo, sigue = nuevo) => conMovimiento(() => {
        flushSync(() => onElegir(nuevo));
        const bloque = lista.current?.querySelector(`[data-tema="${sigue}"]`);
        const { top } = bloque.getBoundingClientRect();
        if (top < 0 || top > window.innerHeight / 2) bloque.scrollIntoView({ block: 'start', behavior: 'instant' });
        bloque.querySelector('button').focus({ preventScroll: true });
    });

    return (
        <section className="lago-bloque" aria-label="Mapa de temas">
            <div className="lago-leyenda">
                <h2>Por tema</h2>
                <p>
                    {CAPAS.map(({ id, label, titulo }) => <span key={id} className={`lago-marca capa-${id}`}>{label}: {titulo.toLowerCase()}</span>)}
                    <span>Cada cuadrito es una tabla</span>
                </p>
            </div>
            <ul className="lago-temas" ref={lista}>
                {mapa.map(({ tema, tablas, vecinos }) => {
                    const abierto = tema.id === elegido;
                    const porCapa = CAPAS.map((capa) => ({ ...capa, tablas: tablas.filter((tabla) => tabla.capa === capa.id) }));
                    const clase = [abierto && 'is-abierto', porCapa.some((capa) => capa.tablas.length > TABLAS_ANCHO) && 'es-ancho'].filter(Boolean).join(' ');
                    const cerrar = () => elegir(null, tema.id);
                    return (
                        <li key={tema.id} data-tema={tema.id} className={clase || undefined} style={{ viewTransitionName: `tema-${tema.id}` }}>
                            <button type="button" className="lago-tema" aria-expanded={abierto} onClick={() => (abierto ? cerrar() : elegir(tema.id))}>
                                <b>{tema.nombre}</b>
                                <small>{cuantas(tablas.length)}</small>
                                {abierto ? null : <Cuadritos porCapa={porCapa} />}
                            </button>
                            {abierto ? <Detalle tema={tema} porCapa={porCapa} vecinos={vecinos} onCerrar={cerrar} onElegir={elegir} onAbrir={onAbrir} /> : null}
                        </li>
                    );
                })}
            </ul>
        </section>
    );
};

export default LagoTemas;
