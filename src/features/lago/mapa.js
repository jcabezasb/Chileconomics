// Relaciones entre las tablas del lago y el mapa que las dibuja: qué bronze arma cada silver y qué silver arma cada gold.
// Funciones puras: el dibujo está en LagoMapa.jsx.
import { coincide } from './lagoView';

const unicos = (lista) => [...new Set(lista)];

// Quién sale de quién, sin comodines: { porId, origen: Map(id -> ids), destino: Map(id -> ids) }. Se arma una vez por catálogo.
const grafos = new WeakMap();
export const grafoDe = (tablas) => {
    if (grafos.has(tablas)) return grafos.get(tablas);
    const porId = new Map(tablas.map((tabla) => [tabla.id, tabla]));
    const origen = new Map();
    const destino = new Map(tablas.map(({ id }) => [id, []]));
    tablas.forEach(({ id, origen: patrones = [] }) => {
        const directos = patrones.some((patron) => /[*!]/.test(patron))
            ? tablas.filter((otra) => coincide(otra.id, patrones)).map((otra) => otra.id)
            : patrones.filter((patron) => porId.has(patron));
        const suyos = directos.filter((otro) => otro !== id);
        origen.set(id, suyos);
        suyos.forEach((otro) => destino.get(otro).push(id));
    });
    const grafo = { porId, origen, destino };
    grafos.set(tablas, grafo);
    return grafo;
};

// Todas las tablas a las que se llega siguiendo las relaciones en un sentido, incluidas las de partida.
const alcanzar = (ids, relacion) => {
    const vistas = new Set(ids);
    [...vistas].forEach(function visitar(id) {
        (relacion.get(id) || []).filter((otro) => !vistas.has(otro)).forEach((otro) => {
            vistas.add(otro);
            visitar(otro);
        });
    });
    return vistas;
};

// De una tabla: todo lo que hay detrás de ella y todo lo que se arma con ella.
export const linajeDe = (id, { origen, destino }) => unicos([...alcanzar([id], origen), ...alcanzar([id], destino)]);

// De un tema: las tablas que nombra config/lago.yaml, en ese orden, y todo lo que hay detrás de ellas.
export const tablasDeTema = (tema, tablas) => {
    const { porId, origen } = grafoDe(tablas);
    const propias = tablas.filter(({ id }) => coincide(id, tema.tablas)).map(({ id }) => id);
    const lugar = ({ id }) => {
        const posicion = tema.tablas.findIndex((patron) => coincide(id, [patron]));
        return posicion < 0 ? tema.tablas.length : posicion;
    };
    return [...alcanzar(propias, origen)].map((id) => porId.get(id))
        .sort((a, b) => lugar(a) - lugar(b) || a.nombre.localeCompare(b.nombre, 'es', { numeric: true }));
};

// Temas de una tabla: los que la nombran o, si es de bronze, los que nombran una tabla de silver que sale de ella.
export const temasDe = ({ id, capa }, { temas = [], tablas }) => {
    const ids = capa === 'bronze' ? grafoDe(tablas).destino.get(id) : [id];
    return temas.filter((tema) => ids.some((uno) => coincide(uno, tema.tablas)));
};

// Los temas con sus tablas y con qué otros temas las comparten: [{ tema, tablas, vecinos: [{ tema, cantidad }] }].
// Un tema que comparte con más de la mitad (los resúmenes del sitio salen de casi todo el lago) no tiene vecinos ni lo es de otros.
export const mapaDeTemas = ({ temas = [], tablas }) => {
    const mapa = temas.map((tema) => {
        const suyas = tablasDeTema(tema, tablas);
        return { tema, tablas: suyas, ids: new Set(suyas.map(({ id }) => id)) };
    });
    const vecinosDe = ({ tema, tablas: suyas }) => mapa
        .filter((otro) => otro.tema !== tema)
        .map((otro) => ({ tema: otro.tema, cantidad: suyas.filter(({ id }) => otro.ids.has(id)).length }))
        .filter(({ cantidad }) => cantidad)
        .sort((x, y) => y.cantidad - x.cantidad);
    const vecinos = new Map(mapa.map((uno) => [uno.tema, vecinosDe(uno)]));
    const deTodo = (tema) => vecinos.get(tema).length > temas.length / 2;
    return mapa.map(({ tema, tablas: suyas }) => ({
        tema, tablas: suyas, vecinos: deTodo(tema) ? [] : vecinos.get(tema).filter((otro) => !deTodo(otro.tema))
    }));
};

