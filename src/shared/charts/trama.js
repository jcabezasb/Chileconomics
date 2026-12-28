// La trama de puntos que va bajo las líneas y dentro de las barras de todo el sitio. Es una matriz de Bayer de 8 × 8:
// cada punto se pinta si la densidad (0 a 1) en ese lugar supera el umbral de su casilla. Sin React ni canvas.
const BAYER = [
    0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22,
    3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21
].map((umbral) => (umbral + 0.5) / 64);
export const hayPunto = (densidad, columna, fila) => densidad > BAYER[(fila & 7) * 8 + (columna & 7)];

// Densidad según la lejanía del borde (0: en el borde; 1: donde la trama se acaba).
export const densidadEn = (lejania) => (1 - Math.min(1, lejania)) ** 2.1 * 0.62;

const PASO = 4; // px entre puntos en los gráficos
const PUNTO = 1.5; // lado de cada punto, en px

// Los puntos de una columna, desde el borde hacia la base (hacia abajo o, en un valor negativo, hacia arriba).
const columna = (x, i, borde, base, alcance) => {
    const [arriba, abajo] = [Math.min(borde, base), Math.max(borde, base)];
    let puntos = '';
    for (let fila = Math.ceil((arriba + 2) / PASO); fila * PASO < abajo - 1; fila += 1) {
        const y = fila * PASO;
        if (hayPunto(densidadEn(Math.abs(y - borde) / alcance), i, fila)) puntos += `M${+x.toFixed(1)},${y}h${PUNTO}`;
    }
    return puntos;
};

// Trama bajo una línea de puntos [[x, y]] en píxeles, hasta `base`. `alcance` es el alto en que se desvanece; con
// `escalon` la línea avanza en escalones, como una tasa de política. Devuelve el trazo de un <path>.
export const tramaBajo = (puntos, base, alcance, escalon = false) => {
    let trazo = '';
    let tramo = 0;
    for (let i = Math.ceil(puntos[0]?.[0] / PASO); i * PASO <= puntos.at(-1)?.[0]; i += 1) {
        const x = i * PASO;
        while (tramo < puntos.length - 2 && puntos[tramo + 1][0] <= x) tramo += 1;
        const [[x0, y0], [x1, y1]] = [puntos[tramo], puntos[tramo + 1] || puntos[tramo]];
        const avance = escalon || x1 === x0 ? 0 : (x - x0) / (x1 - x0);
        trazo += columna(x, i, y0 + (y1 - y0) * avance, base, alcance);
    }
    return trazo;
};

// Trama dentro de una barra: los puntos van centrados en su ancho y se aclaran hacia la base, sin desaparecer.
export const tramaBarra = (x, ancho, base, extremo) => {
    const columnas = Math.max(1, Math.floor((ancho - PUNTO) / PASO) + 1);
    const margen = (ancho - (columnas - 1) * PASO - PUNTO) / 2;
    return Array.from({ length: columnas }, (_, i) => columna(x + margen + i * PASO, i, extremo, base, Math.abs(base - extremo) * 2.6)).join('');
};
