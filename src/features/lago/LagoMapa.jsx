import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { formatNumber } from '../../shared/utils/format';
import { ALTO_NODO, armarMapa, relacionesEnTexto, unidosA } from './mapa';

const ANCHO = 1000; // ancho del dibujo de las líneas; se estira al del mapa
const HUECO = 90; // espacio entre columnas, en las mismas unidades (lo repite .lago-mapa-columnas en lago.css)

// Mapa de cómo se arma una tabla o un tema: de izquierda a derecha, la copia de la fuente, los datos limpios y lo que publica el
// sitio. Cada línea es "sale de". Al pasar por una tabla se destaca todo su camino; al elegirla, se abre.
const LagoMapa = ({ ids, foco, lago, onIr }) => {
    const [abiertos, setAbiertos] = useState(() => new Set());
    const [marcado, setMarcado] = useState(null);
    const { columnas, lineas, alto } = useMemo(() => armarMapa(ids, lago, { abiertos, foco }), [ids, lago, abiertos, foco]);
    const relaciones = useMemo(() => relacionesEnTexto(lineas), [lineas]);
    const idMapa = useId();
    const destacados = useMemo(() => (marcado ? unidosA(marcado, lineas) : null), [marcado, lineas]);

    // En el celular el mapa no cabe entero: parte mostrando la tabla abierta.
    const mapa = useRef(null);
    useEffect(() => {
        const nodo = mapa.current?.querySelector('.is-foco')?.parentElement;
        if (!nodo) return;
        const [marco, suyo] = [mapa.current.getBoundingClientRect(), nodo.getBoundingClientRect()];
        mapa.current.scrollBy(suyo.left - marco.left - (marco.width - suyo.width) / 2, suyo.top - marco.top - (marco.height - suyo.height) / 2);
    }, [foco]);

    const anchoColumna = (ANCHO - HUECO * (columnas.length - 1)) / columnas.length;
    const trazo = ({ desde, hasta }) => {
        const x0 = desde.columna * (anchoColumna + HUECO) + anchoColumna;
        const x1 = hasta.columna * (anchoColumna + HUECO);
        const [y0, y1] = [desde.y + ALTO_NODO / 2, hasta.y + ALTO_NODO / 2];
        const medio = (x0 + x1) / 2;
        return `M${x0},${y0}C${medio},${y0} ${medio},${y1} ${x1},${y1}`;
    };
    const alternar = (clave) => {
        const nuevos = new Set(abiertos);
        if (!nuevos.delete(clave)) nuevos.add(clave);
        setAbiertos(nuevos);
        setMarcado(null);
    };

    return (
        <div className="lago-mapa" ref={mapa} role="region" aria-label="Mapa de relaciones" tabIndex={0}>
            <div className="lago-mapa-lienzo" style={{ '--columnas': columnas.length }} onPointerLeave={() => setMarcado(null)}>
                <div className="lago-mapa-columnas">
                    {columnas.map(({ indice, capa, titulo, texto, total }) => (
                        <p key={indice} className={`lago-mapa-titulo capa-${capa}`}><b className="lago-marca">{titulo}</b> {formatNumber(total, 0)}<small>{texto}</small></p>
                    ))}
                </div>
                <div className="lago-mapa-dibujo" style={{ height: alto }}>
                    <svg key={[...abiertos].join()} viewBox={`0 0 ${ANCHO} ${alto}`} preserveAspectRatio="none" aria-hidden="true">
                        {lineas.map((linea) => (
                            <path
                                key={linea.clave}
                                d={trazo(linea)}
                                className={destacados?.has(linea.desde.clave) && destacados.has(linea.hasta.clave) ? 'is-active' : undefined}
                            />
                        ))}
                    </svg>
                    <div className="lago-mapa-columnas">
                        {columnas.map(({ indice, capa, titulo, nodos }) => (
                            <ul key={indice} className={`capa-${capa}`} aria-label={titulo}>
                                {nodos.map((nodo) => {
                                    const { clave, nombre, tablas, esGrupo, abierto, y } = nodo;
                                    const estado = [
                                        'lago-nodo', esGrupo && 'es-grupo', clave === foco && 'is-foco',
                                        destacados && (destacados.has(clave) ? 'is-active' : 'is-apagado')
                                    ].filter(Boolean).join(' ');
                                    return (
                                        <li key={clave} style={{ top: y, height: ALTO_NODO }}>
                                            <button
                                                type="button"
                                                className={estado}
                                                aria-expanded={esGrupo ? abierto : undefined}
                                                aria-current={clave === foco ? 'true' : undefined}
                                                aria-describedby={relaciones.has(clave) ? `${idMapa}${clave}` : undefined}
                                                title={esGrupo ? `${nombre}: ${tablas.length} tablas` : `${nombre}\n${clave}`}
                                                onPointerEnter={() => setMarcado(clave)}
                                                onFocus={() => setMarcado(clave)}
                                                onBlur={() => setMarcado(null)}
                                                onClick={() => (esGrupo ? alternar(clave) : clave !== foco && onIr(clave))}
                                            >
                                                <span>{nombre}</span>
                                                {esGrupo
                                                    ? <small>{abierto ? <Minus size={11} aria-hidden="true" /> : <Plus size={11} aria-hidden="true" />}{formatNumber(tablas.length, 0)} tablas</small>
                                                    : <small>{clave.split('/').slice(1).join('/')}</small>}
                                            </button>
                                            {relaciones.has(clave) ? <span id={`${idMapa}${clave}`} className="sources-sr">{relaciones.get(clave)}</span> : null}
                                        </li>
                                    );
                                })}
                            </ul>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default LagoMapa;
