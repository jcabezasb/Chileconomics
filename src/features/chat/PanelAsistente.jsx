import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import Trazo from './Trazo';
import { ArrowRight, ArrowUp, Check, Square, X } from 'lucide-react';
import { formatNumber } from '../../shared/utils/format';
import { EJEMPLOS, useAsistente } from './asistenteContexto';
import { datosConsultados, formatoRespuesta, referenciasDe } from './formatoRespuesta';

// La librería de gráficos se descarga recién con la primera respuesta que trae uno.
const TrendChart = lazy(() => import('../../shared/components/TrendChart'));

const Enlace = ({ href, children, ...resto }) => (
    <a href={href} target="_blank" rel="noopener noreferrer" {...resto}>{children}</a>
);

const Partes = ({ partes }) => partes.map((parte, i) => {
    if (parte.cita) {
        return (
            <Enlace key={i} className="asistente-cita" href={parte.enlace} title={parte.detalle} aria-label={`Fuente ${parte.cita}: ${parte.detalle}`}>
                {parte.cita}
            </Enlace>
        );
    }
    return parte.negrita ? <strong key={i}>{parte.texto}</strong> : <span key={i}>{parte.texto}</span>;
});

// Cada bloque entra con un pequeño retraso (--i) para que la respuesta aparezca de a poco.
const Respuesta = ({ texto, documentos }) => formatoRespuesta(texto, documentos).map((bloque, i) => (
    bloque.tipo === 'lista'
        ? <ul key={i} style={{ '--i': i }}>{bloque.items.map((item, j) => <li key={j}><Partes partes={item} /></li>)}</ul>
        : <p key={i} style={{ '--i': i }}><Partes partes={bloque.partes} /></p>
));

// Las fuentes citadas, con el mismo número que en el texto. Si la respuesta no citó ninguna, los documentos que leyó.
const Fuentes = ({ texto, documentos = [] }) => {
    const referencias = referenciasDe(formatoRespuesta(texto, documentos));
    if (referencias.length) {
        return (
            <ol className="asistente-fuentes asistente-referencias" aria-label="Fuentes">
                {referencias.map((r) => <li key={r.cita}><span>{r.cita}</span> <Enlace href={r.enlace}>{r.detalle}</Enlace></li>)}
            </ol>
        );
    }
    if (!documentos.length) return null;
    return (
        <p className="asistente-fuentes">
            Documentos consultados:{' '}
            {documentos.map((d, i) => <span key={d.id}>{i ? '; ' : ''}<Enlace href={d.enlace}>{d.nombre_corto}</Enlace></span>)}
        </p>
    );
};

const decimalesPara = (puntos) => (Math.max(...puntos.map((p) => Math.abs(p.value))) >= 100 ? 0 : 1);

// Gráfico de una serie consultada: los mismos puntos de gold que leyó el asistente.
const Grafico = ({ grafico, onVerEnSitio }) => {
    const decimales = decimalesPara(grafico.puntos);
    const formato = (valor) => formatNumber(valor, decimales);
    return (
        <figure className="asistente-grafico">
            <figcaption className="asistente-grafico-cabecera">
                <div>
                    <span className="asistente-grafico-titulo">{grafico.titulo}</span>
                    {grafico.unidad ? <span className="asistente-grafico-unidad">({grafico.unidad})</span> : null}
                    {grafico.agrupacion ? <span className="asistente-grafico-unidad">· {grafico.agrupacion}</span> : null}
                </div>
                <button type="button" className="asistente-enlace" onClick={() => onVerEnSitio(grafico)}>
                    Ver en el sitio <ArrowRight size={14} aria-hidden="true" />
                </button>
            </figcaption>
            <Suspense fallback={<div style={{ height: 190 }} />}>
                <TrendChart
                    data={grafico.puntos}
                    color="var(--accent)"
                    height={190}
                    detailed
                    valueFormatter={formato}
                    averageFormatter={formato}
                    axisFormatter={formato}
                />
            </Suspense>
        </figure>
    );
};

// Lo que el asistente está haciendo, paso a paso: los terminados con ✓ y el actual girando.
const Pasos = ({ pasos }) => {
    const lista = pasos.length ? pasos : ['Conectando con el asistente'];
    return (
        <ol className="asistente-pasos" aria-label="Lo que está haciendo el asistente">
            {lista.map((paso, i) => {
                const actual = i === lista.length - 1;
                return (
                    <li key={`${i}-${paso}`} className={`asistente-paso${actual ? ' is-actual' : ''}`}>
                        {actual ? <span className="asistente-spinner" aria-hidden="true" /> : <Check size={14} aria-hidden="true" />}
                        <span>{paso}{actual ? '…' : ''}</span>
                    </li>
                );
            })}
        </ol>
    );
};

