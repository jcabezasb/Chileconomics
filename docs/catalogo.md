# Catálogo de datos

> Archivo generado por `npm run catalogo:documento` a partir de `config/series/*.yaml` (textos de cada
> serie), `config/semaforo.yaml` (umbrales) y `python/construir_gold.py` (indicadores). No se edita a
> mano: si un texto está mal, se corrige allá.

Qué es cada serie del lago de datos, en qué unidad viene y cómo se compara. Lo usan la sección de
datos, el chatbot (para encontrar la serie correcta y explicarla) y quien revise los datos.

**Cómo se compara (columna «Variación»):** *porcentual* para niveles e índices («el dólar subió 3%»);
*diferencia* para tasas, porcentajes y saldos que pueden cambiar de signo («el desempleo subió 0,5
puntos»).

## Para revisar (economista)

Las descripciones las redactó Claude y conviene que las valide un economista, sobre todo:

1. **Textos para el público.** ¿Se entienden sin formación en economía? ¿Falta contexto (por ejemplo,
   por qué importa el cobre o qué significa que suba el TCR)?
2. **Unidades.** Verificadas contra los datos: IPC base 2023 = 100, IMACEC 2018 = 100, TCR 1986 = 100,
   población en personas, fuerza de trabajo regional en miles. Las de cuentas nacionales vienen del
   Banco Central sin cambios.
3. **Sinónimos.** Son las palabras con que el chatbot encontrará cada serie: ¿faltan formas comunes de
   preguntar (por ejemplo, «la UF», «el dólar hoy»)?
4. **Indicadores calculados.** ¿Las fórmulas son las que usarías? (inflación por rezago de 12
   observaciones, crecimiento del PIB contra el mismo trimestre, PIB per cápita con la suma de 4
   trimestres).
5. **Semáforo.** Los umbrales (al final de este documento) ya están revisados; si cambian, se ajustan en
   `config/semaforo.yaml`.
6. **Series sin datos.** Algunas series están configuradas pero el Banco Central no publica datos
   (marcadas «sin datos» abajo): minería en regiones donde casi no hay, y la expectativa del PIB de
   un año que la encuesta aún no pregunta.

## Series nacionales del Banco Central

### Cuentas nacionales

| Clave | Nombre | Unidad | Frecuencia | Variación | Descripción | Sinónimos |
|---|---|---|---|---|---|---|
| `pib_total` | PIB nominal | miles de millones de pesos | trimestral | porcentual | Valor de todo lo que produce la economía chilena en un trimestre, a precios de ese momento (incluye el efecto de la inflación). | producto interno bruto, pib a precios corrientes, tamaño de la economía |
| `pib_real` | PIB real | miles de millones de pesos encadenados (referencia 2018) | trimestral | porcentual | Lo que produce la economía chilena en un trimestre, descontando la inflación (volumen a precios encadenados, referencia 2018). Su variación es el crecimiento económico. | producto interno bruto, crecimiento, actividad económica, producción |
| `consumo_privado` | Consumo privado | miles de millones de pesos | trimestral | porcentual | Gasto de los hogares en bienes y servicios durante el trimestre, a precios corrientes. | consumo de los hogares, gasto de las familias |
| `gasto_gob_nominal` | Gasto de gobierno | miles de millones de pesos | trimestral | porcentual | Consumo del gobierno en bienes y servicios durante el trimestre (sueldos públicos, compras), a precios corrientes. | consumo de gobierno, gasto público |
| `inversion` | Inversión (formación bruta de capital fijo) | miles de millones de pesos | trimestral | porcentual | Gasto en máquinas, equipos, construcción y obras durante el trimestre, a precios corrientes. | fbkf, inversión fija, formación de capital |
| `existencias` | Variación de existencias | miles de millones de pesos | trimestral | diferencia | Cambio en los inventarios de las empresas durante el trimestre (puede ser negativo), a precios corrientes. | inventarios, stocks |
| `exportaciones` | Exportaciones | miles de millones de pesos | trimestral | porcentual | Ventas de bienes y servicios chilenos al exterior durante el trimestre, a precios corrientes. | ventas al exterior, comercio exterior |
| `importaciones` | Importaciones | miles de millones de pesos | trimestral | porcentual | Compras de bienes y servicios al exterior durante el trimestre, a precios corrientes. | compras al exterior, comercio exterior |

### Actividad (IMACEC)

| Clave | Nombre | Unidad | Frecuencia | Variación | Descripción | Sinónimos |
|---|---|---|---|---|---|---|
| `imacec` | IMACEC | índice (2018 = 100) | mensual | porcentual | Indicador mensual de actividad económica: aproxima el PIB mes a mes. Su variación en 12 meses dice cuánto creció la economía. | actividad económica, crecimiento mensual, pib mensual |
| `imacec_bienes` | IMACEC producción de bienes | índice (2018 = 100) | mensual | porcentual | Actividad mensual de los sectores que producen bienes (minería, industria y resto de bienes). | producción de bienes |
| `imacec_mineria` | IMACEC minería | índice (2018 = 100) | mensual | porcentual | Actividad mensual de la minería. | minería, cobre |
| `imacec_industria` | IMACEC industria | índice (2018 = 100) | mensual | porcentual | Actividad mensual de la industria manufacturera. | industria, manufactura |
| `imacec_resto_bienes` | IMACEC resto de bienes | índice (2018 = 100) | mensual | porcentual | Actividad mensual del resto de los sectores de bienes (agro, pesca, electricidad, gas, agua y construcción). | agricultura, construcción, electricidad |
| `imacec_comercio` | IMACEC comercio | índice (2018 = 100) | mensual | porcentual | Actividad mensual del comercio. | comercio, ventas |
| `imacec_servicios` | IMACEC servicios | índice (2018 = 100) | mensual | porcentual | Actividad mensual de los servicios. | servicios |
| `imacec_no_minero` | IMACEC no minero | índice (2018 = 100) | mensual | porcentual | Actividad mensual de toda la economía excepto la minería. | actividad sin minería |

### Precios

