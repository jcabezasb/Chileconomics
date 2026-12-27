// Cálculos de la curva que acompaña el sitio, sin React ni canvas. Trabajan con fracciones de 0 a 1: así la curva no
// depende del ancho de la pantalla ni de cuántos datos trae cada serie.
import { formatNumber } from '../../shared/utils/format';
import { formatearPeriodo } from '../../features/semaforo/semaforoView';

export const MUESTRAS = 260; // puntos de la curva: todas las series se llevan a este largo para pasar de una a otra
const PLANA = 0.12; // altura de la línea en las páginas sin serie o mientras cargan los datos
const DURACION = 850; // ms que tarda cada punto en llegar a su lugar
const RETRASO = 2.1; // ms entre un punto y el siguiente: el cambio recorre la curva de izquierda a derecha

// Valor de una lista en una posición intermedia (0: el primero; 1: el último).
export const valorEn = (lista, fraccion) => {
    const posicion = Math.max(0, Math.min(1, fraccion)) * (lista.length - 1);
    const antes = Math.floor(posicion);
    const despues = Math.min(antes + 1, lista.length - 1);
    return lista[antes] + (lista[despues] - lista[antes]) * (posicion - antes);
};

// [{ date, value }] -> alturas de 0 (el mínimo) a 1 (el máximo).
export const alturas = (puntos) => {
    if (puntos.length < 2) return Array(MUESTRAS).fill(PLANA);
    const valores = puntos.map((punto) => punto.value);
    const minimo = Math.min(...valores);
    const rango = Math.max(...valores) - minimo || 1;
    return Array.from({ length: MUESTRAS }, (_, i) => (valorEn(valores, i / (MUESTRAS - 1)) - minimo) / rango);
};

// La curva a medio camino entre dos series, `ms` después de empezar el cambio.
export const transicion = (desde, hasta, ms) => ({
    curva: hasta.map((altura, i) => {
        const avance = Math.max(0, Math.min(1, (ms - i * RETRASO) / DURACION));
        return desde[i] + (altura - desde[i]) * (1 - (1 - avance) ** 4);
    }),
    lista: ms >= DURACION + MUESTRAS * RETRASO
});

export const indiceEn = (fraccion, largo) => Math.round(Math.max(0, Math.min(1, fraccion)) * (largo - 1));

// Trama de puntos bajo la curva (matriz de Bayer de 8 × 8): decide si se pinta un punto según la densidad de 0 a 1.
const BAYER = [
    0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22,
    3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21
].map((umbral) => (umbral + 0.5) / 64);
export const hayPunto = (densidad, columna, fila) => densidad > BAYER[(fila & 7) * 8 + (columna & 7)];

export const formatearCifra = ({ antes = '', despues = '', decimales }, valor) => (
    `${antes}${formatNumber(valor, decimales).replace('-', '−')}${despues}`
);

export const fechaDe = ({ frecuencia }, punto) => formatearPeriodo(punto.date, frecuencia);

// Período elegido al arrastrar: el valor de cada extremo y la pregunta para el asistente.
export const periodo = (serie, a, b) => {
    const [desde, hasta] = [serie.puntos[Math.min(a, b)], serie.puntos[Math.max(a, b)]];
    return {
        valores: `${formatearCifra(serie, desde.value)} → ${formatearCifra(serie, hasta.value)}`,
        pregunta: `¿Qué pasó con ${serie.frase} entre ${fechaDe(serie, desde)} y ${fechaDe(serie, hasta)}?`
    };
};
