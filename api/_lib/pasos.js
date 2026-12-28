// Textos que el chat muestra mientras trabaja ("Buscando datos: Dólar observado"). Cada uno describe
// algo que de verdad está pasando: la herramienta que el modelo pidió y sobre qué dato.
const nombreDe = (fuente, clave) => (clave && fuente.meta(String(clave))?.nombre) || clave || 'el dato';

const TEXTOS = {
    buscar_datos: (e) => `Buscando en el catálogo: “${e.texto || 'la pregunta'}”`,
    ultimo_dato: (e, f) => `Leyendo el último dato: ${nombreDe(f, e.clave)}`,
    expediente: (e, f) => `Reuniendo los datos: ${nombreDe(f, e.clave)}`,
    serie: (e, f) => `Revisando la historia: ${nombreDe(f, e.clave)}`,
    variacion: (e, f) => `Calculando la variación: ${nombreDe(f, e.clave)}`,
    estadisticas: (e, f) => `Calculando promedio, mínimo y máximo: ${nombreDe(f, e.clave)}`,
    semaforo: () => 'Revisando el semáforo de la economía',
    comparar_regiones: (e) => `Comparando las 16 regiones${e.tema ? `: ${String(e.tema).replace(/_/g, ' ')}` : ''}`,
    finanzas_publicas: () => 'Leyendo las finanzas públicas (DIPRES)',
    buscar_contexto: () => 'Leyendo los informes oficiales',
    proyecciones_crecimiento: () => 'Revisando proyecciones (IPoM, FMI y expectativas)'
};

export const textoDePaso = (herramienta, entrada, fuente) => {
    // Solo nombres propios de TEXTOS: el modelo puede inventar uno como "valueOf", que todo objeto hereda.
    const armar = Object.hasOwn(TEXTOS, herramienta) ? TEXTOS[herramienta] : null;
    try {
        if (armar) return armar(entrada || {}, fuente);
    } catch {
        // Un dato que no se puede pasar a texto: el paso se muestra sin detalle y la pregunta sigue.
    }
    return 'Consultando los datos';
};
