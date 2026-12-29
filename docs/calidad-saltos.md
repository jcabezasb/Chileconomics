# Revisión de saltos: cómo se revisa cada serie

> Archivo generado por `npm run calidad:documento` (`python/documentar_saltos.py`) con los datos de silver.
> El método está en `python/saltos.py` y los números en `config/calidad.yaml` (sección `saltos`). No se edita
> a mano.

Después de cada sincronización, `python/calidad.py` mira el último dato de cada serie y avisa (en el issue
"Avisos de datos") si es **muy anormal comparado con la historia de esa misma serie**: si su cambio respecto
del dato anterior está a más de N desviaciones de lo habitual. Un cambio de 3 puntos es enorme para el IPC y
normal para las exportaciones de cerezas; por eso cada serie se mide contra sí misma.

## Cómo se mide

1. **Qué cambio se mira** (columna «Método»):
   - **% (log)**: series siempre positivas (índices, montos, precios). Cambio porcentual respecto del dato
     anterior, en logaritmo.
   - **con piso**: series positivas con períodos en cero o casi cero (fruta fuera de temporada). Se les suma
     un piso (5% de su nivel del último año) para que pasar de 0,01 a 0,24 no sea un
     alza de 2.300%.
   - **diferencia**: tasas y series que cambian de signo. Diferencia simple, en su unidad.
   - **escalonada**: se mueven de a escalones decididos por alguien (TPM, tasa de la Fed). Su variación
     habitual es cero, así que se revisan con un límite fijo en puntos.
2. **estacional (x%)**: si el mes (o trimestre) del año explica al menos el
   25% de los cambios de una serie, se le descuenta lo que suele cambiar ese mes
   (mediana de los últimos 5 años). El porcentaje es esa parte explicada.
3. **Lo habitual**: mediana y dispersión de los cambios en la historia reciente (diarias: 250
   datos; mensuales: 120; trimestrales: 40; anuales: toda la historia).
   La dispersión es la mediana de las desviaciones absolutas (MAD × 1,4826, una desviación estándar que no se
   infla con unos pocos datos extremos); en las diarias, la desviación estándar común del último año.
   En las series de temporada (con piso y estacionales, como la fruta) se usa la dispersión de ese mismo mes en
   otros años si es mayor: los meses sin exportaciones no varían y harían parecer anormal cualquier noviembre.
4. **Cuándo avisa**: a más de 5 desviaciones en mensuales, trimestrales y anuales, y
   de 6 en las diarias. Las series con poca historia usan el límite fijo de antes.

## Prueba hacia atrás (desde 2016)

Cada dato desde 2016 medido con la historia que había hasta el dato anterior, como si la revisión hubiera
corrido ese día. Los avisos de una serie aparecen en su fila, con las desviaciones entre paréntesis (signo:
subió o bajó).

**Avisos por año:** 2016: 8, 2017: 5, 2018: 9, 2019: 29, 2020: 124, 2021: 35, 2022: 23, 2023: 18, 2024: 6, 2025: 5, 2026: 15.

**Por frecuencia:** diaria 95, mensual 159, trimestral 23.

**Métodos:** % (log), estacional: 209; % (log): 126; diferencia: 41; % (log), con piso: 10; % (log), con piso, estacional: 9; diferencia, estacional: 7; escalonada (límite fijo): 7.

## Actividad (8 series, 23 avisos)

| Clave | Serie | Frecuencia | Método | Por qué | Avisos | Cuándo |
|---|---|---|---|---|---|---|
| `imacec_servicios` | IMACEC servicios | mensual | % (log), estacional (90%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 90% de sus cambios) | 16 | 2019-10 (-13,8), 2019-12 (+9,9), 2020-03 (-10,7), 2020-04 (-24,2), 2020-07 (+5,5), 2020-09 (+11,7), 2020-10 (-5,5), 2020-12 (+9,1) y 8 más |
| `imacec` | IMACEC | mensual | % (log), estacional (90%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 90% de sus cambios) | 4 | 2019-10 (-5,1), 2019-12 (+5,5), 2020-03 (-5,3), 2020-04 (-11,0) |
| `imacec_no_minero` | IMACEC no minero | mensual | % (log), estacional (89%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 89% de sus cambios) | 2 | 2020-03 (-5,1), 2020-04 (-10,5) |
| `imacec_comercio` | IMACEC comercio | mensual | % (log), estacional (82%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 82% de sus cambios) | 1 | 2020-04 (-6,0) |
| `imacec_bienes` | IMACEC producción de bienes | mensual | % (log), estacional (84%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 84% de sus cambios) | 0 | — |
| `imacec_industria` | IMACEC industria | mensual | % (log), estacional (68%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 68% de sus cambios) | 0 | — |
| `imacec_mineria` | IMACEC minería | mensual | % (log), estacional (69%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 69% de sus cambios) | 0 | — |
| `imacec_resto_bienes` | IMACEC resto de bienes | mensual | % (log), estacional (88%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 88% de sus cambios) | 0 | — |

## Comercio exterior (166 series, 42 avisos)