const FILAS_CUADRITOS = 12;
const LADO = 5; // px de cada cuadrito
const PASO = 7; // un cuadrito y el espacio que lo sigue

// Dibujo de `cantidad` cuadritos (uno por tabla), de arriba abajo y en columnas: { ancho, alto, trazo } para un <path>.
export const cuadritos = (cantidad) => ({
    ancho: Math.ceil(cantidad / FILAS_CUADRITOS) * PASO,
    alto: FILAS_CUADRITOS * PASO,
    trazo: Array.from({ length: cantidad }, (_, i) => (
        `M${Math.floor(i / FILAS_CUADRITOS) * PASO},${(i % FILAS_CUADRITOS) * PASO}h${LADO}v${LADO}h-${LADO}z`
    )).join('')
});

export const COLUMNAS_MAPA = [
    { capa: 'bronze', titulo: 'Bronze', texto: 'Copia exacta de la fuente' },
    { capa: 'silver', titulo: 'Silver', texto: 'Datos limpios' },
    { capa: 'gold', titulo: 'Gold', texto: 'Series y cálculos del sitio' },
    { capa: 'gold', titulo: 'Gold', texto: 'Resúmenes hechos con otras de gold' }
];

const columnaDe = ({ id, capa }, origen) => {
    if (capa !== 'gold') return capa === 'bronze' ? 0 : 1;
    return origen.get(id).some((otro) => otro.startsWith('gold/')) ? 3 : 2;
};

export const MAXIMO_SIN_AGRUPAR = 12; // tablas que se dibujan sueltas en una columna

// 'silver/bcch/expo_cobre' -> 'silver/bcch/expo': las tablas de una misma familia parten igual.
const familiaDe = ({ id }) => id.replace(/([^/]+)$/, (nombre) => nombre.split(/[_-]/)[0]);