| Clave | Nombre | Unidad | Frecuencia | Variación | Descripción | Sinónimos |
|---|---|---|---|---|---|---|
| `ipc_general` | IPC general | índice (base 2023 = 100) | mensual | porcentual | Índice de precios al consumidor: mide el costo de una canasta de bienes y servicios que compran los hogares. Su variación en 12 meses es la inflación. | inflación, precios, costo de la vida, ipc |
| `ipc_core` | IPC subyacente (sin volátiles) | índice (base 2023 = 100) | mensual | porcentual | IPC sin los productos de precios más volátiles (alimentos y energía): muestra la tendencia de fondo de los precios. | inflación subyacente, ipcsv, inflación de fondo, core |
| `ipc_volatile` | IPC volátil | índice (base 2023 = 100) | mensual | porcentual | IPC de los productos de precios más volátiles: alimentos y energía. | inflación volátil, alimentos y energía |

### Mercado laboral

| Clave | Nombre | Unidad | Frecuencia | Variación | Descripción | Sinónimos |
|---|---|---|---|---|---|---|
| `desempleo` | Tasa de desempleo | % de la fuerza de trabajo | mensual | diferencia | Porcentaje de la fuerza de trabajo que busca empleo y no lo encuentra (trimestre móvil terminado en el mes). | desocupación, cesantía, paro, empleo |

### Tipo de cambio

| Clave | Nombre | Unidad | Frecuencia | Variación | Descripción | Sinónimos |
|---|---|---|---|---|---|---|
| `dolar` | Dólar observado | pesos por dólar | diaria | porcentual | Cuántos pesos chilenos cuesta un dólar de EE.UU. (tipo de cambio oficial del Banco Central, diario). | tipo de cambio, dólar, usd, divisa, peso chileno |
| `tcr` | Tipo de cambio real | índice (1986 = 100) | mensual | porcentual | Índice que compara los precios de Chile con los de sus socios comerciales, en una misma moneda. Si sube, Chile se vuelve relativamente más barato para el mundo. | tcr, competitividad, tipo de cambio real multilateral |
| `tcr_5` | Tipo de cambio real TCR-5 | índice (1986 = 100) | mensual | porcentual | Tipo de cambio real calculado solo con cinco grandes economías: EE.UU., Japón, Reino Unido, Canadá y la zona euro. | tcr-5, tipo de cambio real |
| `tc_cny` | Tipo de cambio yuan | pesos por yuan | diaria | porcentual | Cuántos pesos chilenos cuesta un yuan chino. | yuan, renminbi, china |
| `tc_eur` | Tipo de cambio euro | pesos por euro | diaria | porcentual | Cuántos pesos chilenos cuesta un euro. | euro, europa |
| `tc_ars` | Tipo de cambio peso argentino | pesos chilenos por peso argentino | diaria | porcentual | Cuántos pesos chilenos cuesta un peso argentino. | peso argentino, argentina |
| `tc_jpy` | Tipo de cambio yen | pesos por yen | diaria | porcentual | Cuántos pesos chilenos cuesta un yen japonés. | yen, japón |

### Materias primas

| Clave | Nombre | Unidad | Frecuencia | Variación | Descripción | Sinónimos |
|---|---|---|---|---|---|---|
| `cobre` | Precio del cobre | dólares por libra | diaria | porcentual | Precio internacional del cobre en la Bolsa de Metales de Londres. Es la principal exportación de Chile. | cobre, commodity, materia prima, bml |
| `petroleo_wti` | Precio del petróleo WTI | dólares por barril | diaria | porcentual | Precio internacional del barril de petróleo WTI. Afecta el precio de los combustibles en Chile. | petróleo, crudo, wti, combustibles |

### Tasas de interés

| Clave | Nombre | Unidad | Frecuencia | Variación | Descripción | Sinónimos |
|---|---|---|---|---|---|---|
| `tpm` | Tasa de política monetaria | % anual | diaria | diferencia | Tasa de interés que fija el Banco Central para controlar la inflación. Si sube, los créditos se encarecen y la economía se enfría. | tpm, tasa del banco central, tasa de interés, política monetaria |
| `bcp_2` | Tasa bonos en pesos a 2 años (BCP) | % anual | diaria | diferencia | Rentabilidad anual de los bonos del Banco Central en pesos a 2 años, en el mercado secundario. | bcp, bonos en pesos, tasa nominal |
| `bcp_5` | Tasa bonos en pesos a 5 años (BCP) | % anual | diaria | diferencia | Rentabilidad anual de los bonos del Banco Central en pesos a 5 años, en el mercado secundario. | bcp, bonos en pesos, tasa nominal |
| `bcp_10` | Tasa bonos en pesos a 10 años (BCP) | % anual | diaria | diferencia | Rentabilidad anual de los bonos del Banco Central en pesos a 10 años, en el mercado secundario. Referencia de las tasas de largo plazo. | bcp, bonos en pesos, tasa de largo plazo |
| `bcu_5` | Tasa bonos en UF a 5 años (BCU) | % anual sobre la UF | diaria | diferencia | Rentabilidad anual sobre la inflación de los bonos en UF a 5 años, en el mercado secundario (tasa real). | bcu, btu, bonos en uf, tasa real |
| `bcu_10` | Tasa bonos en UF a 10 años (BCU) | % anual sobre la UF | diaria | diferencia | Rentabilidad anual sobre la inflación de los bonos en UF a 10 años, en el mercado secundario (tasa real). Referencia de las tasas hipotecarias. | bcu, btu, bonos en uf, tasa real, hipotecario |

### Población

| Clave | Nombre | Unidad | Frecuencia | Variación | Descripción | Sinónimos |
|---|---|---|---|---|---|---|
| `pob_total` | Población total | personas | anual | porcentual | Personas que viven en Chile cada año, según el INE. Los años futuros son proyecciones. | habitantes, población |
| `pob_mujeres` | Población de mujeres | personas | anual | porcentual | Mujeres que viven en Chile cada año, según el INE. Los años futuros son proyecciones. | habitantes, mujeres |
| `pob_hombres` | Población de hombres | personas | anual | porcentual | Hombres que viven en Chile cada año, según el INE. Los años futuros son proyecciones. | habitantes, hombres |

### Encuesta de Expectativas Económicas

Una serie por año proyectado (`eee_pib_2010` a `eee_pib_2029`). Ejemplo:

| Clave | Nombre | Unidad | Frecuencia | Variación | Descripción | Sinónimos |
|---|---|---|---|---|---|---|
| `eee_pib_2028` | Expectativa de crecimiento del PIB 2028 (EEE) | % de crecimiento anual | mensual | diferencia | Cuánto esperan los economistas que crezca el PIB de Chile en 2028: mediana de la Encuesta de Expectativas Económicas del Banco Central (una respuesta por encuesta mensual). | expectativas, proyección de crecimiento, eee, encuesta |

