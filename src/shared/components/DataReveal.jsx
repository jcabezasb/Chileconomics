import { useEffect, useRef, useState } from 'react';
import { AsciiReveal } from '../../vendor/ascii-reveal/index.js';
import '../../styles/dataReveal.css';

// En celular o con "reducir movimiento" el texto no se revuelve: se mantiene el brillo mientras
// cargan los datos y, al llegar, el contenido aparece tal cual, sin decodificarse, también al cambiar
// de pestaña, rango o período (issue #93).
const SIN_EFECTO = '(max-width: 768px), (prefers-reduced-motion: reduce)';
const sinEfecto = () => typeof window !== 'undefined' && Boolean(window.matchMedia?.(SIN_EFECTO).matches);

// Efecto de carga de las secciones de Datos (ascii-reveal, estilo dither): mientras `loading` es
// verdadero se ve un brillo de caracteres; cuando llegan los datos, el contenido se decodifica en su
// lugar. Cada vez que cambia algo de `replayOn` (pestaña, rango, período...) se vuelve a decodificar,
// partiendo desde donde se hizo clic.
//
// Dentro del contenido se pueden marcar elementos:
// - data-ascii="surface": tarjetas y paneles (aparecen con un marco de puntos).
// - data-ascii="skip": se dejan quietos, por ejemplo las barras de botones.
const DataReveal = ({ loading = false, replayOn = [], className = '', children }) => {
    const reveal = useRef(null);
    const origin = useRef('center');
    const [simple] = useState(sinEfecto);

    // El efecto parte dos cuadros después de dibujar los datos: si arranca en el mismo cuadro pesado
    // de los gráficos, la librería lo salta (protección para equipos lentos).
    // Al volver a cargar se reinicia (durante el render, comparando con el valor anterior de `loading`).
    const [settled, setSettled] = useState(false);
    const [wasLoading, setWasLoading] = useState(loading);
    if (wasLoading !== loading) {
        setWasLoading(loading);
        if (loading) setSettled(false);
    }
    useEffect(() => {
        if (loading) return undefined;
        let frame = requestAnimationFrame(() => {
            frame = requestAnimationFrame(() => setSettled(true));
        });
        return () => cancelAnimationFrame(frame);
    }, [loading]);

    // Cada cambio vuelve a decodificar el contenido (no al cargar: de eso se encarga `loading`).
    const replayKey = JSON.stringify(replayOn);
    const lastKey = useRef(replayKey);
    useEffect(() => {
        if (replayKey === lastKey.current) return;
        lastKey.current = replayKey;
        if (settled && !simple) reveal.current?.reveal({ origin: origin.current });
    }, [replayKey, settled, simple]);

    const rememberClick = (event) => {
        if (event.clientX) origin.current = { x: event.clientX, y: event.clientY };
    };

    // Sin efecto: el brillo solo mientras carga; después, el contenido directo.
    if (simple && settled) {
        return <div className={`data-reveal ${className}`.trim()}>{children}</div>;
    }

    return (
        <AsciiReveal
            ref={reveal}
            preset="dither"
            loading={!settled}
            lazy={false}
            className={`data-reveal ${className}`.trim()}
            onClickCapture={rememberClick}
        >
            {children}
        </AsciiReveal>
    );
};

export default DataReveal;
