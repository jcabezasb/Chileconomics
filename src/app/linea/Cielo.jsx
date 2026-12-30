import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown } from 'lucide-react';
import { useAsistente } from '../../features/chat/asistenteContexto';
import Linea from './Linea';
import { alturas, fechaDe, formatearCifra, indiceEn, periodo } from './lineaView';

const ARRASTRE_MINIMO = 0.01; // fracción del ancho: menos que esto es un clic, no un período
const SIN_ELEGIR = { punto: null, ancla: null, listo: false };
const SALTOS = { ArrowLeft: -1, ArrowRight: 1, Home: -Infinity, End: Infinity };

// En la portada, la curva llega más arriba para cruzar el nombre del sitio.
const TECHO = { portada: 0.2, cifras: 0.5, pagina: 0.3 };
const ESPERA_PORTADA = 500; // ms: al entrar al sitio, la curva parte cuando la página ya se ve
const BAJADA = 0.35; // fracción de la pantalla que hay que bajar para pasar de la portada a las cifras

// true cuando ya se bajó lo suficiente para cambiar el nombre del sitio por las cifras.
const useCifras = (portada) => {
    const [cifras, setCifras] = useState(false);
    useEffect(() => {
        if (!portada) return undefined;
        const alBajar = () => setCifras(window.scrollY > window.innerHeight * BAJADA);
        alBajar();
        window.addEventListener('scroll', alBajar, { passive: true });
        return () => window.removeEventListener('scroll', alBajar);
    }, [portada]);
    return portada && cifras;
};