// Lo que tienen en común los nombres de un grupo ('Exportaciones: cobre' y 'Exportaciones: vino' -> 'Exportaciones'); si no
// comparten nada, el de su familia en config/lago.yaml ('labor' -> 'Empleo por región').
const nombreComun = (tablas, familias = {}) => {
    const [primero, ...otros] = tablas.map(({ nombre }) => nombre.split(' '));
    let largo = 0;
    while (largo < primero.length && otros.every((palabras) => palabras[largo] === primero[largo])) largo += 1;
    const comun = primero.slice(0, largo).join(' ').replace(/(?:[\s,:;(–-]+|\s(?:de|del|a|en|la|el|los|las|por))+$/i, '');
    const familia = familiaDe(tablas[0]).split('/').pop();
    return familias[familia] || (comun.length > 2 ? comun : `${familia}_*`);
};

const agrupar = (tablas, claveDe) => {
    const grupos = new Map();
    tablas.forEach((tabla) => grupos.set(claveDe(tabla), [...(grupos.get(claveDe(tabla)) || []), tabla]));
    return [...grupos];
};

// Los nodos de una columna. Si son muchas tablas se juntan por familia y, si aún son muchas, por fuente. Un grupo en `abiertos`
// muestra sus tablas. La tabla que se está viendo (`foco`) va siempre sola.
const nodosDe = (tablas, abiertos, foco, nombresFuentes, familias) => {
    const solo = (tabla) => ({ clave: tabla.id, tablas: [tabla], nombre: tabla.nombre });
    if (tablas.length <= MAXIMO_SIN_AGRUPAR) return tablas.map(solo);
    const sueltas = tablas.filter(({ id }) => id === foco);
    const resto = tablas.filter(({ id }) => id !== foco);
    let grupos = agrupar(resto, familiaDe).map(([clave, suyas]) => [clave, suyas, nombreComun(suyas, familias)]);
    if (grupos.length > MAXIMO_SIN_AGRUPAR) {
        grupos = agrupar(resto, ({ capa, fuentes = [] }) => `${capa}|${fuentes.join('+')}`).map(([clave, suyas]) => {
            const fuentes = suyas[0].fuentes || [];
            return [clave, suyas, fuentes.length === 1 ? nombresFuentes[fuentes[0]] : fuentes.length ? 'Varias fuentes' : 'Chileconomics'];
        });
    }
    return [
        ...sueltas.map(solo),
        ...grupos.flatMap(([familia, suyas, nombre]) => {
            if (suyas.length === 1) return suyas.map(solo);
            const clave = `grupo:${familia}`; // una tabla puede llamarse igual que su familia (gold/series/inflacion)
            const abierto = abiertos.has(clave);
            const grupo = { clave, nombre, tablas: suyas, esGrupo: true, abierto };
            return abierto ? [grupo, ...suyas.map(solo)] : [grupo];
        })
    ];
};

const FILA = 46; // alto de un nodo y el espacio que lo sigue, en px (el alto del nodo está en lago.css)
export const ALTO_NODO = 38;

// Mapa listo para dibujar: { columnas: [{ titulo, texto, total, nodos }], lineas: [{ desde, hasta, ... }], alto }. Cada nodo trae su
// posición vertical `y`; las columnas vacías no van. Los nodos se ordenan según los de la columna anterior con que se unen, para
// que las líneas se crucen poco.
export const armarMapa = (ids, { tablas, fuentes, familias }, { abiertos = new Set(), foco } = {}) => {
    const { porId, origen } = grafoDe(tablas);
    const nombresFuentes = Object.fromEntries(fuentes.map(({ id, nombre }) => [id, nombre]));
    const porColumna = COLUMNAS_MAPA.map(() => []);
    ids.forEach((id) => porColumna[columnaDe(porId.get(id), origen)].push(porId.get(id)));

    const nodoDeTabla = new Map(); // id de una tabla -> su nodo (el grupo, si está cerrado)
    const uniones = new Map(); // clave del nodo -> claves de los nodos de que sale
    const columnas = porColumna.map((suyas, indice) => {
        const ordenadas = [...suyas].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true }));
        const nodos = nodosDe(ordenadas, abiertos, foco, nombresFuentes, familias);
        nodos.filter(({ abierto }) => !abierto).forEach((nodo) => nodo.tablas.forEach(({ id }) => nodoDeTabla.set(id, nodo)));
        return { ...COLUMNAS_MAPA[indice], indice, total: suyas.length, nodos };
    }).filter(({ nodos }) => nodos.length);

    const alto = Math.max(...columnas.map(({ nodos }) => nodos.length)) * FILA;
    columnas.forEach(({ nodos }, posicion) => {
        nodos.forEach((nodo) => {
            nodo.columna = posicion;
            const padres = nodo.abierto ? [] : nodo.tablas.flatMap(({ id }) => origen.get(id)).map((id) => nodoDeTabla.get(id));
            uniones.set(nodo.clave, unicos(padres.filter((padre) => padre && padre !== nodo)));
            const alturas = uniones.get(nodo.clave).map(({ y }) => y).filter(Number.isFinite);
            nodo.orden = alturas.length ? alturas.reduce((suma, y) => suma + y, 0) / alturas.length : Infinity;
        });
        // Con un grupo abierto se conserva el orden, para que sus tablas queden bajo él.
        if (posicion && !nodos.some(({ abierto }) => abierto)) nodos.sort((a, b) => a.orden - b.orden || 0);
        const margen = abiertos.size ? 0 : (alto - nodos.length * FILA) / 2; // con un grupo abierto, todo arriba: a la vista
        nodos.forEach((nodo, fila) => {
            nodo.y = margen + fila * FILA;
        });
    });
    const lineas = columnas.flatMap(({ nodos }) => nodos).flatMap((nodo) => uniones.get(nodo.clave).map((padre) => ({
        clave: `${padre.clave}>${nodo.clave}`, desde: padre, hasta: nodo
    })));
    return { columnas, lineas, alto };
};

// Las líneas en palabras, para quien no ve el dibujo: Map(clave del nodo -> 'Sale de: … Se usa en: …').
export const relacionesEnTexto = (lineas) => {
    const frases = (titulo, lado, otro) => new Map(agrupar(lineas, (linea) => linea[lado].clave)
        .map(([clave, suyas]) => [clave, `${titulo}: ${suyas.map((linea) => linea[otro].nombre).join(', ')}.`]));
    const [origenes, destinos] = [frases('Sale de', 'hasta', 'desde'), frases('Se usa en', 'desde', 'hasta')];
    return new Map(unicos([...origenes.keys(), ...destinos.keys()])
        .map((clave) => [clave, [origenes.get(clave), destinos.get(clave)].filter(Boolean).join(' ')]));
};

// Nodos unidos a uno, hacia atrás y hacia adelante: lo que se destaca al pasar el cursor.
export const unidosA = (clave, lineas) => {
    const atras = new Map();
    const adelante = new Map();
    lineas.forEach(({ desde, hasta }) => {
        adelante.set(desde.clave, [...(adelante.get(desde.clave) || []), hasta.clave]);
        atras.set(hasta.clave, [...(atras.get(hasta.clave) || []), desde.clave]);
    });
    return new Set([...alcanzar([clave], atras), ...alcanzar([clave], adelante)]);
};
