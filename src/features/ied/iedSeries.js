// Estilo de cada línea de la vista tradicional de la IED (hasta seis países o regiones, ordenados de
// mayor a menor). La paleta sobria tiene un solo color (el acento) y grises, y solo tres tonos se
// distinguen bien sobre la tarjeta en los dos temas: acento, neutro fuerte y gris medio. Las líneas
// cuatro a seis repiten esos tonos en trazo discontinuo.
const TONOS = 3;
const DISCONTINUO = '6 4';

export const iedLineStyle = (index) => ({
    color: `var(--ied-series-${(index % TONOS) + 1})`,
    dash: index >= TONOS ? DISCONTINUO : undefined
});

// Muestra de la leyenda: un trazo lleno o cortado, igual que la línea.
export const iedSwatchBackground = ({ color, dash }) => (
    dash ? `repeating-linear-gradient(90deg, ${color} 0 6px, transparent 6px 9px)` : color
);