// Panel del asistente: aparece al centro de la pantalla, sobre el sitio, al estilo de un buscador.
const PanelAsistente = ({ onVerEnSitio }) => {
    const { activo, abierto, cerrar, mensajes, cargando, pasos, error, devuelta, enviar, detener, reiniciar } = useAsistente();
    const [borrador, setBorrador] = useState('');
    // Una pregunta detenida o que falló vuelve al cuadro, salvo que ya se esté escribiendo otra.
    const [devueltaVista, setDevueltaVista] = useState(devuelta);
    if (devuelta !== devueltaVista) {
        setDevueltaVista(devuelta);
        if (devuelta && !borrador.trim()) setBorrador(devuelta.texto);
    }
    const finRef = useRef(null);
    const entradaRef = useRef(null);
    const panelRef = useRef(null);
    const fondoRef = useRef(null);

    // Con el teclado del teléfono abierto, el panel ocupa solo la parte visible de la pantalla, para
    // que el campo y el botón Enviar queden sobre el teclado (Safari de iPhone no achica position:
    // fixed al abrir el teclado; visualViewport sí cambia). Issue #92.
    useEffect(() => {
        const viewport = window.visualViewport;
        const fondo = fondoRef.current;
        if (!abierto || !viewport || !fondo) return undefined;
        const ajustar = () => {
            fondo.style.setProperty('--asistente-alto', `${viewport.height}px`);
            fondo.style.setProperty('--asistente-arriba', `${viewport.offsetTop}px`);
        };
        ajustar();
        viewport.addEventListener('resize', ajustar);
        viewport.addEventListener('scroll', ajustar);
        return () => {
            viewport.removeEventListener('resize', ajustar);
            viewport.removeEventListener('scroll', ajustar);
        };
    }, [abierto]);

    // Mientras está abierto: Esc cierra, Tab recorre solo los controles del panel y, al cerrar, el foco
    // vuelve al botón que lo abrió.
    useEffect(() => {
        if (!abierto) return undefined;
        const anterior = document.activeElement;
        // En pantallas táctiles no se enfoca el campo al abrir: eso abriría el teclado y taparía las
        // preguntas de ejemplo (issue #92). El foco va al panel, para que Esc y Tab sigan funcionando.
        if (window.matchMedia?.('(pointer: coarse)').matches) panelRef.current?.focus();
        else entradaRef.current?.focus();
        const alTeclear = (event) => {
            if (event.key === 'Escape') cerrar();
            if (event.key !== 'Tab' || !panelRef.current) return;
            const controles = [...panelRef.current.querySelectorAll('button:not(:disabled), textarea, [href]')];
            if (!controles.length) return;
            const primero = controles[0];
            const ultimo = controles[controles.length - 1];
            if (event.shiftKey && (document.activeElement === primero || !panelRef.current.contains(document.activeElement))) {
                event.preventDefault();
                ultimo.focus();
            } else if (!event.shiftKey && document.activeElement === ultimo) {
                event.preventDefault();
                primero.focus();
            }
        };
        window.addEventListener('keydown', alTeclear);
        document.body.classList.add('asistente-abierto');
        return () => {
            window.removeEventListener('keydown', alTeclear);
            document.body.classList.remove('asistente-abierto');
            if (anterior instanceof HTMLElement && document.contains(anterior)) anterior.focus();
        };
    }, [abierto, cerrar]);

    useEffect(() => {
        finRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
    }, [mensajes, pasos, error]);

    if (!activo || !abierto) return null;

    const mandar = (texto) => {
        if (!texto.trim() || cargando) return;
        enviar(texto);
        setBorrador('');
    };
    const verEnSitio = (grafico) => {
        cerrar();
        onVerEnSitio(grafico);
    };

    return (
        <div ref={fondoRef} className="asistente-fondo" onMouseDown={(event) => { if (event.target === event.currentTarget) cerrar(); }}>
            <section ref={panelRef} className="asistente-panel" role="dialog" tabIndex={-1} aria-modal="true" aria-label="Asistente de datos">
                <header className="asistente-cabecera">
                    <div className="asistente-marca">
                        <Trazo />
                        <span>Pregúntale a los datos</span>
                    </div>
                    <div className="asistente-acciones">
                        {mensajes.length ? (
                            <button type="button" className="asistente-pildora" onClick={reiniciar}>Nueva conversación</button>
                        ) : null}
                        <kbd className="asistente-tecla">Esc</kbd>
                        <button type="button" className="asistente-cerrar" onClick={cerrar} aria-label="Cerrar">
                            <X size={18} aria-hidden="true" />
                        </button>
                    </div>
                </header>

                <div className="asistente-cuerpo" aria-live="polite">
                    {!mensajes.length && !cargando ? (
                        <div className="asistente-vacio">
                            <p className="asistente-vacio-titulo">¿Qué quieres saber de la economía chilena?</p>
                            <p className="asistente-vacio-texto">
                                Responde con los datos del sitio: inflación, crecimiento, empleo, regiones, dólar, tasas,
                                finanzas públicas y proyecciones. Si preguntas por una tendencia, te muestra el gráfico; si preguntas
                                por qué, cita informes oficiales.
                            </p>
                            <div className="asistente-ejemplos">
                                {EJEMPLOS.map((ejemplo) => (
                                    <button key={ejemplo} type="button" className="asistente-pildora" onClick={() => mandar(ejemplo)} disabled={cargando}>
                                        {ejemplo}
                                    </button>
                                ))}
                            </div>
                        </div>
                    ) : null}

                    {mensajes.map((mensaje, i) => (mensaje.rol === 'usuario' ? (
                        <p key={i} className="asistente-pregunta">{mensaje.texto}</p>
                    ) : (
                        <article key={i} className={`asistente-respuesta${mensaje.nuevo ? ' is-nueva' : ''}`}>
                            <div className="asistente-respuesta-texto"><Respuesta texto={mensaje.texto} documentos={mensaje.documentos} /></div>
                            {(mensaje.graficos || []).map((grafico) => (
                                <Grafico key={grafico.clave} grafico={grafico} onVerEnSitio={verEnSitio} />
                            ))}
                            {datosConsultados(mensaje.consultas).length ? (
                                <p className="asistente-fuentes">Datos consultados: {datosConsultados(mensaje.consultas).join(', ')}</p>
                            ) : null}
                            <Fuentes texto={mensaje.texto} documentos={mensaje.documentos} />
                        </article>
                    )))}

                    {cargando ? <Pasos pasos={pasos} /> : null}
                    {error ? <div className="asistente-error" role="alert">{error}</div> : null}
                    <div ref={finRef} />
                </div>

                <form
                    className="asistente-formulario"
                    onSubmit={(event) => {
                        event.preventDefault();
                        mandar(borrador);
                    }}
                >
                    <textarea
                        ref={entradaRef}
                        className="asistente-entrada"
                        value={borrador}
                        onChange={(event) => setBorrador(event.target.value)}
                        onKeyDown={(event) => {
                            if (event.key === 'Enter' && !event.shiftKey) {
                                event.preventDefault();
                                mandar(borrador);
                            }
                        }}
                        placeholder={mensajes.length ? 'Pregunta algo más…' : 'Escribe tu pregunta…'}
                        rows={1}
                        maxLength={1000}
                        aria-label="Tu pregunta"
                    />
                    {/* Mientras responde, el botón de enviar pasa a ser el de detener. Con key son dos botones distintos: si React
                        reusara el mismo, el clic en Detener terminaría enviando la pregunta que vuelve al cuadro. */}
                    {cargando ? (
                        <button key="detener" type="button" className="asistente-enviar" onClick={detener} aria-label="Detener la respuesta" title="Detener">
                            <Square size={14} fill="currentColor" aria-hidden="true" />
                        </button>
                    ) : (
                        <button key="enviar" type="submit" className="asistente-enviar" disabled={!borrador.trim()} aria-label="Enviar">
                            <ArrowUp size={18} aria-hidden="true" />
                        </button>
                    )}
                </form>
                <p className="asistente-aviso">
                    Respuestas generadas con IA a partir de los datos del sitio; pueden tener errores. Las preguntas se envían a un
                    proveedor externo de IA (vía OpenRouter), que puede guardarlas o usarlas para entrenar, y Chileconomics las guarda hasta
                    30 días después de la última de la conversación, para mejorar el chat (algunas aparecen, sin nombre, en una
                    revisión pública semanal): no escribas datos personales.
                </p>
            </section>
        </div>
    );
};

export default PanelAsistente;