## Series regionales

Mismo texto para las 16 regiones (en la clave cambia `RM` por el código de la región). Ejemplo, Región Metropolitana:

| Clave | Nombre | Unidad | Frecuencia | Variación | Descripción | Sinónimos |
|---|---|---|---|---|---|---|
| `pib_reg_RM` | PIB regional, Metropolitana | miles de millones de pesos encadenados (referencia 2018) | trimestral | porcentual | Lo que produce la región de Metropolitana en un trimestre, descontando la inflación. | pib regional, metropolitana |
| `pob_reg_RM` | Población, Metropolitana | personas | anual | porcentual | Personas que viven en la región de Metropolitana cada año, según el INE. Los años futuros son proyecciones. | habitantes, metropolitana |
| `pob_reg_RM_m` | Población de mujeres, Metropolitana | personas | anual | porcentual | Mujeres que viven en la región de Metropolitana cada año, según el INE. Los años futuros son proyecciones. | habitantes, metropolitana |
| `pob_reg_RM_h` | Población de hombres, Metropolitana | personas | anual | porcentual | Hombres que viven en la región de Metropolitana cada año, según el INE. Los años futuros son proyecciones. | habitantes, metropolitana |
| `labor_ftr_reg_RM` | Fuerza de trabajo, Metropolitana | miles de personas | mensual | porcentual | Personas de la región de Metropolitana que trabajan o buscan trabajo (trimestre móvil). | fuerza laboral, población activa, metropolitana |
| `labor_ocu_reg_RM` | Ocupados, Metropolitana | miles de personas | mensual | porcentual | Personas con empleo en la región de Metropolitana (trimestre móvil). | empleo, ocupación, metropolitana |
| `labor_des_reg_RM` | Tasa de desempleo, Metropolitana | % de la fuerza de trabajo | mensual | diferencia | Porcentaje de la fuerza de trabajo de la región de Metropolitana que busca empleo y no lo encuentra (trimestre móvil). | desocupación, cesantía, metropolitana |
| `pib_reg_RM_bienes` | PIB de producción de bienes, Metropolitana | miles de millones de pesos encadenados (referencia 2018) | trimestral | porcentual | Lo que produce el sector producción de bienes en la región de Metropolitana en un trimestre, descontando la inflación. | producción de bienes, metropolitana |
| `pib_reg_RM_mineria` | PIB de minería, Metropolitana | miles de millones de pesos encadenados (referencia 2018) | trimestral | porcentual | Lo que produce el sector minería en la región de Metropolitana en un trimestre, descontando la inflación. | minería, metropolitana |
| `pib_reg_RM_industria` | PIB de industria manufacturera, Metropolitana | miles de millones de pesos encadenados (referencia 2018) | trimestral | porcentual | Lo que produce el sector industria manufacturera en la región de Metropolitana en un trimestre, descontando la inflación. | industria manufacturera, metropolitana |
| `pib_reg_RM_resto` | PIB de resto de bienes, Metropolitana | miles de millones de pesos encadenados (referencia 2018) | trimestral | porcentual | Lo que produce el sector resto de bienes en la región de Metropolitana en un trimestre, descontando la inflación. | resto de bienes, metropolitana |
| `pib_reg_RM_comercio` | PIB de comercio, Metropolitana | miles de millones de pesos encadenados (referencia 2018) | trimestral | porcentual | Lo que produce el sector comercio en la región de Metropolitana en un trimestre, descontando la inflación. | comercio, metropolitana |
| `pib_reg_RM_servicios` | PIB de servicios, Metropolitana | miles de millones de pesos encadenados (referencia 2018) | trimestral | porcentual | Lo que produce el sector servicios en la región de Metropolitana en un trimestre, descontando la inflación. | servicios, metropolitana |

## Inversión extranjera directa por región

| Clave | Nombre | Unidad | Frecuencia | Variación | Descripción | Sinónimos |
|---|---|---|---|---|---|---|
| `ied_total` | Stock de inversión extranjera directa en Chile | millones de dólares | anual | porcentual | Total acumulado de inversión de empresas extranjeras en Chile al cierre de cada año. | ied, inversión extranjera |
| `ied_reg_XV_I` | Stock de IED, Arica y Parinacota y Tarapacá | millones de dólares | anual | porcentual | Inversión extranjera directa acumulada en Arica y Parinacota y Tarapacá al cierre de cada año (el Banco Central agrupa algunas regiones). | ied, inversión extranjera, arica y parinacota y tarapacá |
| `ied_reg_II` | Stock de IED, Antofagasta | millones de dólares | anual | porcentual | Inversión extranjera directa acumulada en Antofagasta al cierre de cada año (el Banco Central agrupa algunas regiones). | ied, inversión extranjera, antofagasta |
| `ied_reg_III` | Stock de IED, Atacama | millones de dólares | anual | porcentual | Inversión extranjera directa acumulada en Atacama al cierre de cada año (el Banco Central agrupa algunas regiones). | ied, inversión extranjera, atacama |
| `ied_reg_IV` | Stock de IED, Coquimbo | millones de dólares | anual | porcentual | Inversión extranjera directa acumulada en Coquimbo al cierre de cada año (el Banco Central agrupa algunas regiones). | ied, inversión extranjera, coquimbo |
| `ied_reg_V` | Stock de IED, Valparaíso | millones de dólares | anual | porcentual | Inversión extranjera directa acumulada en Valparaíso al cierre de cada año (el Banco Central agrupa algunas regiones). | ied, inversión extranjera, valparaíso |
| `ied_reg_RM` | Stock de IED, Metropolitana | millones de dólares | anual | porcentual | Inversión extranjera directa acumulada en Metropolitana al cierre de cada año (el Banco Central agrupa algunas regiones). | ied, inversión extranjera, metropolitana |
| `ied_reg_VI` | Stock de IED, O'Higgins | millones de dólares | anual | porcentual | Inversión extranjera directa acumulada en O'Higgins al cierre de cada año (el Banco Central agrupa algunas regiones). | ied, inversión extranjera, o'higgins |
| `ied_reg_VII` | Stock de IED, Maule | millones de dólares | anual | porcentual | Inversión extranjera directa acumulada en Maule al cierre de cada año (el Banco Central agrupa algunas regiones). | ied, inversión extranjera, maule |
| `ied_reg_XVI_VIII_IX` | Stock de IED, Ñuble, Biobío y La Araucanía | millones de dólares | anual | porcentual | Inversión extranjera directa acumulada en Ñuble, Biobío y La Araucanía al cierre de cada año (el Banco Central agrupa algunas regiones). | ied, inversión extranjera, ñuble, biobío y la araucanía |
| `ied_reg_X_XIV_XI_XII` | Stock de IED, Los Lagos, Los Ríos, Aysén y Magallanes | millones de dólares | anual | porcentual | Inversión extranjera directa acumulada en Los Lagos, Los Ríos, Aysén y Magallanes al cierre de cada año (el Banco Central agrupa algunas regiones). | ied, inversión extranjera, los lagos, los ríos, aysén y magallanes |
| `ied_reg_no_asignado` | Stock de IED, sin región asignada | millones de dólares | anual | porcentual | Inversión extranjera directa acumulada en sin región asignada al cierre de cada año (el Banco Central agrupa algunas regiones). | ied, inversión extranjera, sin región asignada |

