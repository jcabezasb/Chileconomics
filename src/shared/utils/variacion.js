// Variación porcentual entre dos valores (por ejemplo, el PIB de un año y el del siguiente).
// Devuelve null si falta alguno de los dos o si el valor inicial es cero (no hay base para comparar).
export const variacionPorcentual = (antes, despues) => {
    if (!Number.isFinite(antes) || !Number.isFinite(despues) || antes === 0) return null;
    return ((despues - antes) / antes) * 100;
};
