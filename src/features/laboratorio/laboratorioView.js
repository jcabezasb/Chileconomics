// Cálculos de la vista del laboratorio (funciones puras). Los modelos vienen estimados de gold
// (python/modelos/laboratorio.py): aquí solo se busca, se ordena y se da formato.
import { formatNumber } from '../../shared/utils/format';

export const PASOS = ['mirar', 'elegir'];

// '#inflacion/elegir' -> 'elegir'; vacío o desconocido -> el primer paso.
export const pasoDesdeHash = (hash) => {
    const paso = hash.split('/')[1];
    return PASOS.includes(paso) ? paso : PASOS[0];
};

// Rezagos (desde 1) cuya autocorrelación se sale de la banda.
export const fueraDeBanda = (valores, banda) => valores.flatMap((valor, i) => (Math.abs(valor) > banda ? [i + 1] : []));

export const candidato = (datos, p, q) => datos.candidatos.find(({ orden }) => orden[0] === p && orden[2] === q);

const estimados = (datos) => datos.candidatos.filter(({ convergio }) => convergio);

// Posición del modelo por AIC y por BIC (1 = el menor) entre los que se pudieron estimar; null si no es uno de ellos.
export const comparacion = (datos, p, q) => {
    const modelo = candidato(datos, p, q);
    if (!modelo?.convergio) return null;
    const todos = estimados(datos);
    const posicion = (criterio) => 1 + todos.filter((otro) => otro[criterio] < modelo[criterio]).length;
    return { aic: posicion('aic'), bic: posicion('bic'), total: todos.length };
};

export const residuosLimpios = (datos) => ({
    pasan: estimados(datos).filter(({ ljung_box: prueba }) => prueba.pasa).length,
    total: estimados(datos).length
});

export const textoP = (p) => (p < 0.001 ? 'p < 0,001' : `p = ${formatNumber(p, 3)}`);