| Clave | Serie | Frecuencia | Método | Por qué | Avisos | Cuándo |
|---|---|---|---|---|---|---|
| `impo_gas_natural_gaseoso` | Importaciones de gas natural gaseoso | mensual | % (log), con piso | siempre positiva: se mide el cambio porcentual, con piso porque tiene períodos en cero o casi cero | 4 | 2017-09 (+9,9), 2017-10 (+9,7), 2017-11 (-9,4), 2018-01 (+8,4) |
| `impo_gasolinas` | Importaciones de gasolinas | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 4 | 2020-08 (-5,5), 2021-05 (-5,3), 2026-01 (-10,3), 2026-02 (+10,7) |
| `expo_cuci_12` | Exportaciones de otras bebidas y tabaco (clasificación CUCI) | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 3 | 2024-09 (-5,4), 2024-10 (+6,8), 2025-09 (+5,1) |
| `expo_cuci_7` | Exportaciones de maquinaria y equipo de transporte (clasificación CUCI) | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 3 | 2020-04 (+8,0), 2020-07 (-9,0), 2021-04 (+6,6) |
| `expo_cuci_72` | Exportaciones de otra maquinaria y equipo de transporte (clasificación CUCI) | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 3 | 2020-04 (+7,8), 2020-07 (-7,8), 2021-04 (+5,8) |
| `expo_material_transporte` | Exportaciones de material de transporte | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 3 | 2020-04 (+6,5), 2020-07 (-8,0), 2021-04 (+5,7) |
| `expo_metalicos_maquinaria` | Exportaciones de productos metálicos, maquinaria y equipos | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 3 | 2020-04 (+6,6), 2020-07 (-7,5), 2021-04 (+5,3) |
| `expo_plata` | Exportaciones de plata | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 3 | 2019-10 (+5,8), 2023-04 (-16,5), 2023-05 (+17,3) |
| `expo_carne_ave` | Exportaciones de carne de ave | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 2 | 2023-04 (-19,5), 2023-05 (+13,4) |
| `expo_cuci_9` | Exportaciones de mercancías y operaciones no clasificadas (clasificación CUCI) | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 2 | 2023-04 (-5,6), 2023-05 (+7,9) |
| `expo_neumaticos` | Exportaciones de neumáticos | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 2 | 2020-05 (-9,9), 2020-08 (+5,9) |
| `expo_oro` | Exportaciones de oro | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 2 | 2023-04 (-6,3), 2023-05 (+8,3) |
| `expo_alambre_cobre` | Exportaciones de alambre de cobre | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 1 | 2026-02 (-5,5) |
| `expo_cartulina` | Exportaciones de cartulina | mensual | % (log), estacional (30%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 30% de sus cambios) | 1 | 2017-11 (-7,3) |
| `expo_cuci_66` | Exportaciones de otros artículos manufacturados según el material (clasificación CUCI) | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 1 | 2020-05 (-6,1) |
| `expo_cuci_82` | Exportaciones de otros artículos manufacturados diversos (clasificación CUCI) | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 1 | 2020-04 (-7,0) |
| `expo_litio_sulfato` | Exportaciones de sulfato de litio | mensual | % (log), con piso | siempre positiva: se mide el cambio porcentual, con piso porque tiene períodos en cero o casi cero | 1 | 2022-02 (-5,1) |
| `impo_automoviles` | Importaciones de automóviles | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 1 | 2020-07 (+5,2) |
| `impo_fibra_tejido` | Importaciones de fibra y tejido | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 1 | 2020-04 (+6,1) |
| `impo_petroleo` | Importaciones de petróleo | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 1 | 2020-05 (-6,1) |
| `expo_abonos` | Exportaciones de abonos | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_aceite_pescado` | Exportaciones de aceite de pescado | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_agro` | Exportaciones de agro, silvicultura y pesca | mensual | % (log), estacional (87%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 87% de sus cambios) | 0 | — |
| `expo_alimentos` | Exportaciones de alimentos | mensual | % (log), estacional (45%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 45% de sus cambios) | 0 | — |
| `expo_arandano` | Exportaciones de arándano | mensual | % (log), con piso, estacional (90%) | siempre positiva: se mide el cambio porcentual, con piso porque tiene períodos en cero o casi cero; estacional (el mes del año explica el 90% de sus cambios) | 0 | — |
| `expo_bebidas_no_alcoholicas` | Exportaciones de bebidas no alcohólicas | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_bebidas_tabaco` | Exportaciones de bebidas y tabaco | mensual | % (log), estacional (52%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 52% de sus cambios) | 0 | — |
| `expo_carne_cerdo` | Exportaciones de carne de cerdo | mensual | % (log), estacional (27%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 27% de sus cambios) | 0 | — |
| `expo_celulosa_blanqueada_conifera` | Exportaciones de celulosa blanqueada y semiblanqueada de conífera | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_celulosa_blanqueada_eucaliptus` | Exportaciones de celulosa blanqueada y semiblanqueada de eucaliptus | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_celulosa_cruda_conifera` | Exportaciones de celulosa cruda de conífera | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_celulosa_papel` | Exportaciones de celulosa, papel y otros | mensual | % (log), estacional (25%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 25% de sus cambios) | 0 | — |
| `expo_cereza` | Exportaciones de cereza | mensual | % (log), con piso, estacional (95%) | siempre positiva: se mide el cambio porcentual, con piso porque tiene períodos en cero o casi cero; estacional (el mes del año explica el 95% de sus cambios) | 0 | — |
| `expo_chips_madera` | Exportaciones de chips de madera | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_ciruela` | Exportaciones de ciruela | mensual | % (log), con piso, estacional (92%) | siempre positiva: se mide el cambio porcentual, con piso porque tiene períodos en cero o casi cero; estacional (el mes del año explica el 92% de sus cambios) | 0 | — |
| `expo_cobre` | Exportaciones de cobre | mensual | % (log), estacional (57%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 57% de sus cambios) | 0 | — |
| `expo_cobre_catodos` | Exportaciones de cátodos de cobre | mensual | % (log), estacional (53%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 53% de sus cambios) | 0 | — |
| `expo_cobre_concentrados` | Exportaciones de concentrados de cobre | mensual | % (log), estacional (38%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 38% de sus cambios) | 0 | — |
| `expo_conservas_pescado` | Exportaciones de conservas de pescado | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_cuci_0` | Exportaciones de productos alimenticios y animales vivos (clasificación CUCI) | mensual | % (log), estacional (79%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 79% de sus cambios) | 0 | — |
| `expo_cuci_01` | Exportaciones de pescado, crustáceos, moluscos e invertebrados acuáticos, y sus preparados (clasificación CUCI) | mensual | % (log), estacional (41%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 41% de sus cambios) | 0 | — |
| `expo_cuci_02` | Exportaciones de legumbres y frutas (clasificación CUCI) | mensual | % (log), estacional (85%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 85% de sus cambios) | 0 | — |
| `expo_cuci_03` | Exportaciones de forraje para animales (excepto cereales sin moler) (clasificación CUCI) | mensual | % (log), estacional (30%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 30% de sus cambios) | 0 | — |
| `expo_cuci_04` | Exportaciones de carne y preparados de carne (clasificación CUCI) | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_cuci_05` | Exportaciones de productos y preparados comestibles diversos (clasificación CUCI) | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_cuci_06` | Exportaciones de cereales y preparados de cereales (clasificación CUCI) | mensual | % (log), estacional (60%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 60% de sus cambios) | 0 | — |
| `expo_cuci_07` | Exportaciones de otros productos alimenticios y animales vivos (clasificación CUCI) | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_cuci_1` | Exportaciones de bebidas y tabaco (clasificación CUCI) | mensual | % (log), estacional (53%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 53% de sus cambios) | 0 | — |
| `expo_cuci_11` | Exportaciones de bebidas (clasificación CUCI) | mensual | % (log), estacional (52%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 52% de sus cambios) | 0 | — |
| `expo_cuci_2` | Exportaciones de materiales crudos no comestibles, excepto los combustibles (clasificación CUCI) | mensual | % (log), estacional (37%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 37% de sus cambios) | 0 | — |
| `expo_cuci_21` | Exportaciones de concentrados y desechos de metales (clasificación CUCI) | mensual | % (log), estacional (39%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 39% de sus cambios) | 0 | — |
| `expo_cuci_22` | Exportaciones de pasta y desperdicio de papel (clasificación CUCI) | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_cuci_23` | Exportaciones de corcho y madera (clasificación CUCI) | mensual | % (log), estacional (25%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 25% de sus cambios) | 0 | — |
| `expo_cuci_24` | Exportaciones de productos animales y vegetales (clasificación CUCI) | mensual | % (log), estacional (46%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 46% de sus cambios) | 0 | — |
| `expo_cuci_25` | Exportaciones de otros materiales crudos no comestibles (clasificación CUCI) | mensual | % (log), estacional (26%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 26% de sus cambios) | 0 | — |
| `expo_cuci_3` | Exportaciones de combustibles y lubricantes, minerales y productos conexos (clasificación CUCI) | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_cuci_31` | Exportaciones de petróleo, sus derivados y productos conexos (clasificación CUCI) | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_cuci_32` | Exportaciones de otros combustibles y lubricantes (clasificación CUCI) | mensual | % (log), con piso | siempre positiva: se mide el cambio porcentual, con piso porque tiene períodos en cero o casi cero | 0 | — |
| `expo_cuci_4` | Exportaciones de aceites, grasas y ceras de origen vegetal y animal (clasificación CUCI) | mensual | % (log), estacional (26%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 26% de sus cambios) | 0 | — |
| `expo_cuci_5` | Exportaciones de productos químicos y productos conexos (clasificación CUCI) | mensual | % (log), estacional (31%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 31% de sus cambios) | 0 | — |
| `expo_cuci_51` | Exportaciones de productos químicos orgánicos (clasificación CUCI) | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_cuci_52` | Exportaciones de productos químicos inorgánicos (clasificación CUCI) | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_cuci_53` | Exportaciones de abonos (clasificación CUCI) | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_cuci_54` | Exportaciones de otros productos químicos y conexos (clasificación CUCI) | mensual | % (log), estacional (37%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 37% de sus cambios) | 0 | — |
| `expo_cuci_6` | Exportaciones de artículos manufacturados, clasificados según el material (clasificación CUCI) | mensual | % (log), estacional (53%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 53% de sus cambios) | 0 | — |
| `expo_cuci_61` | Exportaciones de metales no ferrosos (clasificación CUCI) | mensual | % (log), estacional (54%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 54% de sus cambios) | 0 | — |
| `expo_cuci_62` | Exportaciones de manufacturas de corcho y de madera, excepto muebles (clasificación CUCI) | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_cuci_63` | Exportaciones de papel, cartón y artículos de pasta de papel (clasificación CUCI) | mensual | % (log), estacional (35%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 35% de sus cambios) | 0 | — |
| `expo_cuci_64` | Exportaciones de manufacturas de metales (clasificación CUCI) | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_cuci_65` | Exportaciones de hilados, tejidos y artículos de fibras textiles (clasificación CUCI) | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_cuci_71` | Exportaciones de vehículos de carretera (clasificación CUCI) | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_cuci_8` | Exportaciones de artículos manufacturados diversos (clasificación CUCI) | mensual | % (log), estacional (25%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 25% de sus cambios) | 0 | — |
| `expo_cuci_81` | Exportaciones de artículos manufacturados (clasificación CUCI) | mensual | % (log), estacional (37%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 37% de sus cambios) | 0 | — |
| `expo_ferromolibdeno` | Exportaciones de ferromolibdeno | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_forestal` | Exportaciones de forestal y muebles de madera | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_fruta` | Exportaciones de fruta | mensual | % (log), estacional (88%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 88% de sus cambios) | 0 | — |
| `expo_fruta_congelada` | Exportaciones de fruta congelada | mensual | % (log), estacional (59%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 59% de sus cambios) | 0 | — |
| `expo_fruta_conserva` | Exportaciones de fruta en conserva | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_fruta_deshidratada` | Exportaciones de fruta deshidratada | mensual | % (log), estacional (73%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 73% de sus cambios) | 0 | — |
| `expo_harina_pescado` | Exportaciones de harina de pescado | mensual | % (log), estacional (28%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 28% de sus cambios) | 0 | — |
| `expo_hierro` | Exportaciones de hierro | mensual | % (log), estacional (30%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 30% de sus cambios) | 0 | — |
| `expo_industriales` | Exportaciones de industria | mensual | % (log), estacional (48%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 48% de sus cambios) | 0 | — |
| `expo_jugo_fruta` | Exportaciones de jugo de fruta | mensual | % (log), estacional (51%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 51% de sus cambios) | 0 | — |
| `expo_kiwi` | Exportaciones de kiwi | mensual | % (log), con piso, estacional (92%) | siempre positiva: se mide el cambio porcentual, con piso porque tiene períodos en cero o casi cero; estacional (el mes del año explica el 92% de sus cambios) | 0 | — |
| `expo_litio_carbonato` | Exportaciones de carbonato de litio | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_litio_hidroxido` | Exportaciones de hidróxido de litio | mensual | % (log), con piso | siempre positiva: se mide el cambio porcentual, con piso porque tiene períodos en cero o casi cero | 0 | — |
| `expo_madera_aserrada` | Exportaciones de madera aserrada | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_madera_contrachapada` | Exportaciones de madera contrachapada | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_madera_perfilada` | Exportaciones de madera perfilada | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_manufacturas_metalicas` | Exportaciones de manufacturas metálicas | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_manzana` | Exportaciones de manzana | mensual | % (log), con piso, estacional (92%) | siempre positiva: se mide el cambio porcentual, con piso porque tiene períodos en cero o casi cero; estacional (el mes del año explica el 92% de sus cambios) | 0 | — |
| `expo_maquinaria_equipos` | Exportaciones de maquinaria y equipos | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_merluza` | Exportaciones de merluza | mensual | % (log), estacional (40%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 40% de sus cambios) | 0 | — |
| `expo_metalica_basica` | Exportaciones de industria metálica básica | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_metanol` | Exportaciones de metanol | mensual | % (log), con piso | siempre positiva: se mide el cambio porcentual, con piso porque tiene períodos en cero o casi cero | 0 | — |
| `expo_mineria` | Exportaciones de minería | mensual | % (log), estacional (57%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 57% de sus cambios) | 0 | — |
| `expo_molibdeno_concentrado` | Exportaciones de concentrado de molibdeno | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_moluscos_crustaceos` | Exportaciones de moluscos y crustáceos | mensual | % (log), estacional (45%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 45% de sus cambios) | 0 | — |
| `expo_nitrato_potasio` | Exportaciones de nitrato de potasio | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_otros_agropecuarios` | Exportaciones de otros agropecuarios | mensual | % (log), estacional (66%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 66% de sus cambios) | 0 | — |
| `expo_otros_industriales` | Exportaciones de otros productos industriales | mensual | % (log), estacional (25%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 25% de sus cambios) | 0 | — |
| `expo_oxido_molibdeno` | Exportaciones de óxido de molibdeno | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_palta` | Exportaciones de palta | mensual | % (log), con piso, estacional (83%) | siempre positiva: se mide el cambio porcentual, con piso porque tiene períodos en cero o casi cero; estacional (el mes del año explica el 83% de sus cambios) | 0 | — |
| `expo_pera` | Exportaciones de pera | mensual | % (log), con piso, estacional (87%) | siempre positiva: se mide el cambio porcentual, con piso porque tiene períodos en cero o casi cero; estacional (el mes del año explica el 87% de sus cambios) | 0 | — |
| `expo_pesca_extractiva` | Exportaciones de pesca extractiva | mensual | % (log), estacional (32%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 32% de sus cambios) | 0 | — |
| `expo_quimicos` | Exportaciones de productos químicos | mensual | % (log), estacional (35%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 35% de sus cambios) | 0 | — |
| `expo_sal` | Exportaciones de sal marina y de mesa | mensual | % (log), estacional (28%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 28% de sus cambios) | 0 | — |
| `expo_salmon` | Exportaciones de salmón | mensual | % (log), estacional (56%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 56% de sus cambios) | 0 | — |
| `expo_semilla_hortalizas` | Exportaciones de semilla de hortalizas | mensual | % (log), estacional (59%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 59% de sus cambios) | 0 | — |
| `expo_semilla_maiz` | Exportaciones de semilla de maíz | mensual | % (log), con piso, estacional (68%) | siempre positiva: se mide el cambio porcentual, con piso porque tiene períodos en cero o casi cero; estacional (el mes del año explica el 68% de sus cambios) | 0 | — |
| `expo_silvicola` | Exportaciones de sector silvícola | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_tableros_fibra` | Exportaciones de tableros de fibra de madera | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_total` | Exportaciones de bienes | mensual | % (log), estacional (54%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 54% de sus cambios) | 0 | — |
| `expo_trucha` | Exportaciones de trucha | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_uva` | Exportaciones de uva | mensual | % (log), con piso, estacional (94%) | siempre positiva: se mide el cambio porcentual, con piso porque tiene períodos en cero o casi cero; estacional (el mes del año explica el 94% de sus cambios) | 0 | — |
| `expo_vino_embotellado` | Exportaciones de vino embotellado | mensual | % (log), estacional (58%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 58% de sus cambios) | 0 | — |
| `expo_vino_granel` | Exportaciones de vino a granel y otros | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `expo_yodo` | Exportaciones de yodo | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `impo_abono` | Importaciones de abono | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `impo_aceite_lubricante` | Importaciones de aceite lubricante | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `impo_aparatos_comunicacion` | Importaciones de aparatos electrónicos de comunicación | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `impo_aparatos_medicos` | Importaciones de aparatos médicos | mensual | % (log), estacional (39%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 39% de sus cambios) | 0 | — |
| `impo_azucar` | Importaciones de azúcar y endulzantes | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `impo_bebidas_alcoholes` | Importaciones de bebidas y alcoholes | mensual | % (log), estacional (34%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 34% de sus cambios) | 0 | — |
| `impo_bombas_compresores` | Importaciones de bombas y compresores | mensual | % (log), estacional (25%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 25% de sus cambios) | 0 | — |
| `impo_buses` | Importaciones de buses | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `impo_calderas` | Importaciones de calderas de vapor | mensual | % (log), con piso | siempre positiva: se mide el cambio porcentual, con piso porque tiene períodos en cero o casi cero | 0 | — |
| `impo_calzado` | Importaciones de calzado | mensual | % (log), estacional (61%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 61% de sus cambios) | 0 | — |
| `impo_camiones` | Importaciones de camiones y vehículos de carga | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `impo_capital` | Importaciones de bienes de capital | mensual | % (log), estacional (41%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 41% de sus cambios) | 0 | — |
| `impo_carbon` | Importaciones de carbón mineral | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `impo_carne` | Importaciones de carne | mensual | % (log), estacional (43%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 43% de sus cambios) | 0 | — |
| `impo_carton_papel` | Importaciones de cartón y papel elaborados, y otros | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `impo_celulares` | Importaciones de celulares | mensual | % (log), estacional (49%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 49% de sus cambios) | 0 | — |
| `impo_computadores` | Importaciones de computadores | mensual | % (log), estacional (39%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 39% de sus cambios) | 0 | — |
| `impo_consumo` | Importaciones de bienes de consumo | mensual | % (log), estacional (38%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 38% de sus cambios) | 0 | — |
| `impo_control_electrico` | Importaciones de aparatos de control eléctrico | mensual | % (log), estacional (31%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 31% de sus cambios) | 0 | — |
| `impo_diesel` | Importaciones de diésel | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `impo_durables` | Importaciones de bienes de consumo durables | mensual | % (log), estacional (40%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 40% de sus cambios) | 0 | — |
| `impo_electrodomesticos` | Importaciones de electrodomésticos | mensual | % (log), estacional (27%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 27% de sus cambios) | 0 | — |
| `impo_energeticos` | Importaciones de productos energéticos | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `impo_equipos_computacionales` | Importaciones de equipos computacionales | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `impo_gas_licuado` | Importaciones de gas licuado | mensual | % (log), estacional (25%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 25% de sus cambios) | 0 | — |
| `impo_gas_natural_licuado` | Importaciones de gas natural licuado | mensual | % (log), con piso | siempre positiva: se mide el cambio porcentual, con piso porque tiene períodos en cero o casi cero | 0 | — |
| `impo_intermedios` | Importaciones de bienes intermedios | mensual | % (log), estacional (27%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 27% de sus cambios) | 0 | — |
| `impo_maquinaria_mineria` | Importaciones de maquinaria para la minería y la construcción | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `impo_medicamentos` | Importaciones de medicamentos | mensual | % (log), estacional (34%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 34% de sus cambios) | 0 | — |
| `impo_molibdeno_concentrado` | Importaciones de concentrado de molibdeno | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `impo_motores_generadores` | Importaciones de motores, generadores y transformadores eléctricos | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `impo_motores_turbinas` | Importaciones de motores y turbinas | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `impo_otra_maquinaria` | Importaciones de otra maquinaria | mensual | % (log), estacional (35%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 35% de sus cambios) | 0 | — |
| `impo_otros_alimentos` | Importaciones de otros alimentos | mensual | % (log), estacional (35%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 35% de sus cambios) | 0 | — |
| `impo_otros_consumo` | Importaciones de otros bienes de consumo | mensual | % (log), estacional (38%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 38% de sus cambios) | 0 | — |
| `impo_otros_vehiculos` | Importaciones de otros vehículos de transporte | mensual | % (log), con piso | siempre positiva: se mide el cambio porcentual, con piso porque tiene períodos en cero o casi cero | 0 | — |
| `impo_partes_maquinaria_mineria` | Importaciones de partes y piezas de maquinaria para la minería y la construcción | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `impo_partes_otras_maquinarias` | Importaciones de partes y piezas de otras maquinarias y equipos | mensual | % (log), estacional (44%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 44% de sus cambios) | 0 | — |
| `impo_perfumes` | Importaciones de perfumes | mensual | % (log), estacional (41%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 41% de sus cambios) | 0 | — |
| `impo_productos_metalicos` | Importaciones de productos metálicos | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `impo_quimicos` | Importaciones de productos químicos | mensual | % (log), estacional (30%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 30% de sus cambios) | 0 | — |
| `impo_resto_intermedios` | Importaciones de resto de bienes intermedios | mensual | % (log), estacional (48%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 48% de sus cambios) | 0 | — |
| `impo_semidurables` | Importaciones de bienes de consumo semidurables | mensual | % (log), estacional (56%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 56% de sus cambios) | 0 | — |
| `impo_televisores` | Importaciones de televisores | mensual | % (log), estacional (32%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 32% de sus cambios) | 0 | — |
| `impo_total` | Importaciones de bienes | mensual | % (log), estacional (36%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 36% de sus cambios) | 0 | — |
| `impo_total_fob` | Importaciones de bienes (valor FOB) | mensual | % (log), estacional (36%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 36% de sus cambios) | 0 | — |
| `impo_trigo_maiz` | Importaciones de trigo y maíz | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `impo_vestuario` | Importaciones de vestuario | mensual | % (log), estacional (59%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 59% de sus cambios) | 0 | — |

## Cuentas nacionales (8 series, 11 avisos)

| Clave | Serie | Frecuencia | Método | Por qué | Avisos | Cuándo |
|---|---|---|---|---|---|---|
| `consumo_privado` | Consumo privado | trimestral | % (log), estacional (56%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 56% de sus cambios) | 5 | 2019-10 (-6,2), 2020-04 (-22,2), 2020-07 (+16,6), 2020-10 (+8,0), 2021-07 (+8,5) |
| `pib_real` | PIB real | trimestral | % (log), estacional (77%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 77% de sus cambios) | 4 | 2019-10 (-5,3), 2020-04 (-19,4), 2020-07 (+7,4), 2020-10 (+6,1) |
| `inversion` | Inversión (formación bruta de capital fijo) | trimestral | % (log), estacional (69%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 69% de sus cambios) | 1 | 2020-04 (-5,1) |
| `pib_total` | PIB nominal | trimestral | % (log), estacional (83%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 83% de sus cambios) | 1 | 2020-04 (-6,6) |
| `existencias` | Variación de existencias | trimestral | diferencia, estacional (67%) | es una tasa o un saldo: se mide la diferencia en su unidad; estacional (el mes del año explica el 67% de sus cambios) | 0 | — |
| `exportaciones` | Exportaciones | trimestral | % (log), estacional (50%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 50% de sus cambios) | 0 | — |
| `gasto_gob_nominal` | Gasto de gobierno | trimestral | % (log), estacional (84%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 84% de sus cambios) | 0 | — |
| `importaciones` | Importaciones | trimestral | % (log), estacional (38%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 38% de sus cambios) | 0 | — |

## Expectativas (19 series, 0 avisos)

| Clave | Serie | Frecuencia | Método | Por qué | Avisos | Cuándo |
|---|---|---|---|---|---|---|
| `eee_pib_2010` | Expectativa de crecimiento del PIB 2010 (EEE) | mensual | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 0 | poca historia: límite fijo |
| `eee_pib_2011` | Expectativa de crecimiento del PIB 2011 (EEE) | mensual | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 0 | poca historia: límite fijo |
| `eee_pib_2012` | Expectativa de crecimiento del PIB 2012 (EEE) | mensual | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 0 | poca historia: límite fijo |
| `eee_pib_2013` | Expectativa de crecimiento del PIB 2013 (EEE) | mensual | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 0 | poca historia: límite fijo |
| `eee_pib_2014` | Expectativa de crecimiento del PIB 2014 (EEE) | mensual | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 0 | poca historia: límite fijo |
| `eee_pib_2015` | Expectativa de crecimiento del PIB 2015 (EEE) | mensual | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 0 | poca historia: límite fijo |
| `eee_pib_2016` | Expectativa de crecimiento del PIB 2016 (EEE) | mensual | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 0 | poca historia: límite fijo |
| `eee_pib_2017` | Expectativa de crecimiento del PIB 2017 (EEE) | mensual | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 0 | poca historia: límite fijo |
| `eee_pib_2018` | Expectativa de crecimiento del PIB 2018 (EEE) | mensual | escalonada (límite fijo) | 61% de los últimos cambios son cero: se mueve de a escalones | 0 | — |
| `eee_pib_2019` | Expectativa de crecimiento del PIB 2019 (EEE) | mensual | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 0 | poca historia: límite fijo |
| `eee_pib_2020` | Expectativa de crecimiento del PIB 2020 (EEE) | mensual | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 0 | poca historia: límite fijo |
| `eee_pib_2021` | Expectativa de crecimiento del PIB 2021 (EEE) | mensual | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 0 | poca historia: límite fijo |
| `eee_pib_2022` | Expectativa de crecimiento del PIB 2022 (EEE) | mensual | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 0 | poca historia: límite fijo |
| `eee_pib_2023` | Expectativa de crecimiento del PIB 2023 (EEE) | mensual | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 0 | poca historia: límite fijo |
| `eee_pib_2024` | Expectativa de crecimiento del PIB 2024 (EEE) | mensual | escalonada (límite fijo) | 60% de los últimos cambios son cero: se mueve de a escalones | 0 | — |
| `eee_pib_2025` | Expectativa de crecimiento del PIB 2025 (EEE) | mensual | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 0 | poca historia: límite fijo |
| `eee_pib_2026` | Expectativa de crecimiento del PIB 2026 (EEE) | mensual | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 0 | poca historia: límite fijo |
| `eee_pib_2027` | Expectativa de crecimiento del PIB 2027 (EEE) | mensual | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 0 | poca historia: límite fijo |
| `eee_pib_2028` | Expectativa de crecimiento del PIB 2028 (EEE) | mensual | escalonada (límite fijo) | 64% de los últimos cambios son cero: se mueve de a escalones | 0 | — |

## Finanzas publicas (6 series, 13 avisos)

| Clave | Serie | Frecuencia | Método | Por qué | Avisos | Cuándo |
|---|---|---|---|---|---|---|
| `dipres_tributarios` | Ingresos tributarios netos | mensual | % (log), estacional (85%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 85% de sus cambios) | 7 | 2021-05 (+8,0), 2021-06 (-7,8), 2022-05 (+10,1), 2022-06 (-12,9), 2023-05 (+6,4), 2023-06 (-6,0), 2026-06 (+5,3) |
| `dipres_ingresos` | Ingresos totales | mensual | % (log), estacional (87%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 87% de sus cambios) | 3 | 2021-05 (+5,3), 2022-05 (+5,6), 2022-06 (-8,1) |
| `dipres_gasto_capital` | Gasto de capital | mensual | % (log), estacional (90%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 90% de sus cambios) | 2 | 2022-01 (-6,9), 2025-01 (+8,8) |
| `dipres_balance` | Balance efectivo | mensual | diferencia, estacional (86%) | es una tasa o un saldo: se mide la diferencia en su unidad; estacional (el mes del año explica el 86% de sus cambios) | 1 | 2022-04 (+6,4) |
| `dipres_gasto_corriente` | Gasto corriente | mensual | % (log), estacional (75%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 75% de sus cambios) | 0 | — |
| `dipres_gastos` | Gastos totales | mensual | % (log), estacional (83%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 83% de sus cambios) | 0 | — |

## Inversion extranjera (12 series, 0 avisos)

| Clave | Serie | Frecuencia | Método | Por qué | Avisos | Cuándo |
|---|---|---|---|---|---|---|
| `ied_reg_II` | Stock de IED, Antofagasta | anual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | poca historia: límite fijo |
| `ied_reg_III` | Stock de IED, Atacama | anual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | poca historia: límite fijo |
| `ied_reg_IV` | Stock de IED, Coquimbo | anual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | poca historia: límite fijo |
| `ied_reg_RM` | Stock de IED, Metropolitana | anual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | poca historia: límite fijo |
| `ied_reg_V` | Stock de IED, Valparaíso | anual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | poca historia: límite fijo |
| `ied_reg_VI` | Stock de IED, O'Higgins | anual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | poca historia: límite fijo |
| `ied_reg_VII` | Stock de IED, Maule | anual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | poca historia: límite fijo |
| `ied_reg_XVI_VIII_IX` | Stock de IED, Ñuble, Biobío y La Araucanía | anual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | poca historia: límite fijo |
| `ied_reg_XV_I` | Stock de IED, Arica y Parinacota y Tarapacá | anual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | poca historia: límite fijo |
| `ied_reg_X_XIV_XI_XII` | Stock de IED, Los Lagos, Los Ríos, Aysén y Magallanes | anual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | poca historia: límite fijo |
| `ied_reg_no_asignado` | Stock de IED, sin región asignada | anual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | poca historia: límite fijo |
| `ied_total` | Stock de inversión extranjera directa en Chile | anual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | poca historia: límite fijo |

## Materias primas (2 series, 10 avisos)

| Clave | Serie | Frecuencia | Método | Por qué | Avisos | Cuándo |
|---|---|---|---|---|---|---|
| `petroleo_wti` | Precio del petróleo WTI | diaria | diferencia | cambia de signo: se mide la diferencia en su unidad | 9 | 2019-09-16 (+6,5), 2020-03-09 (-7,8), 2020-04-20 (-31,8), 2020-04-21 (+11,8), 2021-11-29 (-6,6), 2022-03-09 (-8,3), 2026-03-06 (+6,9), 2026-03-10 (-7,0) y 1 más |
| `cobre` | Precio del cobre | diaria | % (log) | siempre positiva: se mide el cambio porcentual | 1 | 2020-03-20 (-8,5) |

## Mercado laboral (1 series, 1 avisos)

| Clave | Serie | Frecuencia | Método | Por qué | Avisos | Cuándo |
|---|---|---|---|---|---|---|
| `desempleo` | Tasa de desempleo | mensual | diferencia, estacional (28%) | es una tasa o un saldo: se mide la diferencia en su unidad; estacional (el mes del año explica el 28% de sus cambios) | 1 | 2020-05 (+8,0) |

## Mercados eeuu (12 series, 30 avisos)

| Clave | Serie | Frecuencia | Método | Por qué | Avisos | Cuándo |
|---|---|---|---|---|---|---|
| `ust_1` | Bono del Tesoro de EE.UU. a 1 año | diaria | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 8 | 2020-02-28 (-6,9), 2022-02-04 (+7,5), 2022-02-10 (+14,2), 2022-02-22 (+6,2), 2022-03-22 (+6,3), 2022-06-13 (+7,4), 2023-03-13 (-9,1), 2024-08-02 (-7,2) |
| `ust_2` | Bono del Tesoro de EE.UU. a 2 años | diaria | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 6 | 2018-05-29 (-6,9), 2021-11-22 (+6,0), 2021-11-26 (-7,1), 2022-02-10 (+8,9), 2022-06-13 (+6,4), 2023-03-13 (-7,1) |
| `ust_3` | Bono del Tesoro de EE.UU. a 3 años | diaria | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 4 | 2018-05-29 (-7,0), 2021-11-26 (-6,4), 2022-02-10 (+6,4), 2022-06-13 (+6,0) |
| `vix` | VIX | diaria | % (log) | siempre positiva: se mide el cambio porcentual | 4 | 2018-02-05 (+10,7), 2024-08-05 (+9,5), 2024-12-18 (+7,7), 2026-11-05 (+7,2) |
| `tips_10` | Bono indexado (TIPS) a 10 años | diaria | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 3 | 2020-03-10 (+6,2), 2020-03-17 (+10,2), 2020-03-20 (-9,3) |
| `dolar_global` | Índice amplio del dólar | diaria | % (log) | siempre positiva: se mide el cambio porcentual | 2 | 2020-03-12 (+9,5), 2020-03-26 (-7,1) |
| `tips_5` | Bono indexado (TIPS) a 5 años | diaria | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 2 | 2020-03-17 (+6,9), 2020-03-20 (-6,3) |
| `ust_5` | Bono del Tesoro de EE.UU. a 5 años | diaria | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 1 | 2018-05-29 (-6,1) |
| `effr` | Tasa efectiva de fondos federales | diaria | escalonada (límite fijo) | 97% de los últimos cambios son cero: se mueve de a escalones | 0 | — |
| `fed_high` | Rango meta de la Fed (techo) | diaria | escalonada (límite fijo) | 99% de los últimos cambios son cero: se mueve de a escalones | 0 | — |
| `fed_low` | Rango meta de la Fed (piso) | diaria | escalonada (límite fijo) | 99% de los últimos cambios son cero: se mueve de a escalones | 0 | — |
| `ust_10` | Bono del Tesoro de EE.UU. a 10 años | diaria | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 0 | — |

## Precios (8 series, 4 avisos)

| Clave | Serie | Frecuencia | Método | Por qué | Avisos | Cuándo |
|---|---|---|---|---|---|---|
| `ipc_energia` | IPC energía | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 1 | 2026-04 (+7,2) |
| `ipc_resto_volatiles` | IPC resto de volátiles | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 1 | 2021-10 (+7,8) |
| `ipc_servicios` | IPC servicios sin volátiles | mensual | % (log), estacional (60%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 60% de sus cambios) | 1 | 2023-03 (+5,9) |
| `ipc_volatile` | IPC volátil | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 1 | 2021-10 (+5,6) |
| `ipc_alimentos_volatiles` | IPC alimentos volátiles | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `ipc_bienes` | IPC bienes sin volátiles | mensual | % (log), estacional (28%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 28% de sus cambios) | 0 | — |
| `ipc_core` | IPC subyacente (sin volátiles) | mensual | % (log), estacional (36%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 36% de sus cambios) | 0 | — |
| `ipc_general` | IPC general | mensual | % (log), estacional (25%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 25% de sus cambios) | 0 | — |

## Regional (154 series, 87 avisos)

| Clave | Serie | Frecuencia | Método | Por qué | Avisos | Cuándo |
|---|---|---|---|---|---|---|
| `labor_ftr_reg_RM` | Fuerza de trabajo, Metropolitana | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 6 | 2020-04 (-12,3), 2020-05 (-13,9), 2020-06 (-5,2), 2020-09 (+5,1), 2020-10 (+6,5), 2020-11 (+5,4) |
| `labor_ocu_reg_RM` | Ocupados, Metropolitana | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 6 | 2020-04 (-13,8), 2020-05 (-19,7), 2020-06 (-7,8), 2020-09 (+6,2), 2020-10 (+8,6), 2020-11 (+7,6) |
| `labor_ftr_reg_I` | Fuerza de trabajo, Tarapacá | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 5 | 2019-02 (-5,0), 2019-05 (+5,5), 2020-04 (-6,6), 2020-05 (-12,6), 2020-08 (+5,8) |
| `labor_ocu_reg_V` | Ocupados, Valparaíso | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 4 | 2020-04 (-8,8), 2020-05 (-10,1), 2020-06 (-5,3), 2020-10 (+6,6) |
| `labor_ftr_reg_V` | Fuerza de trabajo, Valparaíso | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 3 | 2020-04 (-8,2), 2020-05 (-9,4), 2020-10 (+5,5) |
| `labor_ocu_reg_VII` | Ocupados, Maule | mensual | % (log), estacional (56%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 56% de sus cambios) | 3 | 2020-04 (-5,6), 2020-05 (-9,3), 2020-06 (-5,1) |
| `labor_des_reg_X` | Tasa de desempleo, Los Lagos | mensual | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 2 | 2020-09 (-6,9), 2020-10 (-5,4) |
| `labor_des_reg_XIV` | Tasa de desempleo, Los Ríos | mensual | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 2 | 2020-05 (+6,4), 2020-11 (-5,4) |
| `labor_ftr_reg_IV` | Fuerza de trabajo, Coquimbo | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 2 | 2020-04 (-8,2), 2020-05 (-8,2) |
| `labor_ftr_reg_IX` | Fuerza de trabajo, La Araucanía | mensual | % (log), estacional (26%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 26% de sus cambios) | 2 | 2020-04 (-8,7), 2020-05 (-8,1) |
| `labor_ftr_reg_VII` | Fuerza de trabajo, Maule | mensual | % (log), estacional (47%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 47% de sus cambios) | 2 | 2020-04 (-6,0), 2020-05 (-8,3) |
| `labor_ftr_reg_VIII` | Fuerza de trabajo, Biobío | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 2 | 2020-04 (-10,6), 2020-05 (-7,9) |
| `labor_ftr_reg_X` | Fuerza de trabajo, Los Lagos | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 2 | 2020-04 (-10,4), 2020-05 (-5,1) |
| `labor_ftr_reg_XII` | Fuerza de trabajo, Magallanes | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 2 | 2020-04 (-7,6), 2020-05 (-7,0) |
| `labor_ftr_reg_XIV` | Fuerza de trabajo, Los Ríos | mensual | % (log), estacional (31%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 31% de sus cambios) | 2 | 2020-04 (-7,3), 2020-05 (-7,5) |
| `labor_ftr_reg_XV` | Fuerza de trabajo, Arica y Parinacota | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 2 | 2020-04 (-9,3), 2020-05 (-9,7) |
| `labor_ocu_reg_I` | Ocupados, Tarapacá | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 2 | 2020-04 (-5,7), 2020-05 (-12,7) |
| `labor_ocu_reg_II` | Ocupados, Antofagasta | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 2 | 2020-04 (-5,6), 2020-05 (-5,5) |
| `labor_ocu_reg_IV` | Ocupados, Coquimbo | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 2 | 2020-04 (-8,4), 2020-05 (-9,8) |
| `labor_ocu_reg_IX` | Ocupados, La Araucanía | mensual | % (log), estacional (28%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 28% de sus cambios) | 2 | 2020-04 (-10,5), 2020-05 (-11,2) |
| `labor_ocu_reg_VI` | Ocupados, O'Higgins | mensual | % (log), estacional (51%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 51% de sus cambios) | 2 | 2020-04 (-6,4), 2020-05 (-5,6) |
| `labor_ocu_reg_VIII` | Ocupados, Biobío | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 2 | 2020-04 (-10,9), 2020-05 (-9,4) |
| `labor_ocu_reg_X` | Ocupados, Los Lagos | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 2 | 2020-04 (-9,1), 2020-05 (-5,9) |
| `labor_ocu_reg_XII` | Ocupados, Magallanes | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 2 | 2020-04 (-8,9), 2020-05 (-8,0) |
| `labor_ocu_reg_XIV` | Ocupados, Los Ríos | mensual | % (log), estacional (31%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 31% de sus cambios) | 2 | 2020-04 (-8,4), 2020-05 (-10,4) |
| `labor_ocu_reg_XV` | Ocupados, Arica y Parinacota | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 2 | 2020-04 (-9,6), 2020-05 (-9,2) |
| `labor_ocu_reg_XVI` | Ocupados, Ñuble | mensual | % (log), estacional (46%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 46% de sus cambios) | 2 | 2020-04 (-6,8), 2020-05 (-6,0) |
| `pib_reg_IX_servicios` | PIB de servicios, La Araucanía | trimestral | % (log), estacional (81%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 81% de sus cambios) | 2 | 2021-04 (+7,5), 2021-07 (+5,9) |
| `pib_reg_X_servicios` | PIB de servicios, Los Lagos | trimestral | % (log), estacional (82%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 82% de sus cambios) | 2 | 2021-04 (+8,3), 2021-07 (+5,6) |
| `labor_des_reg_I` | Tasa de desempleo, Tarapacá | mensual | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 1 | 2020-06 (+5,3) |
| `labor_des_reg_RM` | Tasa de desempleo, Metropolitana | mensual | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 1 | 2020-05 (+7,0) |
| `labor_des_reg_XI` | Tasa de desempleo, Aysén | mensual | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 1 | 2020-06 (+5,6) |
| `labor_ftr_reg_VI` | Fuerza de trabajo, O'Higgins | mensual | % (log), estacional (35%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 35% de sus cambios) | 1 | 2020-04 (-6,8) |
| `labor_ftr_reg_XVI` | Fuerza de trabajo, Ñuble | mensual | % (log), estacional (40%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 40% de sus cambios) | 1 | 2020-04 (-7,3) |
| `labor_ocu_reg_XI` | Ocupados, Aysén | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 1 | 2020-05 (-5,6) |
| `pib_reg_IX` | PIB regional, La Araucanía | trimestral | % (log), estacional (75%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 75% de sus cambios) | 1 | 2021-04 (+5,1) |
| `pib_reg_RM` | PIB regional, Metropolitana | trimestral | % (log), estacional (65%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 65% de sus cambios) | 1 | 2021-07 (+5,2) |
| `pib_reg_RM_comercio` | PIB de comercio, Metropolitana | trimestral | % (log), estacional (51%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 51% de sus cambios) | 1 | 2021-07 (+5,6) |
| `pib_reg_RM_servicios` | PIB de servicios, Metropolitana | trimestral | % (log), estacional (78%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 78% de sus cambios) | 1 | 2021-07 (+5,4) |
| `pib_reg_VI_servicios` | PIB de servicios, O'Higgins | trimestral | % (log), estacional (85%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 85% de sus cambios) | 1 | 2021-07 (+5,2) |
| `pib_reg_XI_mineria` | PIB de minería, Aysén | trimestral | % (log), con piso | siempre positiva: se mide el cambio porcentual, con piso porque tiene períodos en cero o casi cero | 1 | 2020-01 (+7,7) |
| `pib_reg_XI_servicios` | PIB de servicios, Aysén | trimestral | % (log), estacional (70%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 70% de sus cambios) | 1 | 2021-04 (+6,0) |
| `pib_reg_X_comercio` | PIB de comercio, Los Lagos | trimestral | % (log), estacional (57%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 57% de sus cambios) | 1 | 2021-04 (+5,0) |
| `labor_des_reg_II` | Tasa de desempleo, Antofagasta | mensual | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 0 | — |
| `labor_des_reg_III` | Tasa de desempleo, Atacama | mensual | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 0 | — |
| `labor_des_reg_IV` | Tasa de desempleo, Coquimbo | mensual | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 0 | — |
| `labor_des_reg_IX` | Tasa de desempleo, La Araucanía | mensual | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 0 | — |
| `labor_des_reg_V` | Tasa de desempleo, Valparaíso | mensual | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 0 | — |
| `labor_des_reg_VI` | Tasa de desempleo, O'Higgins | mensual | diferencia, estacional (54%) | es una tasa o un saldo: se mide la diferencia en su unidad; estacional (el mes del año explica el 54% de sus cambios) | 0 | — |
| `labor_des_reg_VII` | Tasa de desempleo, Maule | mensual | diferencia, estacional (41%) | es una tasa o un saldo: se mide la diferencia en su unidad; estacional (el mes del año explica el 41% de sus cambios) | 0 | — |
| `labor_des_reg_VIII` | Tasa de desempleo, Biobío | mensual | diferencia, estacional (25%) | es una tasa o un saldo: se mide la diferencia en su unidad; estacional (el mes del año explica el 25% de sus cambios) | 0 | — |
| `labor_des_reg_XII` | Tasa de desempleo, Magallanes | mensual | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 0 | — |
| `labor_des_reg_XV` | Tasa de desempleo, Arica y Parinacota | mensual | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 0 | — |
| `labor_des_reg_XVI` | Tasa de desempleo, Ñuble | mensual | diferencia, estacional (34%) | es una tasa o un saldo: se mide la diferencia en su unidad; estacional (el mes del año explica el 34% de sus cambios) | 0 | — |
| `labor_ftr_reg_II` | Fuerza de trabajo, Antofagasta | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `labor_ftr_reg_III` | Fuerza de trabajo, Atacama | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `labor_ftr_reg_XI` | Fuerza de trabajo, Aysén | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `labor_ocu_reg_III` | Ocupados, Atacama | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `pib_reg_I` | PIB regional, Tarapacá | trimestral | % (log), estacional (50%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 50% de sus cambios) | 0 | — |
| `pib_reg_II` | PIB regional, Antofagasta | trimestral | % (log), estacional (84%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 84% de sus cambios) | 0 | — |
| `pib_reg_III` | PIB regional, Atacama | trimestral | % (log), estacional (51%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 51% de sus cambios) | 0 | — |
| `pib_reg_III_bienes` | PIB de producción de bienes, Atacama | trimestral | % (log), estacional (44%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 44% de sus cambios) | 0 | — |
| `pib_reg_III_comercio` | PIB de comercio, Atacama | trimestral | % (log), estacional (72%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 72% de sus cambios) | 0 | — |
| `pib_reg_III_industria` | PIB de industria manufacturera, Atacama | trimestral | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `pib_reg_III_mineria` | PIB de minería, Atacama | trimestral | % (log), estacional (48%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 48% de sus cambios) | 0 | — |
| `pib_reg_III_resto` | PIB de resto de bienes, Atacama | trimestral | % (log), estacional (92%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 92% de sus cambios) | 0 | — |
| `pib_reg_III_servicios` | PIB de servicios, Atacama | trimestral | % (log), estacional (83%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 83% de sus cambios) | 0 | — |
| `pib_reg_II_bienes` | PIB de producción de bienes, Antofagasta | trimestral | % (log), estacional (80%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 80% de sus cambios) | 0 | — |
| `pib_reg_II_comercio` | PIB de comercio, Antofagasta | trimestral | % (log), estacional (74%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 74% de sus cambios) | 0 | — |
| `pib_reg_II_industria` | PIB de industria manufacturera, Antofagasta | trimestral | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `pib_reg_II_mineria` | PIB de minería, Antofagasta | trimestral | % (log), estacional (82%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 82% de sus cambios) | 0 | — |
| `pib_reg_II_resto` | PIB de resto de bienes, Antofagasta | trimestral | % (log), estacional (46%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 46% de sus cambios) | 0 | — |
| `pib_reg_II_servicios` | PIB de servicios, Antofagasta | trimestral | % (log), estacional (77%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 77% de sus cambios) | 0 | — |
| `pib_reg_IV` | PIB regional, Coquimbo | trimestral | % (log), estacional (56%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 56% de sus cambios) | 0 | — |
| `pib_reg_IV_bienes` | PIB de producción de bienes, Coquimbo | trimestral | % (log), estacional (64%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 64% de sus cambios) | 0 | — |
| `pib_reg_IV_comercio` | PIB de comercio, Coquimbo | trimestral | % (log), estacional (70%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 70% de sus cambios) | 0 | — |
| `pib_reg_IV_industria` | PIB de industria manufacturera, Coquimbo | trimestral | % (log), estacional (73%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 73% de sus cambios) | 0 | — |
| `pib_reg_IV_mineria` | PIB de minería, Coquimbo | trimestral | % (log), estacional (45%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 45% de sus cambios) | 0 | — |
| `pib_reg_IV_resto` | PIB de resto de bienes, Coquimbo | trimestral | % (log), estacional (94%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 94% de sus cambios) | 0 | — |
| `pib_reg_IV_servicios` | PIB de servicios, Coquimbo | trimestral | % (log), estacional (79%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 79% de sus cambios) | 0 | — |
| `pib_reg_IX_bienes` | PIB de producción de bienes, La Araucanía | trimestral | % (log), estacional (97%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 97% de sus cambios) | 0 | — |
| `pib_reg_IX_comercio` | PIB de comercio, La Araucanía | trimestral | % (log), estacional (58%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 58% de sus cambios) | 0 | — |
| `pib_reg_IX_industria` | PIB de industria manufacturera, La Araucanía | trimestral | % (log), estacional (60%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 60% de sus cambios) | 0 | — |
| `pib_reg_IX_resto` | PIB de resto de bienes, La Araucanía | trimestral | % (log), estacional (96%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 96% de sus cambios) | 0 | — |
| `pib_reg_I_bienes` | PIB de producción de bienes, Tarapacá | trimestral | % (log), estacional (28%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 28% de sus cambios) | 0 | — |
| `pib_reg_I_comercio` | PIB de comercio, Tarapacá | trimestral | % (log), estacional (41%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 41% de sus cambios) | 0 | — |
| `pib_reg_I_industria` | PIB de industria manufacturera, Tarapacá | trimestral | % (log), estacional (29%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 29% de sus cambios) | 0 | — |
| `pib_reg_I_mineria` | PIB de minería, Tarapacá | trimestral | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `pib_reg_I_resto` | PIB de resto de bienes, Tarapacá | trimestral | % (log), estacional (30%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 30% de sus cambios) | 0 | — |
| `pib_reg_I_servicios` | PIB de servicios, Tarapacá | trimestral | % (log), estacional (70%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 70% de sus cambios) | 0 | — |
| `pib_reg_RM_bienes` | PIB de producción de bienes, Metropolitana | trimestral | % (log), estacional (77%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 77% de sus cambios) | 0 | — |
| `pib_reg_RM_industria` | PIB de industria manufacturera, Metropolitana | trimestral | % (log), estacional (64%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 64% de sus cambios) | 0 | — |
| `pib_reg_RM_mineria` | PIB de minería, Metropolitana | trimestral | % (log), estacional (37%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 37% de sus cambios) | 0 | — |
| `pib_reg_RM_resto` | PIB de resto de bienes, Metropolitana | trimestral | % (log), estacional (79%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 79% de sus cambios) | 0 | — |
| `pib_reg_V` | PIB regional, Valparaíso | trimestral | % (log), estacional (64%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 64% de sus cambios) | 0 | — |
| `pib_reg_VI` | PIB regional, O'Higgins | trimestral | % (log), estacional (87%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 87% de sus cambios) | 0 | — |
| `pib_reg_VII` | PIB regional, Maule | trimestral | % (log), estacional (87%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 87% de sus cambios) | 0 | — |
| `pib_reg_VIII` | PIB regional, Biobío | trimestral | % (log), estacional (68%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 68% de sus cambios) | 0 | — |
| `pib_reg_VIII_bienes` | PIB de producción de bienes, Biobío | trimestral | % (log), estacional (60%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 60% de sus cambios) | 0 | — |
| `pib_reg_VIII_comercio` | PIB de comercio, Biobío | trimestral | % (log), estacional (65%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 65% de sus cambios) | 0 | — |
| `pib_reg_VIII_industria` | PIB de industria manufacturera, Biobío | trimestral | % (log), estacional (47%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 47% de sus cambios) | 0 | — |
| `pib_reg_VIII_resto` | PIB de resto de bienes, Biobío | trimestral | % (log), estacional (61%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 61% de sus cambios) | 0 | — |
| `pib_reg_VIII_servicios` | PIB de servicios, Biobío | trimestral | % (log), estacional (90%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 90% de sus cambios) | 0 | — |
| `pib_reg_VII_bienes` | PIB de producción de bienes, Maule | trimestral | % (log), estacional (88%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 88% de sus cambios) | 0 | — |
| `pib_reg_VII_comercio` | PIB de comercio, Maule | trimestral | % (log), estacional (89%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 89% de sus cambios) | 0 | — |
| `pib_reg_VII_industria` | PIB de industria manufacturera, Maule | trimestral | % (log), estacional (76%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 76% de sus cambios) | 0 | — |
| `pib_reg_VII_resto` | PIB de resto de bienes, Maule | trimestral | % (log), estacional (90%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 90% de sus cambios) | 0 | — |
| `pib_reg_VII_servicios` | PIB de servicios, Maule | trimestral | % (log), estacional (90%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 90% de sus cambios) | 0 | — |
| `pib_reg_VI_bienes` | PIB de producción de bienes, O'Higgins | trimestral | % (log), estacional (89%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 89% de sus cambios) | 0 | — |
| `pib_reg_VI_comercio` | PIB de comercio, O'Higgins | trimestral | % (log), estacional (80%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 80% de sus cambios) | 0 | — |
| `pib_reg_VI_industria` | PIB de industria manufacturera, O'Higgins | trimestral | % (log), estacional (64%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 64% de sus cambios) | 0 | — |
| `pib_reg_VI_mineria` | PIB de minería, O'Higgins | trimestral | % (log), estacional (54%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 54% de sus cambios) | 0 | — |
| `pib_reg_VI_resto` | PIB de resto de bienes, O'Higgins | trimestral | % (log), estacional (94%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 94% de sus cambios) | 0 | — |
| `pib_reg_V_bienes` | PIB de producción de bienes, Valparaíso | trimestral | % (log), estacional (71%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 71% de sus cambios) | 0 | — |
| `pib_reg_V_comercio` | PIB de comercio, Valparaíso | trimestral | % (log), estacional (80%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 80% de sus cambios) | 0 | — |
| `pib_reg_V_industria` | PIB de industria manufacturera, Valparaíso | trimestral | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `pib_reg_V_mineria` | PIB de minería, Valparaíso | trimestral | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `pib_reg_V_resto` | PIB de resto de bienes, Valparaíso | trimestral | % (log), estacional (85%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 85% de sus cambios) | 0 | — |
| `pib_reg_V_servicios` | PIB de servicios, Valparaíso | trimestral | % (log), estacional (82%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 82% de sus cambios) | 0 | — |
| `pib_reg_X` | PIB regional, Los Lagos | trimestral | % (log), estacional (77%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 77% de sus cambios) | 0 | — |
| `pib_reg_XI` | PIB regional, Aysén | trimestral | % (log), estacional (56%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 56% de sus cambios) | 0 | — |
| `pib_reg_XII` | PIB regional, Magallanes | trimestral | % (log), estacional (71%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 71% de sus cambios) | 0 | — |
| `pib_reg_XII_bienes` | PIB de producción de bienes, Magallanes | trimestral | % (log), estacional (72%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 72% de sus cambios) | 0 | — |
| `pib_reg_XII_comercio` | PIB de comercio, Magallanes | trimestral | % (log), estacional (65%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 65% de sus cambios) | 0 | — |
| `pib_reg_XII_industria` | PIB de industria manufacturera, Magallanes | trimestral | % (log), estacional (65%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 65% de sus cambios) | 0 | — |
| `pib_reg_XII_mineria` | PIB de minería, Magallanes | trimestral | % (log), estacional (44%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 44% de sus cambios) | 0 | — |
| `pib_reg_XII_resto` | PIB de resto de bienes, Magallanes | trimestral | % (log), estacional (75%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 75% de sus cambios) | 0 | — |
| `pib_reg_XII_servicios` | PIB de servicios, Magallanes | trimestral | % (log), estacional (60%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 60% de sus cambios) | 0 | — |
| `pib_reg_XIV` | PIB regional, Los Ríos | trimestral | % (log), estacional (78%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 78% de sus cambios) | 0 | — |
| `pib_reg_XIV_bienes` | PIB de producción de bienes, Los Ríos | trimestral | % (log), estacional (91%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 91% de sus cambios) | 0 | — |
| `pib_reg_XIV_comercio` | PIB de comercio, Los Ríos | trimestral | % (log), estacional (66%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 66% de sus cambios) | 0 | — |
| `pib_reg_XIV_industria` | PIB de industria manufacturera, Los Ríos | trimestral | % (log), estacional (80%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 80% de sus cambios) | 0 | — |
| `pib_reg_XIV_resto` | PIB de resto de bienes, Los Ríos | trimestral | % (log), estacional (91%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 91% de sus cambios) | 0 | — |
| `pib_reg_XIV_servicios` | PIB de servicios, Los Ríos | trimestral | % (log), estacional (86%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 86% de sus cambios) | 0 | — |
| `pib_reg_XI_bienes` | PIB de producción de bienes, Aysén | trimestral | % (log), estacional (53%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 53% de sus cambios) | 0 | — |
| `pib_reg_XI_comercio` | PIB de comercio, Aysén | trimestral | % (log), estacional (56%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 56% de sus cambios) | 0 | — |
| `pib_reg_XI_industria` | PIB de industria manufacturera, Aysén | trimestral | % (log), estacional (46%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 46% de sus cambios) | 0 | — |
| `pib_reg_XI_resto` | PIB de resto de bienes, Aysén | trimestral | % (log), estacional (56%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 56% de sus cambios) | 0 | — |
| `pib_reg_XV` | PIB regional, Arica y Parinacota | trimestral | % (log), estacional (82%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 82% de sus cambios) | 0 | — |
| `pib_reg_XVI` | PIB regional, Ñuble | trimestral | % (log), estacional (78%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 78% de sus cambios) | 0 | — |
| `pib_reg_XVI_bienes` | PIB de producción de bienes, Ñuble | trimestral | % (log), estacional (91%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 91% de sus cambios) | 0 | — |
| `pib_reg_XVI_comercio` | PIB de comercio, Ñuble | trimestral | % (log), estacional (73%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 73% de sus cambios) | 0 | — |
| `pib_reg_XVI_industria` | PIB de industria manufacturera, Ñuble | trimestral | % (log), estacional (62%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 62% de sus cambios) | 0 | — |
| `pib_reg_XVI_resto` | PIB de resto de bienes, Ñuble | trimestral | % (log), estacional (92%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 92% de sus cambios) | 0 | — |
| `pib_reg_XVI_servicios` | PIB de servicios, Ñuble | trimestral | % (log), estacional (86%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 86% de sus cambios) | 0 | — |
| `pib_reg_XV_bienes` | PIB de producción de bienes, Arica y Parinacota | trimestral | % (log), estacional (67%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 67% de sus cambios) | 0 | — |
| `pib_reg_XV_comercio` | PIB de comercio, Arica y Parinacota | trimestral | % (log), estacional (48%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 48% de sus cambios) | 0 | — |
| `pib_reg_XV_industria` | PIB de industria manufacturera, Arica y Parinacota | trimestral | % (log), estacional (35%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 35% de sus cambios) | 0 | — |
| `pib_reg_XV_mineria` | PIB de minería, Arica y Parinacota | trimestral | % (log), estacional (76%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 76% de sus cambios) | 0 | — |
| `pib_reg_XV_resto` | PIB de resto de bienes, Arica y Parinacota | trimestral | % (log), estacional (73%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 73% de sus cambios) | 0 | — |
| `pib_reg_XV_servicios` | PIB de servicios, Arica y Parinacota | trimestral | % (log), estacional (84%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 84% de sus cambios) | 0 | — |
| `pib_reg_X_bienes` | PIB de producción de bienes, Los Lagos | trimestral | % (log), estacional (82%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 82% de sus cambios) | 0 | — |
| `pib_reg_X_industria` | PIB de industria manufacturera, Los Lagos | trimestral | % (log), estacional (83%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 83% de sus cambios) | 0 | — |
| `pib_reg_X_resto` | PIB de resto de bienes, Los Lagos | trimestral | % (log), estacional (65%) | siempre positiva: se mide el cambio porcentual; estacional (el mes del año explica el 65% de sus cambios) | 0 | — |

## Tasas de interes (6 series, 39 avisos)

| Clave | Serie | Frecuencia | Método | Por qué | Avisos | Cuándo |
|---|---|---|---|---|---|---|
| `bcp_2` | Tasa bonos en pesos a 2 años (BCP) | diaria | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 12 | 2016-11-14 (+7,4), 2017-07-31 (+7,0), 2019-06-10 (-7,4), 2019-09-26 (+6,5), 2019-11-14 (+9,5), 2019-12-04 (+6,5), 2021-09-01 (+7,9), 2021-10-13 (+6,3) y 4 más |
| `bcp_5` | Tasa bonos en pesos a 5 años (BCP) | diaria | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 11 | 2016-11-10 (+7,8), 2016-11-14 (+7,5), 2019-06-10 (-7,2), 2019-11-15 (-10,2), 2020-03-18 (+8,1), 2021-09-01 (+7,6), 2021-09-08 (+6,3), 2021-10-07 (+6,2) y 3 más |
| `bcp_10` | Tasa bonos en pesos a 10 años (BCP) | diaria | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 7 | 2016-11-10 (+7,7), 2016-11-14 (+7,2), 2019-01-02 (+11,8), 2019-06-10 (-8,9), 2019-11-15 (-11,1), 2020-03-18 (+9,0), 2026-09-11 (+8,5) |
| `bcu_10` | Tasa bonos en UF a 10 años (BCU) | diaria | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 6 | 2016-11-10 (+6,0), 2016-11-14 (+9,2), 2019-06-10 (-6,0), 2019-11-14 (+14,6), 2019-11-15 (-11,3), 2023-10-30 (+7,1) |
| `bcu_5` | Tasa bonos en UF a 5 años (BCU) | diaria | diferencia | es una tasa o un saldo: se mide la diferencia en su unidad | 3 | 2016-11-14 (+8,0), 2019-11-14 (+14,6), 2019-11-15 (-12,3) |
| `tpm` | Tasa de política monetaria | diaria | escalonada (límite fijo) | 100% de los últimos cambios son cero: se mueve de a escalones | 0 | — |

## Tipo de cambio (7 series, 17 avisos)

| Clave | Serie | Frecuencia | Método | Por qué | Avisos | Cuándo |
|---|---|---|---|---|---|---|
| `tc_ars` | Tipo de cambio peso argentino | diaria | % (log), con piso | siempre positiva: se mide el cambio porcentual, con piso porque tiene períodos en cero o casi cero | 11 | 2018-05-15 (-8,1), 2018-05-16 (+6,1), 2018-06-15 (-6,6), 2018-08-31 (-13,8), 2019-08-13 (-8,2), 2022-07-18 (-6,4), 2023-08-16 (-19,1), 2023-12-15 (-53,3) y 3 más |
| `dolar` | Dólar observado | diaria | % (log) | siempre positiva: se mide el cambio porcentual | 2 | 2019-11-13 (+6,7), 2022-07-18 (-6,3) |
| `tc_cny` | Tipo de cambio yuan | diaria | % (log) | siempre positiva: se mide el cambio porcentual | 2 | 2019-11-13 (+7,9), 2022-07-18 (-6,6) |
| `tc_eur` | Tipo de cambio euro | diaria | % (log) | siempre positiva: se mide el cambio porcentual | 1 | 2019-11-13 (+6,3) |
| `tcr` | Tipo de cambio real | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 1 | 2019-11 (+5,5) |
| `tc_jpy` | Tipo de cambio yen | diaria | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |
| `tcr_5` | Tipo de cambio real TCR-5 | mensual | % (log) | siempre positiva: se mide el cambio porcentual | 0 | — |

## Series que no se revisan

Por qué, en `config/calidad.yaml` (`saltos.ignorar`): `dipres_actos_juridicos`, `dipres_bienes_servicios`, `dipres_cobre`, `dipres_combustibles`, `dipres_comercio_exterior`, `dipres_donaciones`, `dipres_especificos`, `dipres_imposiciones`, `dipres_ingresos_operacion`, `dipres_intereses`, `dipres_inversion`, `dipres_iva`, `dipres_iva_constructoras`, `dipres_iva_declarado`, `dipres_iva_devoluciones`, `dipres_mineria_privada`, `dipres_otros_gastos`, `dipres_otros_ingresos`, `dipres_otros_tributarios`, `dipres_otros_tributarios_fluctuacion`, `dipres_otros_tributarios_resto`, `dipres_personal`, `dipres_pesca`, `dipres_ppm`, `dipres_prestaciones`, `dipres_renta`, `dipres_renta_anual`, `dipres_renta_anual_impuesto`, `dipres_renta_anual_pagos`, `dipres_renta_mensual`, `dipres_rentas_propiedad`, `dipres_resto_contribuyentes`, `dipres_resultado_operativo`, `dipres_subsidios`, `dipres_tabacos`, `dipres_transferencias_capital`, `dipres_venta_activos`, `pob_hombres`, `pob_mujeres`, `pob_reg_I`, `pob_reg_II`, `pob_reg_III`, `pob_reg_III_h`, `pob_reg_III_m`, `pob_reg_II_h`, `pob_reg_II_m`, `pob_reg_IV`, `pob_reg_IV_h`, `pob_reg_IV_m`, `pob_reg_IX`, `pob_reg_IX_h`, `pob_reg_IX_m`, `pob_reg_I_h`, `pob_reg_I_m`, `pob_reg_RM`, `pob_reg_RM_h`, `pob_reg_RM_m`, `pob_reg_V`, `pob_reg_VI`, `pob_reg_VII`, `pob_reg_VIII`, `pob_reg_VIII_h`, `pob_reg_VIII_m`, `pob_reg_VII_h`, `pob_reg_VII_m`, `pob_reg_VI_h`, `pob_reg_VI_m`, `pob_reg_V_h`, `pob_reg_V_m`, `pob_reg_X`, `pob_reg_XI`, `pob_reg_XII`, `pob_reg_XII_h`, `pob_reg_XII_m`, `pob_reg_XIV`, `pob_reg_XIV_h`, `pob_reg_XIV_m`, `pob_reg_XI_h`, `pob_reg_XI_m`, `pob_reg_XV`, `pob_reg_XVI`, `pob_reg_XVI_h`, `pob_reg_XVI_m`, `pob_reg_XV_h`, `pob_reg_XV_m`, `pob_reg_X_h`, `pob_reg_X_m`, `pob_total`.
