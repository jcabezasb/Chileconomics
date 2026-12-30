// Herramientas del chatbot: el modelo elige cuál usar y con qué datos, pero las cuentas las hace este
// código con los datos de gold. Así el chat dice exactamente lo mismo que el sitio y no inventa cifras.
//
// Cada herramienta tiene `definicion` (lo que ve el modelo: nombre, para qué sirve y qué recibe) y
// `ejecutar(entrada, fuente)` (lo que corre aquí). Si la entrada no sirve, `ejecutar` lanza un Error
// con un mensaje que el modelo puede leer para corregir la pregunta.
import { documentosDe, escribirCita, repartirEnElTiempo } from './biblioteca.js';
import { fechaDeChile } from './texto.js';

const FRECUENCIAS = { D: 'diaria', M: 'mensual', T: 'trimestral', A: 'anual' };
const MAX_PUNTOS = 150;

// --- Utilidades ----------------------------------------------------------------------------------

const redondear = (x, decimales = 4) => (x === null || x === undefined ? null : Number(x.toFixed(decimales)));

const normalizar = (texto) => String(texto || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

const PALABRAS_VACIAS = new Set([
    'de', 'del', 'la', 'las', 'el', 'los', 'en', 'y', 'o', 'a', 'al', 'que', 'cual', 'cuales', 'cuanto', 'cuanta',
    'como', 'es', 'esta', 'por', 'con', 'para', 'un', 'una', 'hoy', 'ultimo', 'ultima', 'dato', 'datos', 'actual',
    'chile', 'chileno', 'chilena', 'se', 'su', 'sus', 'me', 'mi', 'lo', 'le', 'ha', 'hay', 'va', 'van', 'fue'
]);

const palabras = (texto) => normalizar(texto)
    .split(/[^a-z0-9]+/)
    .filter((p) => p.length > 1 && !PALABRAS_VACIAS.has(p));

const texto = (valor, campo) => {
    if (Number.isFinite(valor)) return String(valor); // un modelo chico manda 2027 en vez de "2027"
    if (typeof valor !== 'string' || !valor.trim()) throw new Error(`Falta "${campo}" (texto).`);
    return valor.trim();
};

export const fechaOpcional = (valor, campo) => {
    if (valor === undefined || valor === null || valor === '') return null;
    const limpio = String(valor).trim();
    // Acepta "2024", "2024-03" o "2024-03-15".
    const m = limpio.match(/^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/);
    if (!m || Number(m[2] || 1) < 1 || Number(m[2] || 1) > 12 || Number(m[3] || 1) < 1 || Number(m[3] || 1) > 31) throw new Error(`"${campo}" debe ser una fecha AAAA, AAAA-MM o AAAA-MM-DD.`);
    return `${m[1]}-${m[2] || '01'}-${m[3] || '01'}`;
};

// Límite "hasta": una fecha parcial incluye todo su período ("2024" -> 2024-12-31).
export const hastaOpcional = (valor) => {
    if (!fechaOpcional(valor, 'hasta')) return null;
    const limpio = String(valor).trim();
    if (/^\d{4}$/.test(limpio)) return `${limpio}-12-31`;
    if (/^\d{4}-\d{2}$/.test(limpio)) return `${limpio}-31`;
    return limpio;
};

const serieDe = (fuente, clave) => {
    const meta = fuente.meta(clave);
    if (!meta) throw new Error(`No existe la clave "${clave}". Usa buscar_datos para encontrar la clave correcta.`);
    if (meta.tipo === 'tabla') {
        throw new Error(/^proyecciones_/.test(clave)
            ? `"${clave}" es una tabla: usa la herramienta proyecciones_crecimiento.`
            : `"${clave}" es una tabla que no puedes leer. Dilo así, con su nombre ("${meta.nombre}"): está en el sitio, en Datos > Lago de datos.`);
    }
    const datos = fuente.datos(clave);
    if (!datos || !datos.length) throw new Error(`"${clave}" no tiene datos publicados.`);
    return { meta, datos };
};

const describir = (meta) => ({
    clave: meta.clave,
    nombre: meta.nombre,
    unidad: meta.unidad,
    frecuencia: FRECUENCIAS[meta.frecuencia] || meta.frecuencia,
    ...(meta.fuente ? { fuente: meta.fuente } : {}),
    ...(meta.formula ? { formula: meta.formula } : {})
});

export const entreFechas = (datos, desde, hasta) => datos.filter((p) => (!desde || p.date >= desde) && (!hasta || p.date <= hasta));

// Último dato en o antes de una fecha.
export const datoEn = (datos, fecha) => {
    let encontrado = null;
    for (const p of datos) {
        if (p.date > fecha) break;
        encontrado = p;
    }
    return encontrado;
};

// Los datos hasta hoy: la población trae además proyecciones (hasta 2070), y "el último dato" no puede ser una de ellas.
export const hastaHoy = (datos, hoy = fechaDeChile()) => {
    if (!datos?.length || datos[datos.length - 1].date <= hoy) return datos;
    const vigentes = datos.filter((p) => p.date <= hoy);
    return vigentes.length ? vigentes : datos;
};

const comparar = (inicio, fin, tipoVariacion) => (tipoVariacion === 'diferencia'
    ? { tipo: 'diferencia', diferencia: redondear(fin.value - inicio.value) }
    : {
        tipo: 'porcentual',
        variacion_porcentual: inicio.value ? redondear(((fin.value - inicio.value) / Math.abs(inicio.value)) * 100, 2) : null
    });

const clavePeriodo = { mes: (d) => d.slice(0, 7), trimestre: (d) => `${d.slice(0, 4)}-T${Math.floor((Number(d.slice(5, 7)) - 1) / 3) + 1}`, anio: (d) => d.slice(0, 4) };

// Promedio de cada período (para no mandar miles de puntos diarios al modelo).
export const agrupar = (datos, periodo) => {
    const grupos = new Map();
    datos.forEach((p) => {
        const clave = clavePeriodo[periodo](p.date);
        const g = grupos.get(clave) || { suma: 0, n: 0 };
        grupos.set(clave, { suma: g.suma + p.value, n: g.n + 1 });
    });
    return Array.from(grupos, ([fecha, { suma, n }]) => ({ periodo: fecha, promedio: redondear(suma / n), observaciones: n }));
};

// --- Herramientas --------------------------------------------------------------------------------

const buscarDatos = {
    definicion: {
        name: 'buscar_datos',
        description: 'Busca en el catálogo de Chileconomics las series e indicadores que responden a una pregunta '
            + '(por ejemplo "inflación", "desempleo Valparaíso", "precio del cobre", "deuda", "tasa de política '
            + 'monetaria"). Devuelve la clave de cada uno, su unidad y desde cuándo hay datos. Úsala siempre antes '
            + 'de las otras herramientas si no conoces la clave exacta. Los indicadores ya calculados (inflación, '
            + 'crecimiento, variaciones en 12 meses, % del PIB) aparecen con tipo "indicador": prefiérelos.',
        input_schema: {
            type: 'object',
            properties: { texto: { type: 'string', description: 'Qué se busca, en palabras simples.' } },
            required: ['texto']
        }
    },
    ejecutar: (entrada, fuente) => {
        const buscadas = palabras(texto(entrada.texto, 'texto'));
        if (!buscadas.length) throw new Error('Escribe una o más palabras con lo que se busca.');
        const { series, indicadores } = fuente.catalogo();
        const candidatos = [
            ...indicadores.map((i) => ({ ...i, clave: i.id, tipo: 'indicador', sinonimos: [] })),
            ...series
        ];
        const encontrados = candidatos
            .map((c) => {
                const campos = [
                    [palabras(c.nombre), 3], [palabras((c.sinonimos || []).join(' ')), 3],
                    [palabras(c.clave.replace(/_/g, ' ')), 2], [palabras(c.descripcion), 1]
                ];
                let puntaje = 0;
                let coincidencias = 0;
                buscadas.forEach((b) => {
                    const peso = Math.max(0, ...campos.map(([lista, p]) => (lista.some((w) => w === b || (b.length > 3 && w.startsWith(b))) ? p : 0)));
                    puntaje += peso;
                    if (peso) coincidencias += 1;
                });
                // Se exige que coincidan casi todas las palabras buscadas; los indicadores suben un poco.
                const suficiente = coincidencias >= Math.max(1, buscadas.length - 1);
                return { c, coincidencias, puntaje: suficiente ? puntaje * (c.tipo === 'indicador' ? 1.2 : 1) + coincidencias : 0 };
            })
            .filter((r) => r.puntaje > 0)
            .sort((a, b) => b.puntaje - a.puntaje);
        // Las tablas se nombran aparte: ninguna herramienta lee su contenido, y pedirlas gastaba una ronda en un error.
        const tablas = encontrados.filter(({ c }) => c.tipo === 'tabla').slice(0, 3).map(({ c }) => c.nombre);
        const deSeries = encontrados.filter(({ c }) => c.tipo !== 'tabla');
        const resultados = deSeries
            .slice(0, 8)
            .map(({ c }) => ({
                ...describir(c),
                tipo: c.tipo,
                descripcion: c.descripcion,
                ...(c.desde ? { desde: c.desde, hasta: c.hasta } : {})
            }));
        const notas = [
            !resultados.length && 'No hay series con esas palabras. Prueba con otras (por ejemplo, sinónimos).',
            resultados.length && deSeries.every((r) => r.coincidencias < buscadas.length)
                && 'Ninguna serie calza con todas las palabras: revisa que sea el dato pedido (puede ser un total, o de Chile y no de otro país). Si no lo es, dilo.',
            tablas.length && `El sitio también tiene estas tablas, que no puedes leer: ${tablas.join('; ')}. Si preguntan por eso, di que están en Datos > Lago de datos.`
        ].filter(Boolean);
        return { resultados, ...(notas.length ? { nota: notas.join(' ') } : {}) };
    }
};

const ultimoDato = {
    definicion: {
        name: 'ultimo_dato',
        description: 'Último valor publicado de una serie o indicador, con su fecha y el dato anterior.',
        input_schema: {
            type: 'object',
            properties: { clave: { type: 'string', description: 'Clave exacta (de buscar_datos).' } },
            required: ['clave']
        }
    },
    ejecutar: (entrada, fuente) => {
        const { meta, datos: todos } = serieDe(fuente, texto(entrada.clave, 'clave'));
        const datos = hastaHoy(todos);
        const ultimo = datos[datos.length - 1];
        const anterior = datos[datos.length - 2];
        return {
            ...describir(meta),
            fecha: ultimo.date,
            valor: redondear(ultimo.value),
            ...(anterior ? { dato_anterior: { fecha: anterior.date, valor: redondear(anterior.value) } } : {}),
            ...(todos.length > datos.length ? { nota: `La serie trae además proyecciones hasta ${todos.at(-1).date.slice(0, 4)}.` } : {})
        };
    }
};

const serie = {
    definicion: {
        name: 'serie',
        description: 'Valores de una serie o indicador entre dos fechas. Si son muchos puntos, se resumen como '
            + `promedio por mes, trimestre o año (máximo ${MAX_PUNTOS}). Para una variación o un promedio usa las `
            + 'herramientas variacion o estadisticas, no calcules con estos números.',
        input_schema: {
            type: 'object',
            properties: {
                clave: { type: 'string', description: 'Clave exacta (de buscar_datos).' },
                desde: { type: 'string', description: 'Fecha inicial AAAA, AAAA-MM o AAAA-MM-DD (opcional).' },
                hasta: { type: 'string', description: 'Fecha final AAAA, AAAA-MM o AAAA-MM-DD (opcional).' },
                agrupar: {
                    type: 'string', enum: ['ninguno', 'mes', 'trimestre', 'anio'],
                    description: 'Promediar por período (opcional; se elige solo si hay demasiados puntos).'
                }
            },
            required: ['clave']
        }
    },
    ejecutar: (entrada, fuente) => {
        const { meta, datos } = serieDe(fuente, texto(entrada.clave, 'clave'));
        const desde = fechaOpcional(entrada.desde, 'desde');
        const tramo = entreFechas(datos, desde, hastaOpcional(entrada.hasta));
        if (!tramo.length) throw new Error(`No hay datos de "${meta.clave}" entre esas fechas (hay desde ${datos[0].date} hasta ${datos[datos.length - 1].date}).`);
        let periodo = entrada.agrupar && entrada.agrupar !== 'ninguno' ? entrada.agrupar : null;
        if (periodo && !Object.hasOwn(clavePeriodo, periodo)) throw new Error('"agrupar" debe ser ninguno, mes, trimestre o anio.');
        if (!periodo && tramo.length > MAX_PUNTOS) {
            periodo = ['mes', 'trimestre', 'anio'].find((p) => agrupar(tramo, p).length <= MAX_PUNTOS) || 'anio';
        }
        if (!periodo) {
            return { ...describir(meta), puntos: tramo.map((p) => ({ fecha: p.date, valor: redondear(p.value) })) };
        }
        const grupos = agrupar(tramo, periodo);
        if (grupos.length > MAX_PUNTOS) throw new Error('Son demasiados períodos: acota las fechas.');
        return { ...describir(meta), agrupacion: `promedio por ${periodo === 'anio' ? 'año' : periodo}`, puntos: grupos };
    }
};

const variacion = {
    definicion: {
        name: 'variacion',
        description: 'Cuánto cambió una serie o indicador entre dos fechas. Usa el último dato publicado en o antes '
            + 'de cada fecha. Para niveles e índices (dólar, IPC, PIB) da la variación %; para tasas y porcentajes '
            + '(desempleo, inflación, tasas de interés) da la diferencia en puntos.',
        input_schema: {
            type: 'object',
            properties: {
                clave: { type: 'string', description: 'Clave exacta (de buscar_datos).' },
                desde: { type: 'string', description: 'Fecha inicial AAAA, AAAA-MM o AAAA-MM-DD.' },
                hasta: { type: 'string', description: 'Fecha final (opcional; por defecto, el último dato).' }
            },
            required: ['clave', 'desde']
        }
    },
    ejecutar: (entrada, fuente) => {
        const { meta, datos } = serieDe(fuente, texto(entrada.clave, 'clave'));
        const desde = fechaOpcional(texto(entrada.desde, 'desde'), 'desde');
        const hasta = hastaOpcional(entrada.hasta) || hastaHoy(datos).at(-1).date;
        const inicio = datoEn(datos, desde);
        const fin = datoEn(datos, hasta);
        if (!inicio) throw new Error(`"${meta.clave}" empieza el ${datos[0].date}: elige una fecha inicial posterior.`);
        if (!fin || fin.date <= inicio.date) throw new Error('La fecha final tiene que ser posterior a la inicial.');
        return {
            ...describir(meta),
            inicio: { fecha: inicio.date, valor: redondear(inicio.value) },
            fin: { fecha: fin.date, valor: redondear(fin.value) },
            ...comparar(inicio, fin, meta.tipo_variacion)
        };
    }
};

const estadisticas = {
    definicion: {
        name: 'estadisticas',
        description: 'Promedio, mínimo y máximo (con su fecha) de una serie o indicador en un período, y en qué '
            + 'percentil está el último dato: sirve para decir si un valor está alto o bajo en la historia.',
        input_schema: {
            type: 'object',
            properties: {
                clave: { type: 'string', description: 'Clave exacta (de buscar_datos).' },
                desde: { type: 'string', description: 'Fecha inicial (opcional; por defecto toda la historia).' },
                hasta: { type: 'string', description: 'Fecha final (opcional).' }
            },
            required: ['clave']
        }
    },
    ejecutar: (entrada, fuente) => {
        const { meta, datos } = serieDe(fuente, texto(entrada.clave, 'clave'));
        const tramo = entreFechas(datos, fechaOpcional(entrada.desde, 'desde'), hastaOpcional(entrada.hasta));
        if (!tramo.length) throw new Error('No hay datos entre esas fechas.');
        const ultimo = tramo[tramo.length - 1];
        const minimo = tramo.reduce((a, b) => (b.value < a.value ? b : a));
        const maximo = tramo.reduce((a, b) => (b.value > a.value ? b : a));
        const bajoOIgual = tramo.filter((p) => p.value <= ultimo.value).length;
        return {
            ...describir(meta),
            periodo: { desde: tramo[0].date, hasta: ultimo.date, observaciones: tramo.length },
            promedio: redondear(tramo.reduce((s, p) => s + p.value, 0) / tramo.length),
            minimo: { fecha: minimo.date, valor: redondear(minimo.value) },
            maximo: { fecha: maximo.date, valor: redondear(maximo.value) },
            ultimo: { fecha: ultimo.date, valor: redondear(ultimo.value) },
            percentil_del_ultimo: Math.round((bajoOIgual / tramo.length) * 100)
        };
    }
};

// Desde cuándo un criterio tiene su color, con lo necesario para leer bien la fecha: la historia es
// mensual (anual o trimestral si la serie lo es; las diarias, mensual) y se calcula con las reglas de hoy.
const PERIODO_HISTORIA = { A: 'año', T: 'trimestre' };
const desdeCuando = (item) => {
    const periodo = PERIODO_HISTORIA[item.frecuencia] ?? 'mes';
    if (!item.cambio) return { color_desde: null, color_anterior: null };
    return {
        color_desde: item.cambio.desde,
        color_anterior: item.cambio.anterior ?? null,
        periodo_historia: periodo,
        color_desde_nota: item.cambio.anterior
            ? `Es el primer ${periodo} con el color actual; antes era ${item.cambio.anterior}. Calculado con las reglas de hoy sobre los datos ya revisados.`
            : `No hay un cambio de color observado antes de ese ${periodo} (comienzo de la historia guardada o un período sin dato): el color rige desde al menos esa fecha. Calculado con las reglas de hoy sobre los datos ya revisados.`
    };
};

const semaforo = {
    definicion: {
        name: 'semaforo',
        description: 'Semáforo de la economía: verde, amarillo o rojo para inflación, inflación subyacente, '
            + 'actividad, desempleo, dólar y balance fiscal, con el valor, la regla que decide el color y su '
            + 'fundamento. El color lo decide una regla fija, no tú.',
        input_schema: { type: 'object', properties: {} }
    },
    ejecutar: (_entrada, fuente) => {
        const luces = fuente.leer('semaforo.json');
        if (!luces) throw new Error('El semáforo no está disponible.');
        return {
            nota: luces.nota,
            items: luces.items.map((i) => ({
                tema: i.nombre, color: i.color, valor: i.valor, unidad: i.unidad, fecha: i.fecha,
                se_mira: i.resumen, indicador: i.indicador, regla: i.regla, fundamento: i.fundamento,
                ...desdeCuando(i)
            }))
        };
    }
};

// Plantillas de series regionales: tema -> clave con {r} en el lugar del código de la región.
const TEMAS_REGIONALES = {
    desempleo: 'labor_des_reg_{r}',
    crecimiento_pib: 'pib_reg_{r}_var12m',
    pib: 'pib_reg_{r}',
    poblacion: 'pob_reg_{r}',
    fuerza_de_trabajo: 'labor_ftr_reg_{r}',
    ocupados: 'labor_ocu_reg_{r}'
};

const compararRegiones = {
    definicion: {
        name: 'comparar_regiones',
        description: 'Compara las 16 regiones de Chile en un tema y las ordena de mayor a menor con su último '
            + 'dato. pib_per_capita usa el año móvil (últimos 4 trimestres) e incluye el valor nacional, el '
            + 'promedio regional y la variación real.',
        input_schema: {
            type: 'object',
            properties: {
                tema: { type: 'string', enum: ['pib_per_capita', ...Object.keys(TEMAS_REGIONALES)] }
            },
            required: ['tema']
        }
    },
    ejecutar: (entrada, fuente) => {
        const tema = texto(entrada.tema, 'tema');
        if (tema === 'pib_per_capita') {
            const pc = fuente.leer('pib_per_capita.json');
            if (!pc) throw new Error('El PIB per cápita regional no está disponible.');
            return {
                tema, unidad: pc.unidad, nota: pc.nota, nacional: pc.nacional, promedio_regional: pc.regiones.promedio,
                regiones: pc.regiones.filas.map((f) => ({
                    puesto: f.puesto, region: f.nombre, fecha: f.fecha, valor: redondear(f.valor, 0),
                    variacion_real: redondear(f.crecimiento, 2), veces_el_promedio: redondear(f.veces_promedio, 2)
                }))
            };
        }
        const plantilla = Object.hasOwn(TEMAS_REGIONALES, tema) ? TEMAS_REGIONALES[tema] : null;
        if (!plantilla) throw new Error(`Tema desconocido: usa ${['pib_per_capita', ...Object.keys(TEMAS_REGIONALES)].join(', ')}.`);
        const patron = new RegExp(`^${plantilla.replace('{r}', '([A-Z]+)')}$`);
        const { series, indicadores } = fuente.catalogo();
        const claves = [...series.map((s) => s.clave), ...indicadores.map((i) => i.id)].filter((c) => patron.test(c));
        let unidad = null;
        const filas = claves
            .map((clave) => {
                const meta = fuente.meta(clave);
                const datos = hastaHoy(fuente.datos(clave));
                if (!datos?.length) return null;
                unidad = meta.unidad;
                const ultimo = datos[datos.length - 1];
                const region = meta.nombre.split(', ').slice(1).join(', ') || clave.match(patron)[1];
                return { region, clave, fecha: ultimo.date, valor: redondear(ultimo.value) };
            })
            .filter(Boolean)
            .sort((a, b) => b.valor - a.valor)
            .map((fila, i) => ({ puesto: i + 1, ...fila }));
        return { tema, unidad, regiones: filas };
    }
};

// Árbol de partidas de la DIPRES -> lista plana con el camino de cada una.
const partidasPlanas = (finanzas) => {
    const lista = [];
    const recorrer = (nodos, padres) => (nodos || []).forEach((n) => {
        lista.push({ id: n.id, nombre: n.label, dentro_de: padres.join(' > ') || null });
        recorrer(n.children, [...padres, n.label]);
    });
    recorrer(finanzas.tree, []);
    recorrer(finanzas.extra, []);
    return lista;
};

const describirPeriodo = (p) => (p.partial ? `${p.year} acumulado a ${p.months} meses` : `${p.year} (año completo)`);

// La variación de un monto negativo confunde: en un déficit, -50% es que se redujo a la mitad. Se dice con palabras.
const sentidoDeLaVariacion = (id, { value, real_change: cambio } = {}) => {
    if (!(value < 0) || !cambio) return {};
    const que = id === 'balance' ? 'el déficit' : 'el monto negativo';
    return { sentido_de_la_variacion: `${que} ${cambio < 0 ? 'se redujo' : 'aumentó'} en ese porcentaje, descontada la inflación` };
};

const finanzasPublicas = {
    definicion: {
        name: 'finanzas_publicas',
        description: 'Ingresos, gastos y balance del Gobierno Central Total (DIPRES) por partida: monto del año (o '
            + 'acumulado del año en curso), % del PIB y variación real contra el mismo período del año anterior. '
            + 'Sin partida, lista las partidas principales.',
        input_schema: {
            type: 'object',
            properties: {
                partida: { type: 'string', description: 'Nombre o id de la partida, por ejemplo "IVA", "gastos", "balance" (opcional).' },
                periodo: { type: 'string', description: 'Año, por ejemplo "2025" (opcional; por defecto los últimos años).' }
            }
        }
    },
    ejecutar: (entrada, fuente) => {
        const finanzas = fuente.leer('finanzas_publicas.json');
        if (!finanzas) throw new Error('Los datos de finanzas públicas no están disponibles.');
        const partidas = partidasPlanas(finanzas);
        if (!entrada.partida) {
            return {
                unidad: finanzas.unit,
                partidas_principales: partidas.filter((p) => !p.dentro_de || p.dentro_de.split(' > ').length === 1)
                    .map(({ id, nombre, dentro_de }) => ({ id, nombre, dentro_de }))
            };
        }
        const buscada = normalizar(entrada.partida);
        const partida = partidas.find((p) => p.id === buscada)
            || partidas.find((p) => normalizar(p.nombre) === buscada)
            || partidas.find((p) => normalizar(p.nombre).includes(buscada));
        if (!partida) {
            throw new Error(`No hay una partida "${entrada.partida}". Algunas: ${partidas.slice(0, 12).map((p) => p.nombre).join(', ')}.`);
        }
        const anio = entrada.periodo ? String(entrada.periodo).trim().slice(0, 4) : null;
        const periodos = finanzas.periods.filter((p) => !anio || String(p.year) === anio).slice(0, anio ? 2 : 4);
        if (!periodos.length) throw new Error(`No hay datos de ${anio}. Hay desde ${finanzas.start.slice(0, 4)}.`);
        const stats = finanzas.stats?.[partida.id] || {};
        return {
            partida: partida.nombre, dentro_de: partida.dentro_de, unidad: finanzas.unit,
            fuente: 'DIPRES, Gobierno Central Total',
            periodos: periodos.map((p) => ({
                periodo: describirPeriodo(p),
                monto: stats[p.id]?.value ?? null,
                porcentaje_del_pib: redondear(stats[p.id]?.pct_pib, 2),
                variacion_real_porcentual: redondear(stats[p.id]?.real_change, 2),
                ...sentidoDeLaVariacion(partida.id, stats[p.id]),
                // La DIPRES publica semanas antes que el Banco Central.
                ...(Number.isFinite(stats[p.id]?.value) && !Number.isFinite(stats[p.id]?.pct_pib)
                    ? { nota: 'sin % del PIB: el Banco Central todavía no publica el PIB de ese período' } : {})
            }))
        };
    }
};

const proyeccionesCrecimiento = {
    definicion: {
        name: 'proyecciones_crecimiento',
        description: 'Proyecciones de crecimiento del PIB de Chile para un año: rango del Banco Central (IPoM), '
            + 'proyección del FMI (WEO) y mediana de la Encuesta de Expectativas Económicas, con la fecha de cada '
            + 'edición y las ediciones anteriores para ver cómo se revisaron.',
        input_schema: {
            type: 'object',
            properties: { anio: { type: 'string', description: 'Año proyectado, por ejemplo "2027".' } },
            required: ['anio']
        }
    },
    ejecutar: (entrada, fuente) => {
        const anio = texto(entrada.anio, 'anio').slice(0, 4);
        if (!/^\d{4}$/.test(anio)) throw new Error('"anio" debe ser un año, por ejemplo "2027".');
        const proy = fuente.leer('proyecciones.json') || {};
        const ediciones = (vintages, formato) => (vintages || [])
            .filter((v) => v.values?.[anio] !== undefined && v.values[anio] !== null)
            .slice(-4)
            .reverse()
            .map((v) => ({ edicion: v.label, fecha: v.date, ...formato(v.values[anio]) }));
        const eee = fuente.meta(`eee_pib_${anio}`) ? fuente.datos(`eee_pib_${anio}`) : null;
        const resultado = {
            anio,
            unidad: '% de crecimiento anual del PIB',
            banco_central_ipom: ediciones(proy.ipom?.vintages, ([minimo, maximo]) => ({ minimo, maximo })),
            fmi_weo: ediciones(proy.weo?.vintages, (valor) => ({ valor })),
            encuesta_expectativas: eee?.length
                ? { fecha: eee[eee.length - 1].date, mediana: eee[eee.length - 1].value }
                : null
        };
        if (!resultado.banco_central_ipom.length && !resultado.fmi_weo.length && !resultado.encuesta_expectativas) {
            throw new Error(`No hay proyecciones para ${anio}.`);
        }
        return resultado;
    }
};

// Los mismos de config/biblioteca.yaml (una prueba lo revisa): el modelo tiene que verlos en el menú.
export const TEMAS_BIBLIOTECA = [
    'inflacion', 'actividad', 'empleo', 'consumo', 'inversion', 'finanzas_publicas', 'sector_externo',
    'politica_monetaria', 'riesgos'
];
const MAX_DOCUMENTOS = 5;

const buscarContexto = {
    definicion: {
        name: 'buscar_contexto',
        description: 'Razones y proyecciones según informes oficiales (Banco Central, DIPRES del Ministerio de Hacienda, '
            + 'Consejo Fiscal Autónomo e INE): por qué sube o baja algo, qué se espera y qué riesgos hay. Entrega, para un tema, las ideas de los últimos '
            + `${MAX_DOCUMENTOS} documentos, del más nuevo al más antiguo, cada una con su cita. Con "desde" y un período de varios años, los reparte en ese período. No sirve para el dato `
            + 'vigente: ese sale de las otras herramientas.',
        input_schema: {
            type: 'object',
            properties: {
                tema: { type: 'string', enum: TEMAS_BIBLIOTECA, description: 'Dólar, cobre, petróleo y tasas externas van en sector_externo; la TPM, en politica_monetaria; PIB e IMACEC, en actividad; ingresos, gasto, déficit, deuda y presupuesto del Estado, en finanzas_publicas.' },
                desde: { type: 'string', description: 'Solo documentos publicados desde esta fecha, AAAA o AAAA-MM (opcional).' },
                hasta: { type: 'string', description: 'Solo documentos publicados hasta esta fecha, AAAA o AAAA-MM (opcional).' }
            },
            required: ['tema']
        }
    },
    ejecutar: (entrada, fuente) => {
        const tema = texto(entrada.tema, 'tema');
        if (!TEMAS_BIBLIOTECA.includes(tema)) throw new Error(`No existe el tema "${tema}". Temas: ${TEMAS_BIBLIOTECA.join(', ')}.`);
        const todos = documentosDe(fuente);
        if (!todos.length) throw new Error('La biblioteca de documentos no está disponible.');
        const desde = fechaOpcional(entrada.desde, 'desde');
        const hasta = hastaOpcional(entrada.hasta);
        const delTema = todos
            .filter((d) => d.temas[tema]?.length && (!desde || d.fecha >= desde) && (!hasta || d.fecha <= hasta))
            .sort((a, b) => b.fecha.localeCompare(a.fecha));
        const elegidos = desde ? repartirEnElTiempo(delTema, MAX_DOCUMENTOS) : delTema.slice(0, MAX_DOCUMENTOS);
        const fechas = todos.map((d) => d.fecha).sort();
        return {
            tema,
            documentos: elegidos.map((d) => ({
                id: d.id, documento: d.titulo, institucion: d.institucion, publicado: d.fecha,
                ...(d.cierre ? { datos_hasta: d.cierre } : {}),
                ideas: d.temas[tema].map((idea) => ({ texto: idea.texto, cita: escribirCita(d.id, idea.paginas) }))
            })),
            nota: `${elegidos.length ? '' : 'Ningún documento calza: no hay uno que lo explique. '}La biblioteca tiene `
                + `${todos.length} documentos, publicados entre ${fechas[0]} y ${fechas[fechas.length - 1]}. Las cifras y `
                + 'proyecciones de cada documento son las de su fecha.'
        };
    }
};

const HERRAMIENTAS = [
    buscarDatos, ultimoDato, serie, variacion, estadisticas, semaforo, compararRegiones, finanzasPublicas,
    proyeccionesCrecimiento, buscarContexto
];

export const DEFINICIONES = HERRAMIENTAS.map((h) => h.definicion);

// Corre una herramienta por su nombre. Devuelve { ok, resultado } o { ok: false, error }.
export const ejecutarHerramienta = (nombre, entrada, fuente) => {
    const herramienta = HERRAMIENTAS.find((h) => h.definicion.name === nombre);
    if (!herramienta) return { ok: false, error: `No existe la herramienta "${nombre}".` };
    try {
        return { ok: true, resultado: herramienta.ejecutar(entrada || {}, fuente) };
    } catch (error) {
        return { ok: false, error: error.message };
    }
};

