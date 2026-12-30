// Claves de las series e indicadores que usa el sitio: el nombre de cada archivo en public/data/gold/series/.
// Las series las define config/series/*.yaml y los indicadores, python/construir_gold.py. Se usa siempre la
// clave, nunca el código de la fuente.

export const SERIES = {
    // Cuentas nacionales (trimestral, miles de millones de pesos)
    pibNominal: 'pib_total',
    pibReal: 'pib_real',
    consumo: 'consumo_privado',
    gasto: 'gasto_gob_nominal',
    fbkf: 'inversion',
    existencias: 'existencias',
    exportaciones: 'exportaciones',
    importaciones: 'importaciones',

    // Actividad (mensual, índice 2018=100)
    imacec: 'imacec',
    imacecBienes: 'imacec_bienes',
    imacecMineria: 'imacec_mineria',
    imacecIndustria: 'imacec_industria',
    imacecRestoBienes: 'imacec_resto_bienes',
    imacecComercio: 'imacec_comercio',
    imacecServicios: 'imacec_servicios',
    imacecNoMinero: 'imacec_no_minero',

    // Precios (mensual, índices)
    ipcGeneral: 'ipc_general',
    ipcCore: 'ipc_core',
    ipcVolatile: 'ipc_volatile',

    // Mercados (diario)
    dolar: 'dolar',
    cobre: 'cobre',
    cny: 'tc_cny',
    eur: 'tc_eur',
    ars: 'tc_ars',
    jpy: 'tc_jpy',
    tcr: 'tcr',
    tcr5: 'tcr_5',

    // Tasas de interés (diario, % anual): política monetaria y bonos del Banco Central en pesos (BCP)
    // y en UF (BCU/BTU), mercado secundario. Petróleo WTI (diario, US$ por barril).
    tpm: 'tpm',
    bcp2: 'bcp_2',
    bcp5: 'bcp_5',
    bcp10: 'bcp_10',
    bcu5: 'bcu_5',
    bcu10: 'bcu_10',
    wti: 'petroleo_wti',

    // Mercado laboral y población
    desempleo: 'desempleo',
    pobTotal: 'pob_total',
    pobHombres: 'pob_hombres',
    pobMujeres: 'pob_mujeres'
};

export const PIB_ACTIVITIES = ['bienes', 'mineria', 'industria', 'resto', 'comercio', 'servicios'];

// Series regionales: la clave se arma con el id de la región (ver shared/constants/regions.js).
export const regionalKey = {
    pib: (regionId) => `pib_reg_${regionId}`,
    pibActivity: (regionId, activity) => `pib_reg_${regionId}_${activity}`,
    population: (regionId) => `pob_reg_${regionId}`,
    populationWomen: (regionId) => `pob_reg_${regionId}_m`,
    populationMen: (regionId) => `pob_reg_${regionId}_h`,
    laborForce: (regionId) => `labor_ftr_reg_${regionId}`,
    employed: (regionId) => `labor_ocu_reg_${regionId}`,
    unemploymentRate: (regionId) => `labor_des_reg_${regionId}`
};

// Inversión extranjera directa: stock anual en millones de US$, total y por grupo de regiones
// (ver features/ied/iedGroups.js).
export const iedKey = {
    total: 'ied_total',
    group: (groupId) => `ied_reg_${groupId}`
};

// Mercados de EE.UU. (config/series/mercados_eeuu.yaml).
export const US_SERIES = {
    treasury: (tenor) => `ust_${tenor}`,
    tips: (tenor) => `tips_${tenor}`,
    effr: 'effr',
    fedLow: 'fed_low',
    fedHigh: 'fed_high',
    dollarIndex: 'dolar_global',
    vix: 'vix'
};

// Indicadores ya calculados en gold.
export const INDICATORS = {
    inflacion: 'inflacion',
    inflacionSubyacente: 'inflacion_subyacente',
    inflacionVolatil: 'inflacion_volatil',
    imacecVar12m: 'imacec_var12m',
    pibCrecimiento: 'pib_crecimiento',
    balanceFiscalPib: 'balance_fiscal_pib',
    exportaciones12m: 'exportaciones_bienes_12m',
    pibPerCapita: 'pib_per_capita',
    pibPerCapitaRegion: (regionId) => `pib_per_capita_${regionId}`,
    // Variación % en 12 meses de una serie (clave del Banco Central o de EE.UU.), por fecha.
    var12m: (seriesKey) => `${seriesKey}_var12m`,
    // Composición del PIB (nominal): inversión total (FBKF + existencias), gasto de gobierno y el peso de
    // cada componente en el PIB.
    inversionTotal: 'inversion_total',
    gastoGobierno: 'gasto_gobierno',
    pesoPib: (componentKey) => `peso_pib_${componentKey}`,
    // Empleo del país como suma de las 16 regiones (miles de personas y %).
    fuerzaDeTrabajoRegiones: 'fuerza_de_trabajo_regiones',
    ocupadosRegiones: 'ocupados_regiones',
    desempleoRegiones: 'desempleo_regiones',
    // Tasas: bono en pesos de Chile − bono del Tesoro de EE.UU. al mismo plazo.
    rateSpread: (tenor) => `diferencial_tasas_${tenor}`,
    // Compensación inflacionaria: tasa nominal − tasa real al mismo plazo.
    breakevenChile: (tenor) => `compensacion_inflacion_chile_${tenor}`,
    breakevenUs: (tenor) => `compensacion_inflacion_eeuu_${tenor}`
};