## Mercados de EE.UU.

| Clave | Nombre | Unidad | Frecuencia | Variación | Descripción | Sinónimos | Fuente |
|---|---|---|---|---|---|---|---|
| `ust_1` | Bono del Tesoro de EE.UU. a 1 año | % anual | diaria | diferencia | Rentabilidad anual de los bonos del gobierno de EE.UU. a 1 año. | treasury, bonos de eeuu, tasa de eeuu | Departamento del Tesoro de EE.UU. |
| `ust_2` | Bono del Tesoro de EE.UU. a 2 años | % anual | diaria | diferencia | Rentabilidad anual de los bonos del gobierno de EE.UU. a 2 años. | treasury, bonos de eeuu | Departamento del Tesoro de EE.UU. |
| `ust_3` | Bono del Tesoro de EE.UU. a 3 años | % anual | diaria | diferencia | Rentabilidad anual de los bonos del gobierno de EE.UU. a 3 años. | treasury, bonos de eeuu | Departamento del Tesoro de EE.UU. |
| `ust_5` | Bono del Tesoro de EE.UU. a 5 años | % anual | diaria | diferencia | Rentabilidad anual de los bonos del gobierno de EE.UU. a 5 años. | treasury, bonos de eeuu | Departamento del Tesoro de EE.UU. |
| `ust_10` | Bono del Tesoro de EE.UU. a 10 años | % anual | diaria | diferencia | Rentabilidad anual de los bonos del gobierno de EE.UU. a 10 años: la tasa de referencia del mundo. | treasury, bono a 10 años, tasa larga de eeuu | Departamento del Tesoro de EE.UU. |
| `tips_5` | Bono indexado (TIPS) a 5 años | % anual sobre la inflación | diaria | diferencia | Rentabilidad anual sobre la inflación de los bonos de EE.UU. a 5 años protegidos contra la inflación (tasa real). | tips, tasa real de eeuu | Departamento del Tesoro de EE.UU. |
| `tips_10` | Bono indexado (TIPS) a 10 años | % anual sobre la inflación | diaria | diferencia | Rentabilidad anual sobre la inflación de los bonos de EE.UU. a 10 años protegidos contra la inflación (tasa real). | tips, tasa real de eeuu | Departamento del Tesoro de EE.UU. |
| `effr` | Tasa efectiva de fondos federales | % anual | diaria | diferencia | Tasa a la que se prestan los bancos de EE.UU. de un día para otro; la Fed la mantiene dentro de su rango meta. | fed, tasa de la fed, fed funds, effr | Fed de Nueva York |
| `fed_low` | Rango meta de la Fed (piso) | % anual | diaria | diferencia | Límite inferior del rango que fija la Reserva Federal para su tasa de política. | fed, tasa de la fed, rango meta | Fed de Nueva York |
| `fed_high` | Rango meta de la Fed (techo) | % anual | diaria | diferencia | Límite superior del rango que fija la Reserva Federal para su tasa de política. | fed, tasa de la fed, rango meta | Fed de Nueva York |
| `dolar_global` | Índice amplio del dólar | índice (enero 2006 = 100) | diaria | porcentual | Valor del dólar frente a una canasta amplia de monedas de los socios comerciales de EE.UU. (Reserva Federal). Si sube, el dólar se fortalece en el mundo. Parecido al DXY, que usa solo seis monedas. | dxy, dólar global, fortaleza del dólar | FRED, Fed de St. Louis |
| `vix` | VIX | índice | diaria | porcentual | Índice de volatilidad esperada de la bolsa de EE.UU.: mide el nerviosismo de los mercados. | volatilidad, miedo, riesgo | FRED, Fed de St. Louis (Cboe) |

## Finanzas públicas (DIPRES)

Una serie mensual por partida, en millones de pesos. La descripción indica a qué partida pertenece.

