// Resumen corto de gold que va junto a cada pregunta: el último dato de los indicadores principales,
// con su clave. Así las preguntas simples ("¿cómo está la inflación?") se responden en una sola
// llamada al modelo, y en las de tendencia el modelo ya sabe la clave y puede pedir la serie directo,
// sin buscarla antes. Solo copia datos de gold: no calcula nada.
export const CLAVES_RESUMEN = [
    'inflacion', 'inflacion_subyacente', 'tpm', 'desempleo', 'imacec_var12m', 'pib_crecimiento',
    'dolar', 'cobre', 'petroleo_wti', 'balance_fiscal_pib'
];

export const armarResumen = (fuente, claves = CLAVES_RESUMEN) => {
    const lineas = claves.flatMap((clave) => {
        const meta = fuente.meta(clave);
        const datos = meta ? fuente.datos(clave) : null;
        const ultimo = datos?.[datos.length - 1];
        if (!ultimo) return [];
        const valor = Number(ultimo.value.toFixed(2));
        return [`- ${meta.nombre} (clave "${clave}"): ${valor} ${meta.unidad || ''}, dato de ${ultimo.date}`.trimEnd()];
    });
    if (!lineas.length) return '';
    return 'Últimos datos de los indicadores principales (vienen de gold; puedes citarlos sin pedir herramientas):\n'
        + lineas.join('\n');
};
