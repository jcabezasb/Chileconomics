import { useCallback, useEffect, useRef } from 'react';
import { densidadEn, hayPunto } from '../../shared/charts/trama';
import { MUESTRAS, transicion, valorEn } from './lineaView';

const TRAMA = { ancha: 6, angosta: 5 }; // px entre puntos de la trama, según el ancho de la pantalla
const ALCANCE_CURSOR = 9000; // qué tan ancho es el realce de la trama alrededor del cursor
const quieto = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Dibuja un cuadro. `d` guarda la forma actual y, si hay un cambio en curso, desde dónde y cuándo partió.
const pintar = (canvas, d, { curva, cursor, rango, techo, onForma }) => {
    const { clientWidth: ancho, clientHeight: alto } = canvas;
    if (!ancho) return;
    if (d.desde) {
        const paso = transicion([...d.desde, d.techoDesde], [...curva, techo], quieto() ? Infinity : performance.now() - d.inicio);
        d.techo = paso.curva.pop();
        d.actual = paso.curva;
        if (paso.lista) d.desde = null;
    }

    const nitidez = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(ancho * nitidez) || canvas.height !== Math.round(alto * nitidez)) {
        canvas.width = Math.round(ancho * nitidez);
        canvas.height = Math.round(alto * nitidez);
    }
    const g = canvas.getContext('2d');
    g.setTransform(nitidez, 0, 0, nitidez, 0, 0);
    g.clearRect(0, 0, ancho, alto);
    const estilo = getComputedStyle(canvas);
    const [acento, tinta, fondo] = ['--accent', '--text-primary', '--bg-primary'].map((nombre) => estilo.getPropertyValue(nombre));
    const arriba = alto * d.techo;
    const abajo = alto * 0.9;
    const y = (x) => abajo - valorEn(d.actual, x / ancho) * (abajo - arriba);
    const xCursor = cursor === null ? null : cursor * ancho;
    const [x0, x1] = rango ? rango.map((fraccion) => fraccion * ancho) : [0, ancho];

    // La trama
    const separacion = ancho < 760 ? TRAMA.angosta : TRAMA.ancha;
    g.fillStyle = acento;
    for (let x = 0; x < ancho; x += separacion) {
        const inicio = y(x);
        const realce = xCursor === null ? 0 : Math.exp(-((x - xCursor) ** 2) / ALCANCE_CURSOR) * 0.42;
        g.globalAlpha = x >= x0 && x <= x1 ? 0.85 : 0.2;
        for (let fila = Math.ceil(inicio / separacion) + 1; fila * separacion < alto; fila += 1) {
            const lejania = Math.min(1, (fila * separacion - inicio) / (alto - arriba));
            const densidad = densidadEn(lejania) + realce * (1 - lejania);
            if (hayPunto(densidad, Math.round(x / separacion), fila)) g.fillRect(x, fila * separacion, 2, 2);
        }
    }

    // La línea. Si algo más usa su forma (las letras de la portada), un borde del color del fondo la separa de lo que cruza.
    const borde = [];
    for (let x = 0; x <= ancho + 2; x += 2) borde.push([x, y(x)]);
    onForma?.(`polygon(${borde.map(([x, altura]) => `${x}px ${altura.toFixed(1)}px`).join(',')},100% 100%,0 100%)`);
    g.globalAlpha = 1;
    g.lineJoin = 'round';
    g.beginPath();
    borde.forEach(([x, altura]) => g.lineTo(x, altura));
    [...(onForma ? [[fondo, 9]] : []), [acento, 2.5]].forEach(([color, grosor]) => {
        g.strokeStyle = color;
        g.lineWidth = grosor;
        g.stroke();
    });

    // El cursor o los extremos del período
    g.fillStyle = tinta;
    if (rango) [x0, x1].forEach((x) => g.fillRect(x - 0.5, y(x), 1, alto));
    else if (xCursor !== null) {
        g.fillRect(xCursor - 0.5, y(xCursor), 1, alto);
        g.beginPath();
        g.arc(xCursor, y(xCursor), 6, 0, 7);
        g.fillStyle = fondo;
        g.fill();
        g.strokeStyle = tinta;
        g.stroke();
    }
};

// La curva y su trama de puntos en un canvas (son miles de marcas: en SVG sería lento). Cuando cambia `curva` o `techo`,
// pasa de la forma anterior a la nueva. `cursor` y `rango` van de 0 a 1; `techo` es la altura del máximo en la pantalla.
// `espera` son los ms que la primera curva con datos aguarda, plana, antes de moverse.
// `onForma` recibe en cada cuadro la zona bajo la línea, como un polígono de CSS.
const Linea = ({ curva, conDatos, espera = 0, cursor, rango, techo, onForma, theme }) => {
    const canvas = useRef(null);
    const dibujo = useRef({
        actual: espera ? curva : Array(MUESTRAS).fill(0), techo, desde: null, techoDesde: techo, inicio: 0, cuadro: 0, estrenada: false
    });
    const entrada = useRef(null);

    const pedir = useCallback(() => {
        const d = dibujo.current;
        const alCuadro = () => {
            d.cuadro = 0;
            if (!canvas.current) return;
            pintar(canvas.current, d, entrada.current);
            if (d.desde) d.cuadro = requestAnimationFrame(alCuadro);
        };
        if (!d.cuadro) d.cuadro = requestAnimationFrame(alCuadro);
    }, []);

    // Una curva nueva parte desde donde está la actual, aunque el cambio anterior no haya terminado.
    useEffect(() => {
        const d = dibujo.current;
        d.desde = d.actual;
        d.techoDesde = d.techo;
        d.inicio = performance.now() + (conDatos && !d.estrenada ? espera : 0);
        d.estrenada ||= conDatos;
    }, [curva, techo, conDatos, espera]);

    useEffect(() => {
        entrada.current = { curva, cursor, rango, techo, onForma };
        pedir();
    }, [curva, cursor, rango, techo, onForma, theme, pedir]);

    useEffect(() => {
        const d = dibujo.current;
        const medidas = new ResizeObserver(pedir);
        medidas.observe(canvas.current);
        return () => {
            medidas.disconnect();
            cancelAnimationFrame(d.cuadro);
            d.cuadro = 0;
        };
    }, [pedir]);

    return <canvas ref={canvas} aria-hidden="true" />;
};

export default Linea;