| Clave | Partida | Variación | Descripción |
|---|---|---|---|
| `dipres_ingresos` | Ingresos totales | porcentual | Ingresos totales: monto mensual del Gobierno Central Total. |
| `dipres_tributarios` | Ingresos tributarios netos | porcentual | Ingresos tributarios netos, parte de «Ingresos totales»: monto mensual del Gobierno Central Total. |
| `dipres_renta` | Impuesto a la renta | porcentual | Impuesto a la renta, parte de «Ingresos tributarios netos»: monto mensual del Gobierno Central Total. |
| `dipres_renta_anual` | Declaración anual (operación renta) | porcentual | Declaración anual (operación renta), parte de «Impuesto a la renta»: monto mensual del Gobierno Central Total. |
| `dipres_renta_anual_impuesto` | Impuesto declarado | porcentual | Impuesto declarado, parte de «Declaración anual (operación renta)»: monto mensual del Gobierno Central Total. |
| `dipres_renta_anual_pagos` | Pagos y créditos ya imputados | porcentual | Pagos y créditos ya imputados, parte de «Declaración anual (operación renta)»: monto mensual del Gobierno Central Total. |
| `dipres_renta_mensual` | Declaración y pago mensual | porcentual | Declaración y pago mensual, parte de «Impuesto a la renta»: monto mensual del Gobierno Central Total. |
| `dipres_ppm` | Pagos provisionales mensuales (PPM) | porcentual | Pagos provisionales mensuales (PPM), parte de «Impuesto a la renta»: monto mensual del Gobierno Central Total. |
| `dipres_iva` | Impuesto al valor agregado (IVA) | porcentual | Impuesto al valor agregado (IVA), parte de «Ingresos tributarios netos»: monto mensual del Gobierno Central Total. |
| `dipres_iva_declarado` | IVA declarado | porcentual | IVA declarado, parte de «Impuesto al valor agregado (IVA)»: monto mensual del Gobierno Central Total. |
| `dipres_iva_constructoras` | Crédito especial empresas constructoras | porcentual | Crédito especial empresas constructoras, parte de «Impuesto al valor agregado (IVA)»: monto mensual del Gobierno Central Total. |
| `dipres_iva_devoluciones` | Devoluciones | porcentual | Devoluciones, parte de «Impuesto al valor agregado (IVA)»: monto mensual del Gobierno Central Total. |
| `dipres_especificos` | Impuestos a productos específicos | porcentual | Impuestos a productos específicos, parte de «Ingresos tributarios netos»: monto mensual del Gobierno Central Total. |
| `dipres_tabacos` | Tabacos, cigarros y cigarrillos | porcentual | Tabacos, cigarros y cigarrillos, parte de «Impuestos a productos específicos»: monto mensual del Gobierno Central Total. |
| `dipres_combustibles` | Combustibles | porcentual | Combustibles, parte de «Impuestos a productos específicos»: monto mensual del Gobierno Central Total. |
| `dipres_pesca` | Derechos de extracción (Ley de Pesca) | porcentual | Derechos de extracción (Ley de Pesca), parte de «Impuestos a productos específicos»: monto mensual del Gobierno Central Total. |
| `dipres_actos_juridicos` | Impuestos a los actos jurídicos | porcentual | Impuestos a los actos jurídicos, parte de «Ingresos tributarios netos»: monto mensual del Gobierno Central Total. |
| `dipres_comercio_exterior` | Impuestos al comercio exterior | porcentual | Impuestos al comercio exterior, parte de «Ingresos tributarios netos»: monto mensual del Gobierno Central Total. |
| `dipres_otros_tributarios` | Otros impuestos | porcentual | Otros impuestos, parte de «Ingresos tributarios netos»: monto mensual del Gobierno Central Total. |
| `dipres_otros_tributarios_fluctuacion` | Fluctuación de deudores y diferencias pendientes | porcentual | Fluctuación de deudores y diferencias pendientes, parte de «Otros impuestos»: monto mensual del Gobierno Central Total. |
| `dipres_otros_tributarios_resto` | Otros | porcentual | Otros, parte de «Otros impuestos»: monto mensual del Gobierno Central Total. |
| `dipres_cobre` | Cobre bruto (Codelco) | porcentual | Cobre bruto (Codelco), parte de «Ingresos totales»: monto mensual del Gobierno Central Total. |
| `dipres_imposiciones` | Imposiciones previsionales | porcentual | Imposiciones previsionales, parte de «Ingresos totales»: monto mensual del Gobierno Central Total. |
| `dipres_donaciones` | Donaciones | porcentual | Donaciones, parte de «Ingresos totales»: monto mensual del Gobierno Central Total. |
| `dipres_rentas_propiedad` | Rentas de la propiedad | porcentual | Rentas de la propiedad, parte de «Ingresos totales»: monto mensual del Gobierno Central Total. |
| `dipres_ingresos_operacion` | Ingresos de operación | porcentual | Ingresos de operación, parte de «Ingresos totales»: monto mensual del Gobierno Central Total. |
| `dipres_otros_ingresos` | Otros ingresos | porcentual | Otros ingresos, parte de «Ingresos totales»: monto mensual del Gobierno Central Total. |
| `dipres_venta_activos` | Venta de activos físicos | porcentual | Venta de activos físicos, parte de «Ingresos totales»: monto mensual del Gobierno Central Total. |
| `dipres_gastos` | Gastos totales | porcentual | Gastos totales: monto mensual del Gobierno Central Total. |
| `dipres_gasto_corriente` | Gasto corriente | porcentual | Gasto corriente, parte de «Gastos totales»: monto mensual del Gobierno Central Total. |
| `dipres_personal` | Personal | porcentual | Personal, parte de «Gasto corriente»: monto mensual del Gobierno Central Total. |
| `dipres_bienes_servicios` | Bienes y servicios de consumo y producción | porcentual | Bienes y servicios de consumo y producción, parte de «Gasto corriente»: monto mensual del Gobierno Central Total. |
| `dipres_intereses` | Intereses de la deuda | porcentual | Intereses de la deuda, parte de «Gasto corriente»: monto mensual del Gobierno Central Total. |
| `dipres_subsidios` | Subsidios y donaciones | porcentual | Subsidios y donaciones, parte de «Gasto corriente»: monto mensual del Gobierno Central Total. |
| `dipres_prestaciones` | Prestaciones previsionales | porcentual | Prestaciones previsionales, parte de «Gasto corriente»: monto mensual del Gobierno Central Total. |
| `dipres_otros_gastos` | Otros | porcentual | Otros, parte de «Gasto corriente»: monto mensual del Gobierno Central Total. |
| `dipres_gasto_capital` | Gasto de capital | porcentual | Gasto de capital, parte de «Gastos totales»: monto mensual del Gobierno Central Total. |
| `dipres_inversion` | Inversión | porcentual | Inversión, parte de «Gasto de capital»: monto mensual del Gobierno Central Total. |
| `dipres_transferencias_capital` | Transferencias de capital | porcentual | Transferencias de capital, parte de «Gasto de capital»: monto mensual del Gobierno Central Total. |
| `dipres_balance` | Balance efectivo | diferencia | Balance efectivo: monto mensual del Gobierno Central Total. |
| `dipres_resultado_operativo` | Resultado operativo bruto | diferencia | Resultado operativo bruto: monto mensual del Gobierno Central Total. |
| `dipres_mineria_privada` | Tributación minería privada | porcentual | Tributación minería privada: monto mensual del Gobierno Central Total. |
| `dipres_resto_contribuyentes` | Tributación resto de contribuyentes | porcentual | Tributación resto de contribuyentes: monto mensual del Gobierno Central Total. |

## Tablas

Datos con varias dimensiones (país, sector, edición), en formato largo: una fila por dato.