// Encabezado de todas las páginas: el nombre, la última cifra y la curva de su serie. Se mantiene montado al navegar,
// así la curva se transforma de una página a otra. Al pasar por la curva se lee cada fecha; al arrastrar (o con
// Mayúsculas + flechas) se elige un período y se puede preguntar por él. En la portada parte con el nombre del sitio, que
// la curva cruza; al bajar, la misma curva pasa a ser el fondo de las cifras.
const Cielo = ({ titulo, serie, portada, theme, children }) => {
    const { puntos } = serie;
    const curva = useMemo(() => alturas(puntos), [puntos]);
    const { activo, abrir, cargando } = useAsistente();
    const [eleccion, setEleccion] = useState(SIN_ELEGIR);
    const [serieVista, setSerieVista] = useState(serie.clave);
    if (serieVista !== serie.clave) {
        setSerieVista(serie.clave);
        setEleccion(SIN_ELEGIR);
    }
    const arrastrando = useRef(false);
    const sumergido = useRef(null);
    const recortar = useCallback((poligono) => {
        if (sumergido.current) sumergido.current.style.clipPath = poligono;
    }, []);
    const cifras = useCifras(portada);
    const vista = portada ? (cifras ? 'cifras' : 'portada') : 'pagina';

    const conSerie = puntos.length > 1;
    const ultimo = puntos.length - 1;
    const { punto, ancla, listo } = eleccion;
    const fraccion = (indice) => indice / ultimo;
    const hayPeriodo = conSerie && ancla !== null && ancla !== punto;
    const elegido = hayPeriodo ? periodo(serie, ancla, punto) : null;
    const extremos = hayPeriodo ? [fraccion(Math.min(ancla, punto)), fraccion(Math.max(ancla, punto))] : null;
    const leido = puntos[punto ?? ultimo];

    const bajoElPuntero = (event) => {
        const caja = event.currentTarget.getBoundingClientRect();
        return indiceEn((event.clientX - caja.left) / caja.width, puntos.length);
    };
    const eventos = conSerie ? {
        onPointerDown: (event) => {
            const indice = bajoElPuntero(event);
            arrastrando.current = true;
            event.currentTarget.setPointerCapture(event.pointerId);
            setEleccion({ punto: indice, ancla: indice, listo: false });
        },
        onPointerMove: (event) => {
            if (!arrastrando.current && listo) return;
            const indice = bajoElPuntero(event);
            setEleccion((actual) => (arrastrando.current
                ? { ...actual, punto: Math.abs(fraccion(indice) - fraccion(actual.ancla)) < ARRASTRE_MINIMO ? actual.ancla : indice }
                : { punto: indice, ancla: null, listo: false }));
        },
        onPointerUp: () => {
            arrastrando.current = false;
            setEleccion((actual) => (actual.ancla === actual.punto ? { ...actual, ancla: null } : { ...actual, listo: true }));
        },
        onPointerCancel: () => {
            arrastrando.current = false;
            setEleccion(SIN_ELEGIR);
        },
        onPointerLeave: () => {
            if (!arrastrando.current && !listo) setEleccion(SIN_ELEGIR);
        },
        onBlur: () => {
            if (!arrastrando.current && !listo) setEleccion(SIN_ELEGIR);
        },
        onKeyDown: (event) => {
            if (event.key === 'Escape') setEleccion(SIN_ELEGIR);
            if (!(event.key in SALTOS)) return;
            event.preventDefault();
            const antes = punto ?? ultimo;
            const siguiente = Math.max(0, Math.min(ultimo, antes + SALTOS[event.key]));
            setEleccion(event.shiftKey ? { punto: siguiente, ancla: ancla ?? antes, listo: true } : { punto: siguiente, ancla: null, listo: false });
        },
        role: 'slider',
        tabIndex: 0,
        'aria-label': `${serie.detalle}. Flechas para recorrer las fechas; con Mayúsculas se elige un período.`,
        'aria-valuemin': 0,
        'aria-valuemax': ultimo,
        'aria-valuenow': punto ?? ultimo,
        'aria-valuetext': elegido ? elegido.valores : `${fechaDe(serie, leido)}: ${formatearCifra(serie, leido.value)}`
    } : {};

    // Al cambiar de página el foco pasa a su título: el lector de pantalla la anuncia y Tab sigue desde arriba.
    const encabezado = useRef(null);
    const pagina = portada ? '' : titulo;
    const anterior = useRef(pagina);
    useEffect(() => {
        if (anterior.current === pagina) return;
        anterior.current = pagina;
        encabezado.current?.focus({ preventScroll: true });
    }, [pagina]);

    const Titulo = portada ? 'h2' : 'h1';
    return (
        <div className={`escena es-${vista}${serie.clave ? '' : ' sin-serie'}`}>
        <section className="cielo">
            {portada ? (
                <>
                    <h1 className="rotulo" ref={encabezado} tabIndex={-1}><span>Chile</span><span>conomics</span></h1>
                    <div className="rotulo es-sumergido" ref={sumergido} aria-hidden="true"><span>Chile</span><span>conomics</span></div>
                </>
            ) : null}
            <div className={`cielo-curva${conSerie ? ' se-recorre' : ''}`} {...eventos}>
                <Linea
                    curva={curva}
                    conDatos={conSerie}
                    espera={portada ? ESPERA_PORTADA : 0}
                    cursor={punto === null ? null : fraccion(punto)}
                    rango={extremos}
                    techo={TECHO[vista]}
                    onForma={portada ? recortar : undefined}
                    theme={theme}
                />
            </div>
            <div className="cielo-titular" key={portada ? 'cifras' : titulo}>
                <Titulo ref={portada ? undefined : encabezado} tabIndex={portada ? undefined : -1}>{titulo}</Titulo>
                {serie.clave ? (
                    <>
                        <span className="cielo-cifra">{leido ? <Cifra serie={serie} valor={leido.value} /> : '—'}</span>
                        <p>{serie.detalle}{leido ? `, ${fechaDe(serie, leido)}` : ''}</p>
                    </>
                ) : null}
            </div>
            {children}
            {elegido && listo ? (
                <div className="cielo-periodo" style={{ '--centro': `${((extremos[0] + extremos[1]) / 2) * 100}%` }}>
                    <span className="cielo-periodo-valores">{elegido.valores}</span>
                    {activo ? (
                        <button type="button" onClick={() => abrir(elegido.pregunta)} disabled={cargando}>{elegido.pregunta}</button>
                    ) : null}
                </div>
            ) : null}
            {conSerie && !hayPeriodo && vista !== 'portada' ? <span className="cielo-pista">Arrastra sobre la línea para ver un período</span> : null}
            {vista === 'portada' ? (
                <div className="cielo-pie">
                    <p>{leido ? `La línea: ${serie.nombre.toLowerCase()}, ${fechaDe(serie, leido)}, ${formatearCifra(serie, leido.value)}` : ''}</p>
                    <button type="button" onClick={() => window.scrollTo({ top: window.innerHeight * 0.7, behavior: 'smooth' })}>
                        Ver las cifras <ArrowDown size={16} aria-hidden="true" />
                    </button>
                </div>
            ) : null}
        </section>
        </div>
    );
};

// El número grande, con su unidad más chica.
const Cifra = ({ serie: { antes, despues, ...formato }, valor }) => (
    <>
        {antes ? <small className="es-antes">{antes.trim()}</small> : null}
        {formatearCifra(formato, valor)}
        {despues ? <small>{despues}</small> : null}
    </>
);

export default Cielo;
