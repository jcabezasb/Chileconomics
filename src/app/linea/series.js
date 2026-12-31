// Qué serie dibuja la curva en cada página y en la portada. Los datos vienen del paquete `linea` de gold (un dato por
// mes: el último). `frase` completa "¿Qué pasó con ... entre ... y ...?".
import { loadPaquete } from '../../data/gold/loadGold';
import { INDICATORS, SERIES, iedKey } from '../../data/seriesKeys';

const porcentaje = (decimales) => ({ despues: '%', decimales });
const INFLACION = { clave: INDICATORS.inflacion, detalle: 'Variación del IPC en 12 meses', frase: 'la inflación', frecuencia: 'M', ...porcentaje(1) };
const ACTIVIDAD = { clave: INDICATORS.imacecVar12m, detalle: 'IMACEC, variación en 12 meses', frase: 'la actividad', frecuencia: 'M', ...porcentaje(1) };
const DESEMPLEO = { clave: SERIES.desempleo, detalle: 'Tasa de desempleo nacional', frase: 'el desempleo', frecuencia: 'M', ...porcentaje(1) };
const TASA = { clave: SERIES.tpm, detalle: 'Tasa de política monetaria, cierre del mes', frase: 'la tasa de política', frecuencia: 'M', ...porcentaje(2) };

export const INDICADORES_PORTADA = [
    { id: 'dolar', nombre: 'Dólar', clave: SERIES.dolar, detalle: 'Dólar observado, último dato del mes', frase: 'el dólar', frecuencia: 'M', antes: '$', decimales: 0 },
    { id: 'inflacion', nombre: 'Inflación', ...INFLACION },
    { id: 'actividad', nombre: 'Actividad', ...ACTIVIDAD },
    { id: 'desempleo', nombre: 'Desempleo', ...DESEMPLEO },
    { id: 'cobre', nombre: 'Cobre', clave: SERIES.cobre, detalle: 'Dólares por libra, último dato del mes', frase: 'el precio del cobre', frecuencia: 'M', antes: 'US$ ', decimales: 2 },
    { id: 'tasa', nombre: 'Tasa de política', ...TASA }
];

// Las páginas que no están aquí no tienen una serie que las represente: su línea va plana.
export const SERIE_DE_PAGINA = {
    indicadores: INFLACION,
    mercados: TASA,
    proyecciones: ACTIVIDAD,
    regiones: DESEMPLEO,
    ied: { clave: iedKey.total, detalle: 'Inversión extranjera acumulada, millones de US$', frase: 'la inversión extranjera', frecuencia: 'A', decimales: 0 },
    pib: { clave: INDICATORS.pibCrecimiento, detalle: 'PIB real, variación en 12 meses', frase: 'el PIB', frecuencia: 'T', ...porcentaje(1) },
    comercio: { clave: INDICATORS.exportaciones12m, detalle: 'Exportaciones de bienes en 12 meses, millones de US$', frase: 'las exportaciones', frecuencia: 'M', decimales: 0 },
    laboratorio: INFLACION,
    fiscal: { clave: INDICATORS.balanceFiscalPib, detalle: 'Balance del Gobierno Central, % del PIB', frase: 'el balance fiscal', frecuencia: 'A', ...porcentaje(1) }
};

export const cargarSeries = () => loadPaquete('linea');

// La descripción de una serie con sus puntos; sin datos (cargando, o si falló la descarga), `puntos` va vacío.
export const conPuntos = (serie, datos) => (serie ? { ...serie, puntos: datos?.[serie.clave] || [] } : { puntos: [] });