| Clave | Nombre | Unidad | Frecuencia | Descripción |
|---|---|---|---|---|
| `ied_paises` | Inversión extranjera directa por país y sector | millones de dólares | anual | Flujos y stock anual de inversión directa hacia Chile y desde Chile, por continente, país y sector económico. |
| `casen_desigualdad` | Desigualdad del ingreso de los hogares (CASEN) | Gini de 0 a 1; índices en veces; participación en % del ingreso | anual | Coeficiente de Gini, índices 10/10, 20/20 y 10/40 y participación de cada decil en el ingreso, por tipo de ingreso (del trabajo, autónomo y monetario; los subsidios, solo por decil), en cada edición de la encuesta. Calculados desde los microdatos con la metodología del Ministerio y validados contra sus cifras oficiales. |
| `proyecciones_ipom` | Proyecciones de crecimiento del PIB del Banco Central (IPoM) | % de crecimiento anual [mínimo, máximo] | trimestral | Rango de crecimiento del PIB que proyecta el Banco Central para cada año, en cada Informe de Política Monetaria. |
| `proyecciones_fmi` | Proyecciones de crecimiento del PIB de Chile del FMI | % de crecimiento anual | trimestral | Crecimiento del PIB de Chile que proyecta el FMI para cada año, en cada edición del World Economic Outlook. |

## Indicadores calculados (gold)

Los calcula `python/construir_gold.py` con las fórmulas de `python/calculos.py`. Los indicadores regionales (crecimiento del PIB y PIB per cápita) se muestran solo para la Región Metropolitana (igual para las 16). Además, `pib_per_capita.json` trae el PIB per cápita del último año móvil (nacional y ranking de regiones).

