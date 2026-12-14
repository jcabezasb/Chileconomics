// Gráficos que acompañan una respuesta: por cada serie que el modelo consultó (con serie, variacion,
// estadisticas o ultimo_dato), los puntos de gold en el mismo rango de fechas. No pasan por el
// modelo: van directo al navegador, así que no gastan llamadas ni pueden ser inventados.
import { agrupar, entreFechas, fechaOpcional, hastaOpcional } from './herramientas.js';

const CON_GRAFICO = new Set(['serie', 'variacion', 'estadisticas', 'ultimo_dato']);
const MAX_GRAFICOS = 2;
const MAX_PUNTOS = 260;
const ANIOS_POR_DEFECTO = 5;

// Sección de /datos donde se ve la serie (para el botón "Ver en el sitio").
export const seccionDe = (clave, archivo = '') => {
    if (/^(tpm|bcp_|bcu_|diferencial_|compensacion_)/.test(clave) || archivo.startsWith('mercados_eeuu')) return 'mercados';
    if (/^(pib_reg_|labor_|pob_reg_|pib_per_capita_|desempleo_regiones|ocupados_regiones|fuerza_de_trabajo_regiones)/.test(clave)) return 'regiones';
    if (/^dipres_|_fiscal|fiscales_/.test(clave)) return 'fiscal';
    if (/^(consumo_privado|inversion|gasto_gob|exportaciones|importaciones|peso_pib_|existencias)/.test(clave)) return 'pib';
    return 'indicadores';
};

// Si son muchos puntos (series diarias), se promedian por mes o trimestre para que el gráfico sea liviano.
const aligerar = (puntos) => {
    if (puntos.length <= MAX_PUNTOS) return puntos;
    for (const periodo of ['mes', 'trimestre', 'anio']) {
        const grupos = agrupar(puntos, periodo);
        if (grupos.length <= MAX_PUNTOS || periodo === 'anio') {
            return grupos.map((g) => ({
                date: /T\d$/.test(g.periodo)
                    ? `${g.periodo.slice(0, 4)}-${String((Number(g.periodo.slice(-1)) - 1) * 3 + 1).padStart(2, '0')}-01`
                    : `${g.periodo}${g.periodo.length === 4 ? '-01-01' : '-01'}`,
                value: g.promedio
            }));
        }
    }
    return puntos;
};

const restarAnios = (fecha, anios) => `${Number(fecha.slice(0, 4)) - anios}${fecha.slice(4)}`;

const leerFecha = (valor, leer) => {
    try {
        return leer(valor);
    } catch {
        return null;
    }
};

export const armarGraficos = (consultas, fuente) => {
    const vistos = new Set();
    const graficos = [];
    for (const { herramienta, entrada, ok } of consultas) {
        const clave = typeof entrada?.clave === 'string' ? entrada.clave : null;
        if (!ok || !clave || !CON_GRAFICO.has(herramienta) || vistos.has(clave)) continue;
        const meta = fuente.meta(clave);
        const datos = meta && meta.tipo !== 'tabla' ? fuente.datos(clave) : null;
        if (!datos?.length) continue;
        const hasta = leerFecha(entrada.hasta, hastaOpcional) || datos[datos.length - 1].date;
        const desde = leerFecha(entrada.desde, (v) => fechaOpcional(v, 'desde')) || restarAnios(hasta, ANIOS_POR_DEFECTO);
        const puntos = aligerar(entreFechas(datos, desde, hasta));
        if (puntos.length < 2) continue;
        vistos.add(clave);
        graficos.push({ clave, titulo: meta.nombre, unidad: meta.unidad || '', seccion: seccionDe(clave, meta.archivo), puntos });
        if (graficos.length >= MAX_GRAFICOS) break;
    }
    return graficos;
};
