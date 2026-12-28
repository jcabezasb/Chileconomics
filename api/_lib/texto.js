// Utilidades de texto y números que comparten las piezas del chat.
export const sinTildes = (texto) => String(texto || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// 1035.9 -> "1.035,9" (formato chileno).
export const numero = (valor, decimales = 2) => new Intl.NumberFormat('es-CL', { maximumFractionDigits: decimales, useGrouping: 'always' }).format(valor);

const conSigno = (valor, decimales) => `${valor > 0 ? '+' : ''}${numero(valor, decimales)}`;
export { conSigno };

// Para String.replace: saca una marca o una cita sin pegar lo que queda a los lados ("4[...]5" no pasa a ser "45").
export const sacarSinPegar = (marca, ...resto) => {
    const [posicion, completo] = resto.slice(-2);
    return /^[.,]?\w/.test(completo.slice(posicion + marca.length)) ? ' ' : '';
};