| Id | Nombre | Unidad | Frecuencia | Fórmula | Descripción |
|---|---|---|---|---|---|
| `inflacion` | Inflación anual (IPC) | % | mensual | Variación % del IPC general respecto de 12 meses atrás | Cuánto subieron los precios respecto del mismo mes del año anterior. |
| `inflacion_subyacente` | Inflación subyacente anual (IPC sin volátiles) | % | mensual | Variación % del IPC subyacente respecto de 12 meses atrás | Inflación sin alimentos ni energía: la tendencia de fondo de los precios. |
| `inflacion_volatil` | Inflación de volátiles anual | % | mensual | Variación % del IPC volátil respecto de 12 meses atrás | Variación en 12 meses de los precios de alimentos y energía. |
| `inflacion_mensual` | Inflación mensual (IPC) | % | mensual | Variación % del IPC general respecto del mes anterior | Cuánto subieron los precios respecto del mes anterior (el dato que publica el INE cada mes). |
| `desempleo_dif12m` | Desempleo: cambio en 12 meses | puntos porcentuales | mensual | Tasa de desempleo menos la del mismo mes del año anterior | Cuántos puntos subió o bajó la tasa de desempleo respecto del mismo mes del año anterior (así no se confunde con los cambios propios de cada época del año). |
| `pib_crecimiento` | Crecimiento del PIB | % | trimestral | Variación % del PIB real respecto de 4 trimestres atrás | Cuánto creció la economía respecto del mismo trimestre del año anterior. |
| `pib_per_capita` | PIB per cápita | pesos por habitante | anual | Suma de los 4 trimestres del PIB real × 10⁹ / población del año | Lo que produce la economía por habitante en un año (precios encadenados, referencia 2018). |
| `imacec_var12m` | IMACEC: variación en 12 meses | % | mensual | Variación % de imacec respecto del mismo mes del año anterior | Cuánto creció la actividad (IMACEC) respecto del mismo mes del año anterior. |
| `imacec_bienes_var12m` | IMACEC producción de bienes: variación en 12 meses | % | mensual | Variación % de imacec_bienes respecto del mismo mes del año anterior | Cuánto creció la actividad (IMACEC producción de bienes) respecto del mismo mes del año anterior. |
| `imacec_mineria_var12m` | IMACEC minería: variación en 12 meses | % | mensual | Variación % de imacec_mineria respecto del mismo mes del año anterior | Cuánto creció la actividad (IMACEC minería) respecto del mismo mes del año anterior. |
| `imacec_industria_var12m` | IMACEC industria: variación en 12 meses | % | mensual | Variación % de imacec_industria respecto del mismo mes del año anterior | Cuánto creció la actividad (IMACEC industria) respecto del mismo mes del año anterior. |
| `imacec_resto_bienes_var12m` | IMACEC resto de bienes: variación en 12 meses | % | mensual | Variación % de imacec_resto_bienes respecto del mismo mes del año anterior | Cuánto creció la actividad (IMACEC resto de bienes) respecto del mismo mes del año anterior. |
| `imacec_comercio_var12m` | IMACEC comercio: variación en 12 meses | % | mensual | Variación % de imacec_comercio respecto del mismo mes del año anterior | Cuánto creció la actividad (IMACEC comercio) respecto del mismo mes del año anterior. |
| `imacec_servicios_var12m` | IMACEC servicios: variación en 12 meses | % | mensual | Variación % de imacec_servicios respecto del mismo mes del año anterior | Cuánto creció la actividad (IMACEC servicios) respecto del mismo mes del año anterior. |
| `imacec_no_minero_var12m` | IMACEC no minero: variación en 12 meses | % | mensual | Variación % de imacec_no_minero respecto del mismo mes del año anterior | Cuánto creció la actividad (IMACEC no minero) respecto del mismo mes del año anterior. |
| `dolar_var12m` | Dólar observado: variación en 12 meses | % | diaria | Variación % de dolar respecto de la misma fecha del año anterior (en series diarias, el dato más cercano hasta 7 días antes) | Cuánto cambió (dólar observado) respecto de un año antes. |
| `cobre_var12m` | Precio del cobre: variación en 12 meses | % | diaria | Variación % de cobre respecto de la misma fecha del año anterior (en series diarias, el dato más cercano hasta 7 días antes) | Cuánto cambió (precio del cobre) respecto de un año antes. |
| `petroleo_wti_var12m` | Petróleo WTI: variación en 12 meses | % | diaria | Variación % de petroleo_wti respecto de la misma fecha del año anterior (en series diarias, el dato más cercano hasta 7 días antes) | Cuánto cambió (petróleo wti) respecto de un año antes. |
| `tc_cny_var12m` | Yuan chino (pesos por yuan): variación en 12 meses | % | diaria | Variación % de tc_cny respecto de la misma fecha del año anterior (en series diarias, el dato más cercano hasta 7 días antes) | Cuánto cambió (yuan chino (pesos por yuan)) respecto de un año antes. |
| `tc_eur_var12m` | Euro (pesos por euro): variación en 12 meses | % | diaria | Variación % de tc_eur respecto de la misma fecha del año anterior (en series diarias, el dato más cercano hasta 7 días antes) | Cuánto cambió (euro (pesos por euro)) respecto de un año antes. |
| `tc_ars_var12m` | Peso argentino (pesos chilenos por peso argentino): variación en 12 meses | % | diaria | Variación % de tc_ars respecto de la misma fecha del año anterior (en series diarias, el dato más cercano hasta 7 días antes) | Cuánto cambió (peso argentino (pesos chilenos por peso argentino)) respecto de un año antes. |
| `tc_jpy_var12m` | Yen japonés (pesos por yen): variación en 12 meses | % | diaria | Variación % de tc_jpy respecto de la misma fecha del año anterior (en series diarias, el dato más cercano hasta 7 días antes) | Cuánto cambió (yen japonés (pesos por yen)) respecto de un año antes. |
| `tcr_var12m` | Tipo de cambio real: variación en 12 meses | % | mensual | Variación % de tcr respecto de la misma fecha del año anterior (en series diarias, el dato más cercano hasta 7 días antes) | Cuánto cambió (tipo de cambio real) respecto de un año antes. |
| `tcr_5_var12m` | Tipo de cambio real con los 5 principales socios (TCR-5): variación en 12 meses | % | mensual | Variación % de tcr_5 respecto de la misma fecha del año anterior (en series diarias, el dato más cercano hasta 7 días antes) | Cuánto cambió (tipo de cambio real con los 5 principales socios (tcr-5)) respecto de un año antes. |
| `dolar_global_var12m` | Dólar global (índice amplio de la Fed): variación en 12 meses | % | diaria | Variación % de dolar_global respecto de la misma fecha del año anterior (en series diarias, el dato más cercano hasta 7 días antes) | Cuánto cambió (dólar global (índice amplio de la fed)) respecto de un año antes. |
| `vix_var12m` | VIX, volatilidad del S&P 500: variación en 12 meses | % | diaria | Variación % de vix respecto de la misma fecha del año anterior (en series diarias, el dato más cercano hasta 7 días antes) | Cuánto cambió (vix, volatilidad del s&p 500) respecto de un año antes. |
| `balance_fiscal_pib` | Balance fiscal (% del PIB) | % | anual | Suma de los 12 meses de dipres_balance / PIB nominal del año (4 trimestres de pib_total) × 100 | Ingresos menos gastos del Gobierno Central Total en el año: si es negativo, hubo déficit. Como % del PIB nominal del año. |
| `ingresos_fiscales_pib` | Ingresos fiscales (% del PIB) | % | anual | Suma de los 12 meses de dipres_ingresos / PIB nominal del año (4 trimestres de pib_total) × 100 | Todo lo que recaudó el Gobierno Central Total en el año. Como % del PIB nominal del año. |
| `gasto_fiscal_pib` | Gasto fiscal (% del PIB) | % | anual | Suma de los 12 meses de dipres_gastos / PIB nominal del año (4 trimestres de pib_total) × 100 | Todo lo que gastó el Gobierno Central Total en el año. Como % del PIB nominal del año. |
| `diferencial_tasas_2` | Diferencial de tasas Chile − EE.UU. a 2 años | puntos porcentuales | diaria | bcp_2 − ust_2, en los días con dato en ambos | Cuánto más rinde un bono del Banco Central en pesos (BCP) que uno del Tesoro de EE.UU., a 2 años. |
| `diferencial_tasas_5` | Diferencial de tasas Chile − EE.UU. a 5 años | puntos porcentuales | diaria | bcp_5 − ust_5, en los días con dato en ambos | Cuánto más rinde un bono del Banco Central en pesos (BCP) que uno del Tesoro de EE.UU., a 5 años. |
| `diferencial_tasas_10` | Diferencial de tasas Chile − EE.UU. a 10 años | puntos porcentuales | diaria | bcp_10 − ust_10, en los días con dato en ambos | Cuánto más rinde un bono del Banco Central en pesos (BCP) que uno del Tesoro de EE.UU., a 10 años. |
| `compensacion_inflacion_chile_5` | Compensación inflacionaria a 5 años, Chile | puntos porcentuales | diaria | bcp_5 − bcu_5, en los días con dato en ambos | Inflación promedio que descuenta el mercado para los próximos 5 años: tasa del bono en pesos menos la del bono en UF. |
| `compensacion_inflacion_eeuu_5` | Compensación inflacionaria a 5 años, EE.UU. | puntos porcentuales | diaria | ust_5 − tips_5, en los días con dato en ambos | Inflación promedio que descuenta el mercado en EE.UU. para los próximos 5 años: tasa del bono del Tesoro menos la del TIPS (bono indexado a la inflación). |
| `compensacion_inflacion_chile_10` | Compensación inflacionaria a 10 años, Chile | puntos porcentuales | diaria | bcp_10 − bcu_10, en los días con dato en ambos | Inflación promedio que descuenta el mercado para los próximos 10 años: tasa del bono en pesos menos la del bono en UF. |
| `compensacion_inflacion_eeuu_10` | Compensación inflacionaria a 10 años, EE.UU. | puntos porcentuales | diaria | ust_10 − tips_10, en los días con dato en ambos | Inflación promedio que descuenta el mercado en EE.UU. para los próximos 10 años: tasa del bono del Tesoro menos la del TIPS (bono indexado a la inflación). |
| `inversion_total` | Inversión total (formación bruta de capital fijo + variación de existencias) | miles de millones de pesos | trimestral | inversion (FBKF) + existencias, en los trimestres con ambos datos | Lo que se gasta en construcción, maquinaria y equipos, más el cambio en los inventarios de las empresas. |
| `gasto_gobierno` | Gasto de gobierno (composición del PIB) | miles de millones de pesos | trimestral | gasto_gob_nominal; si falta: pib_total − consumo_privado − inversión total − exportaciones + importaciones | Consumo del gobierno. Es la serie oficial; si falta un trimestre, se completa con lo que queda del PIB después de restar los otros componentes. |
| `pib_total_var12m` | PIB nominal: variación nominal en 12 meses | % | trimestral | Variación % de pib_total respecto del mismo trimestre del año anterior | Cuánto cambió (pib nominal) respecto del mismo trimestre del año anterior, en pesos corrientes (incluye el alza de precios). |
| `consumo_privado_var12m` | Consumo privado: variación nominal en 12 meses | % | trimestral | Variación % de consumo_privado respecto del mismo trimestre del año anterior | Cuánto cambió (consumo privado) respecto del mismo trimestre del año anterior, en pesos corrientes (incluye el alza de precios). |
| `peso_pib_consumo_privado` | Consumo privado: % del PIB | % | trimestral | consumo_privado / pib_total × 100, mismo trimestre | Qué parte del PIB nominal del trimestre corresponde a consumo privado. |
| `inversion_total_var12m` | Inversión total (formación bruta de capital fijo + variación de existencias): variación nominal en 12 meses | % | trimestral | Variación % de inversion_total respecto del mismo trimestre del año anterior | Cuánto cambió (inversión total (formación bruta de capital fijo + variación de existencias)) respecto del mismo trimestre del año anterior, en pesos corrientes (incluye el alza de precios). |
| `peso_pib_inversion_total` | Inversión total (formación bruta de capital fijo + variación de existencias): % del PIB | % | trimestral | inversion_total / pib_total × 100, mismo trimestre | Qué parte del PIB nominal del trimestre corresponde a inversión total (formación bruta de capital fijo + variación de existencias). |
| `gasto_gobierno_var12m` | Gasto de gobierno: variación nominal en 12 meses | % | trimestral | Variación % de gasto_gobierno respecto del mismo trimestre del año anterior | Cuánto cambió (gasto de gobierno) respecto del mismo trimestre del año anterior, en pesos corrientes (incluye el alza de precios). |
| `peso_pib_gasto_gobierno` | Gasto de gobierno: % del PIB | % | trimestral | gasto_gobierno / pib_total × 100, mismo trimestre | Qué parte del PIB nominal del trimestre corresponde a gasto de gobierno. |
| `exportaciones_var12m` | Exportaciones: variación nominal en 12 meses | % | trimestral | Variación % de exportaciones respecto del mismo trimestre del año anterior | Cuánto cambió (exportaciones) respecto del mismo trimestre del año anterior, en pesos corrientes (incluye el alza de precios). |
| `peso_pib_exportaciones` | Exportaciones: % del PIB | % | trimestral | exportaciones / pib_total × 100, mismo trimestre | Qué parte del PIB nominal del trimestre corresponde a exportaciones. |
| `importaciones_var12m` | Importaciones: variación nominal en 12 meses | % | trimestral | Variación % de importaciones respecto del mismo trimestre del año anterior | Cuánto cambió (importaciones) respecto del mismo trimestre del año anterior, en pesos corrientes (incluye el alza de precios). |
| `peso_pib_importaciones` | Importaciones: % del PIB | % | trimestral | importaciones / pib_total × 100, mismo trimestre | Qué parte del PIB nominal del trimestre corresponde a importaciones. |
| `fuerza_de_trabajo_regiones` | Fuerza de trabajo, suma de las regiones | miles de personas | mensual | Suma de labor_ftr_reg de las 16 regiones, en los meses con dato en todas | Personas que trabajan o buscan trabajo en todo el país, sumando las 16 regiones (trimestre móvil). |
| `ocupados_regiones` | Ocupados, suma de las regiones | miles de personas | mensual | Suma de labor_ocu_reg de las 16 regiones, en los meses con dato en todas | Personas con empleo en todo el país, sumando las 16 regiones (trimestre móvil). |
| `desempleo_regiones` | Tasa de desempleo, suma de las regiones | % | mensual | (1 − ocupados_regiones / fuerza_de_trabajo_regiones) × 100 | Porcentaje de la fuerza de trabajo del país que busca empleo y no lo encuentra, calculado con la suma de las 16 regiones (trimestre móvil). |
| `pib_reg_RM_var12m` | Crecimiento del PIB regional, Metropolitana | % | trimestral | Variación % de pib_reg_RM respecto del mismo trimestre del año anterior | Cuánto creció la economía de la región de Metropolitana respecto del mismo trimestre del año anterior. |
| `pib_per_capita_RM` | PIB per cápita, Metropolitana | pesos por habitante | anual | Suma de los 4 trimestres del PIB regional real × 10⁹ / población regional del año | Lo que produce la región de Metropolitana por habitante en un año (precios encadenados, referencia 2018). |

