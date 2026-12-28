// Gráficos que acompañan una respuesta: por cada serie que el modelo consultó (con serie, variacion,
// estadisticas o ultimo_dato, o en el expediente), los puntos de gold en el mismo rango de fechas. No pasan por el
// modelo: van directo al navegador, así que no gastan llamadas ni pueden ser inventados.
import { agrupar, entreFechas, fechaOpcional, hastaHoy, hastaOpcional } from './herramientas.js';
import { sacarSinPegar } from './texto.js';

const CON_GRAFICO = new Set(['expediente', 'serie', 'variacion', 'estadisticas', 'ultimo_dato']);
const MAX_GRAFICOS = 2;
const MAX_PUNTOS = 260;
const ANIOS_POR_DEFECTO = 5;

// Sección de /datos donde se ve la serie (para el botón "Ver en el sitio").
export const seccionDe = (clave, archivo = '') => {
    if (/^(tpm|bcp_|bcu_|diferencial_|compensacion_|dolar_global|vix|petroleo_)/.test(clave) || archivo.startsWith('mercados_eeuu')) return 'mercados';
    if (/^(eee_|proyecciones_)/.test(clave)) return 'proyecciones';
    if (/^ied_/.test(clave)) return 'ied';
    if (/^(pib_reg_|labor_|pob_|pib_per_capita|desempleo_regiones|ocupados_regiones|fuerza_de_trabajo_regiones)/.test(clave)) return 'regiones';
    if (/^dipres_|_fiscal|fiscales_/.test(clave)) return 'fiscal';
    if (/^(pib_|consumo_privado|inversion|gasto_gob|exportaciones|importaciones|peso_pib_|existencias)/.test(clave)) return 'pib';
    return 'indicadores';
};

// Ficha de la sección Indicadores que muestra la serie o su desglose (para abrirla directo con
// "Ver en el sitio": /datos#ipc). Las demás series no tienen ficha y se abre solo su sección.
const FICHAS = [
    ['ipc', /^(inflacion|ipc_)/],
    ['imacec', /^imacec/],
    ['dolar', /^(dolar(_var12m)?$|tc_|tcr)/],
    ['cobre', /^cobre/],
    ['desempleo', /^desempleo/]
];
export const indicadorDe = (clave, archivo = '') => {
    if (seccionDe(clave, archivo) !== 'indicadores') return null;
    return FICHAS.find(([, patron]) => patron.test(clave))?.[0] ?? null;
};

const NOMBRE_AGRUPACION = { mes: 'promedio mensual', trimestre: 'promedio trimestral', anio: 'promedio anual' };

// Si son muchos puntos (series diarias), se promedian por mes o trimestre para que el gráfico sea
// liviano. Cada promedio queda fechado el primer día de su período, y el gráfico avisa que son promedios.
const aligerar = (puntos) => {
    if (puntos.length <= MAX_PUNTOS) return { puntos, agrupacion: null };
    for (const periodo of ['mes', 'trimestre', 'anio']) {
        const grupos = agrupar(puntos, periodo);
        if (grupos.length <= MAX_PUNTOS || periodo === 'anio') {
            return { agrupacion: NOMBRE_AGRUPACION[periodo], puntos: grupos.map((g) => ({
                date: /T\d$/.test(g.periodo)
                    ? `${g.periodo.slice(0, 4)}-${String((Number(g.periodo.slice(-1)) - 1) * 3 + 1).padStart(2, '0')}-01`
                    : `${g.periodo}${g.periodo.length === 4 ? '-01-01' : '-01'}`,
                value: g.promedio
            })) };
        }
    }
    return { puntos, agrupacion: null };
};

// serie y estadisticas sin "desde" usan toda la historia; ultimo_dato y variacion se muestran con
// los últimos años como contexto.
const DESDE_EL_INICIO = new Set(['serie', 'estadisticas']);

const restarAnios = (fecha, anios) => `${Number(fecha.slice(0, 4)) - anios}${fecha.slice(4)}`;

const leerFecha = (valor, leer) => {
    try {
        return leer(valor);
    } catch {
        return null;
    }
};

// El modelo puede pedir un gráfico sin gastar una consulta: escribe "[grafico: inflacion]" al final. La marca se
// saca del texto; si la clave no existe, simplemente no hay gráfico.
export const MARCA = /[ \t]*\[gr[áa]fico:?\s*([^\]]*)\]/gi;
export const sacarMarcas = (respuesta) => ({
    texto: respuesta.replace(MARCA, sacarSinPegar).trim(),
    claves: [...respuesta.matchAll(MARCA)].flatMap(([, claves]) => claves.split(/[\s,;"`]+/).filter(Boolean))
});

// Las series consultadas y las que pidió el modelo; si no hay ninguna, la del tema que buscó en la biblioteca.
export const graficosDeRespuesta = (consultas, claves, fuente) => {
    const comoConsulta = (clave) => ({ herramienta: 'ultimo_dato', entrada: { clave }, ok: true });
    const graficos = armarGraficos([...consultas, ...claves.map(comoConsulta)], fuente);
    if (graficos.length) return graficos;
    const porTema = fuente.leer('biblioteca.json')?.grafico_por_tema || {};
    const temas = consultas.filter((c) => c.ok && c.herramienta === 'buscar_contexto').map((c) => porTema[c.entrada.tema]);
    return armarGraficos(temas.filter(Boolean).slice(0, 1).map(comoConsulta), fuente);
};

export const armarGraficos = (consultas, fuente) => {
    const vistos = new Set();
    const graficos = [];
    for (const { herramienta, entrada, ok } of consultas) {
        const clave = typeof entrada?.clave === 'string' ? entrada.clave.trim() : null;
        if (!ok || !clave || !CON_GRAFICO.has(herramienta) || vistos.has(clave)) continue;
        const meta = fuente.meta(clave);
        const datos = meta && meta.tipo !== 'tabla' ? fuente.datos(clave) : null;
        if (!datos?.length) continue;
        const hasta = leerFecha(entrada.hasta, hastaOpcional) || hastaHoy(datos).at(-1).date;
        const desde = leerFecha(entrada.desde, (v) => fechaOpcional(v, 'desde'))
            || (DESDE_EL_INICIO.has(herramienta) ? null : restarAnios(hasta, ANIOS_POR_DEFECTO));
        const { puntos, agrupacion } = aligerar(entreFechas(datos, desde, hasta));
        if (puntos.length < 2) continue;
        vistos.add(clave);
        graficos.push({
            clave, titulo: meta.nombre, unidad: meta.unidad || '', seccion: seccionDe(clave, meta.archivo),
            indicador: indicadorDe(clave, meta.archivo), puntos,
            ...(agrupacion ? { agrupacion } : {})
        });
        if (graficos.length >= MAX_GRAFICOS) break;
    }
    return graficos;
};
