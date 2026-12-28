// Color de cada componente del PIB (clave de los datos). Los usan el gráfico y la tabla de la sección.
// El consumo, el componente principal, va con el acento; el resto en la escala de grises de la paleta
// de gráficos. Son cinco barras apiladas: el quinto tono es un gris intermedio entre la serie 2 y la
// serie 3, porque la serie 5 casi no se distingue del fondo en tema oscuro.
export const PIB_COMPONENT_COLORS = {
    consumo: 'var(--serie-1)',
    inversion: 'var(--serie-2)',
    gasto: 'var(--serie-3)',
    export: 'color-mix(in srgb, var(--serie-3) 40%, var(--serie-4))',
    import: 'color-mix(in srgb, var(--serie-2) 50%, var(--serie-3))'
};