## Semáforo

El color lo decide una regla fija de `python/semaforo.py` con los umbrales de `config/semaforo.yaml`. Un valor justo en un límite cuenta para el mejor de los dos colores.

| Tema | Indicador | Se mira | Verde | Amarillo | Rojo | Fundamento |
|---|---|---|---|---|---|---|
| Inflación | `inflacion` | último dato | entre 2% y 4% | entre 1% y 2%, o entre 4% y 5% | menos de 1%, o más de 5% | El Banco Central tiene como meta una inflación de 3% anual, con un rango de tolerancia de 2% a 4%. Fuera de ese rango, los precios suben demasiado rápido (o demasiado lento). |
| Inflación subyacente | `inflacion_subyacente` | último dato | entre 2% y 4% | entre 1% y 2%, o entre 4% y 5% | menos de 1%, o más de 5% | Misma meta de 3% (rango de 2% a 4%), aplicada a la inflación sin alimentos ni energía: muestra si el alza de precios es persistente y no solo un golpe pasajero. |
| Crecimiento de la actividad | `imacec_var12m` | promedio de los últimos 3 datos | 2% o más | entre 0% y 2% | menos de 0% | Crecer alrededor de 2% al año es lo que la economía chilena puede sostener según las estimaciones del Banco Central (su crecimiento de tendencia). Bajo 0%, la economía se achica. Se usa el promedio de 3 meses del IMACEC para no reaccionar a un mes aislado. |
| Desempleo | `desempleo_dif12m` | último dato | +0,3 pp o menos | entre +0,3 pp y +1 pp | más de +1 pp | Se mira cuánto cambió la tasa de desempleo en un año (contra el mismo mes, para no confundirse con la época del año). Un alza de más de 1 punto en 12 meses suele aparecer cuando la economía entra en recesión. |
| Dólar | `dolar_var12m` | último dato | entre -10% y 10% | entre -20% y -10%, o entre 10% y 20% | menos de -20%, o más de 20% | Lo que preocupa es un movimiento brusco en cualquier dirección: un dólar mucho más caro encarece lo importado y empuja la inflación; uno mucho más barato reduce los ingresos de los exportadores. Se mira la variación en 12 meses. |
| Balance fiscal | `balance_fiscal_pib` | último dato | -1% o más | entre -3% y -1% | menos de -3% | Un déficit (gastar más de lo que se recauda) se paga con deuda. Déficits sobre 3% del PIB hacen crecer la deuda pública rápido; bajo 1%, son fáciles de sostener. Se mira el último año completo. |
