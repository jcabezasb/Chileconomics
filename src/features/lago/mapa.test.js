import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { coincide, temaDe } from './lagoView';
import {
    armarMapa, cuadritos, grafoDe, linajeDe, mapaDeTemas, MAXIMO_SIN_AGRUPAR, relacionesEnTexto, tablasDeTema, temasDe, unidosA
} from './mapa';

const lago = JSON.parse(fs.readFileSync(new URL('../../../public/data/gold/lago.json', import.meta.url), 'utf8'));
const buscar = (id) => lago.tablas.find((tabla) => tabla.id === id);
const tema = (id) => lago.temas.find((uno) => uno.id === id);
const idsDeTema = (id) => tablasDeTema(tema(id), lago.tablas).map((tabla) => tabla.id);
const nodosDe = ({ columnas }) => columnas.flatMap(({ nodos }) => nodos);

describe('relaciones entre tablas', () => {
    const grafo = grafoDe(lago.tablas);

    it('sigue un dato desde la fuente hasta el sitio', () => {
        expect(grafo.origen.get('silver/bcch/dolar')).toEqual(['bronze/bcch/dolar']);
        expect(grafo.destino.get('silver/bcch/dolar')).toEqual(expect.arrayContaining(['gold/series/dolar', 'gold/series/dolar_var12m']));
        expect(grafo.destino.get('gold/series/dolar')).toContain('gold/paquetes/mercados');
        expect(coincide('silver/bcch/dolar', undefined)).toBe(false);
    });

    it('el camino de una tabla llega hasta su fuente y no trae tablas de otra rama', () => {
        const camino = linajeDe('gold/series/inflacion', grafo);
        expect(camino).toEqual(expect.arrayContaining(['bronze/bcch/ipc_general', 'silver/bcch/ipc_general', 'gold/series/inflacion', 'gold/semaforo']));
        expect(camino).not.toContain('silver/bcch/dolar');
        expect(new Set(camino).size).toBe(camino.length);
    });
});

describe('mapa de temas', () => {
    const mapa = mapaDeTemas(lago);
    const vecinosDe = (id) => mapa.find((uno) => uno.tema.id === id).vecinos;

    it('lleva todos los temas, con todas sus tablas', () => {
        expect(mapa.map((uno) => uno.tema.id)).toEqual(lago.temas.map(({ id }) => id));
        expect(mapa[0].tablas.map(({ id }) => id)).toEqual(idsDeTema(lago.temas[0].id));
    });

    it('dos temas comparten las mismas tablas mirados desde cualquiera de los dos', () => {
        expect(vecinosDe('inflacion').map(({ tema: { id } }) => id)).toContain('tasas');
        mapa.forEach(({ tema: uno, vecinos }) => vecinos.forEach(({ tema: otro, cantidad }) => {
            expect(vecinosDe(otro.id).find((vuelta) => vuelta.tema === uno)?.cantidad).toBe(cantidad);
        }));
    });

    it('los resúmenes del sitio, que salen de casi todo, no cuentan como vecinos', () => {
        expect(vecinosDe('sitio')).toEqual([]);
        expect(mapa.flatMap(({ vecinos }) => vecinos).some(({ tema: { id } }) => id === 'sitio')).toBe(false);
    });

    it('dibuja un cuadrito por tabla', () => {
        expect(cuadritos(30).trazo.match(/M/g)).toHaveLength(30);
        expect(cuadritos(12).ancho).toBeLessThan(cuadritos(13).ancho);
    });
});

describe('temas', () => {
    it('cada tema trae lo que publica el sitio y la copia de la fuente', () => {
        const inflacion = idsDeTema('inflacion');
        expect(inflacion).toEqual(expect.arrayContaining(['gold/series/inflacion', 'silver/bcch/ipc_general', 'bronze/bcch/ipc_general']));
        lago.temas.forEach(({ id }) => expect(idsDeTema(id).length, id).toBeGreaterThan(0));
    });

    it('una tabla sabe en qué temas está', () => {
        expect(temasDe(buscar('bronze/bcch/ipc_general'), lago).map(({ id }) => id)).toEqual(['inflacion']);
        expect(temaDe('tema/inflacion')).toBe('inflacion');
        expect(temaDe('gold/series/inflacion')).toBeNull();
    });
});

describe('mapa', () => {
    it('dibuja cada tabla una vez, suelta o en un grupo, en todos los temas', () => {
        lago.temas.forEach(({ id }) => {
            const ids = idsDeTema(id);
            const mapa = armarMapa(ids, lago);
            expect(nodosDe(mapa).flatMap(({ tablas }) => tablas.map((tabla) => tabla.id)).sort(), id).toEqual([...ids].sort());
            nodosDe(mapa).forEach(({ y, nombre }) => {
                expect(Number.isFinite(y), id).toBe(true);
                expect(nombre, id).toBeTruthy();
            });
            mapa.lineas.forEach(({ desde, hasta }) => expect(desde.columna, `${id}: ${desde.clave} > ${hasta.clave}`).toBeLessThanOrEqual(hasta.columna));
        });
    });

    // Si falla: ponerle nombre a esa familia en config/lago.yaml (familias) y correr npm run lago:publicar.
    it('ningún grupo queda con el nombre de sus archivos', () => {
        const sinNombre = lago.temas.flatMap(({ id }) => nodosDe(armarMapa(idsDeTema(id), lago)).filter(({ nombre }) => nombre.endsWith('_*')));
        expect([...new Set(sinNombre.map(({ clave }) => clave))]).toEqual([]);
    });

    it('agrupa cuando son muchas y abre el grupo al pedirlo', () => {
        const ids = idsDeTema('regiones');
        const cerrado = armarMapa(ids, lago);
        const grupo = nodosDe(cerrado).find(({ esGrupo }) => esGrupo);
        expect(grupo.tablas.length).toBeGreaterThan(1);
        const abierto = armarMapa(ids, lago, { abiertos: new Set([grupo.clave]) });
        expect(nodosDe(abierto).length).toBe(nodosDe(cerrado).length + grupo.tablas.length);
        abierto.columnas.forEach(({ nodos }) => expect(nodos[0].y).toBe(0));
        cerrado.columnas.forEach(({ total, nodos }) => {
            if (total <= MAXIMO_SIN_AGRUPAR) expect(nodos).toHaveLength(total);
        });
    });

    it('un grupo abierto no se confunde con una de sus tablas', () => {
        lago.temas.forEach(({ id }) => {
            const ids = idsDeTema(id);
            const grupos = nodosDe(armarMapa(ids, lago)).filter(({ esGrupo }) => esGrupo).map(({ clave }) => clave);
            const { columnas, lineas } = armarMapa(ids, lago, { abiertos: new Set(grupos) });
            const claves = nodosDe({ columnas }).map(({ clave }) => clave);
            expect(claves.filter((clave, i) => claves.indexOf(clave) !== i), id).toEqual([]);
            expect(lineas.filter(({ desde, hasta }) => desde.abierto || hasta.abierto), id).toEqual([]);
        });
    });

    it('dice en palabras lo que muestran las líneas', () => {
        const { lineas } = armarMapa(['bronze/bcch/dolar', 'silver/bcch/dolar', 'gold/series/dolar'], lago);
        const textos = relacionesEnTexto(lineas);
        const { nombre } = buscar('silver/bcch/dolar');
        expect(textos.get('bronze/bcch/dolar')).toBe(`Se usa en: ${nombre}.`);
        expect(textos.get('silver/bcch/dolar')).toBe(`Sale de: ${buscar('bronze/bcch/dolar').nombre}. Se usa en: ${buscar('gold/series/dolar').nombre}.`);
        expect(textos.get('gold/series/dolar')).toBe(`Sale de: ${nombre}.`);
    });

    it('al marcar una tabla se destaca su camino completo', () => {
        const { lineas } = armarMapa(['bronze/bcch/ipc_general', 'silver/bcch/ipc_general', 'gold/series/inflacion', 'silver/bcch/dolar', 'gold/series/dolar'], lago);
        expect([...unidosA('silver/bcch/ipc_general', lineas)].sort()).toEqual(['bronze/bcch/ipc_general', 'gold/series/inflacion', 'silver/bcch/ipc_general']);
    });
});
