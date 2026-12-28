import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { abrirExcel, letraDeColumna, numeroDeColumna, tablaDeCeldas, tablaDeHoja } from './excel';
import {
    coincide, destinoDesdeHash, filtrarFilas, filtrarTablas, formatoDe, hashDe, nombreDescarga, posicionEn, relaciones, urlVigente, versionesDe
} from './lagoView';
import { aCsv, compararTablas, decodificar, tablaDeCambios, tablaDesdeCsv, tablaDesdeJson, tablaDesdeTexto, tablaDesdeXml } from './tablas';

const RAIZ = new URL('../../../', import.meta.url);
const leerJson = (ruta) => JSON.parse(fs.readFileSync(new URL(ruta, RAIZ), 'utf8'));
const lago = leerJson('public/data/gold/lago.json');
const versiones = leerJson('public/data/gold/lago_versiones.json');
const buscar = (id) => lago.tablas.find((tabla) => tabla.id === id);

describe('tablas desde cada formato', () => {
    it('serie de silver', () => {
        expect(tablaDesdeJson({ clave: 'x', datos: [{ date: '2026-01-01', value: 3 }, { date: '2026-02-01', value: null }] }))
            .toEqual({ columnas: ['date', 'value'], filas: [['2026-01-01', 3], ['2026-02-01', null]], claves: ['date'] });
    });

    it('serie de gold: una fila por fecha, sin los días sin dato', () => {
        expect(tablaDesdeJson({ clave: 'x', desde: '2026-01-02', paso: '1d', valores: [3, null, 4.5] }))
            .toEqual({ columnas: ['date', 'value'], filas: [['2026-01-02', 3], ['2026-01-04', 4.5]], claves: ['date'] });
        expect(tablaDesdeJson({ desde: null, paso: '1d', valores: [] }).filas).toEqual([]);
    });

    it('paquete de gold: una fila por serie y fecha', () => {
        const tabla = tablaDesdeJson({ a: { desde: '2026-01-01', paso: '3m', valores: [1, 2] }, b: { desde: '2025-01-01', paso: '12m', valores: [5] } });
        expect(tabla).toEqual({
            columnas: ['serie', 'date', 'value'],
            filas: [['a', '2026-01-01', 1], ['a', '2026-04-01', 2], ['b', '2025-01-01', 5]],
            claves: ['serie', 'date']
        });
    });

    it('tabla larga: las claves son las columnas que no son valores', () => {
        const tabla = tablaDesdeJson({ columnas: ['pais', 'anio', 'valor'], registros: [{ pais: 'CHL', anio: 2025, valor: 1.5 }] });
        expect(tabla.claves).toEqual(['pais', 'anio']);
        expect(tabla.filas).toEqual([['CHL', 2025, 1.5]]);
    });

    it('listado sin valores: la clave es la primera columna', () => {
        expect(tablaDesdeJson({ columnas: ['id', 'nombre'], registros: [{ id: 'iva', nombre: 'IVA' }] }).claves).toEqual(['id']);
    });

    it('Banco Mundial: aplana los objetos', () => {
        const tabla = tablaDesdeJson([{ page: 1 }, [{ country: { id: 'CL', value: 'Chile' }, countryiso3code: 'CHL', date: '2024', value: 1 }]]);
        expect(tabla.columnas).toEqual(['country.id', 'country.value', 'countryiso3code', 'date', 'value']);
        expect(tabla.claves).toEqual(['country.id', 'countryiso3code', 'date']);
    });

    it('un JSON con niveles queda como ruta y valor', () => {
        expect(tablaDesdeJson({ a: { b: [1, 2] }, c: 'x' }).filas).toEqual([['a.b[0]', 1], ['a.b[1]', 2], ['c', 'x']]);
    });

    it('CSV con comillas, comas dentro de un texto y celdas vacías', () => {
        expect(tablaDesdeCsv('Date,"1 Yr",Nota\n12/30/2016,0.85,"a, ""b"""\n12/29/2016,,\n')).toEqual({
            columnas: ['Date', '1 Yr', 'Nota'],
            filas: [['12/30/2016', '0.85', 'a, "b"'], ['12/29/2016', '', '']],
            claves: ['Date']
        });
    });

    it('XML del FMI', () => {
        expect(tablaDesdeXml('<Series><Obs TIME_PERIOD="1980" OBS_VALUE="7.9"/><Obs TIME_PERIOD="1981" OBS_VALUE="6"/></Series>').filas)
            .toEqual([['1980', '7.9'], ['1981', '6']]);
    });

    it('decodifica Latin-1 cuando no es UTF-8', () => {
        expect(decodificar(new Uint8Array([68, 0xf3, 108]))).toBe('Dól');
        expect(decodificar(new TextEncoder().encode('Dól'))).toBe('Dól');
    });
});

describe('compararTablas', () => {
    const antes = tablaDesdeJson({ datos: [{ date: '2026-01-01', value: 1 }, { date: '2026-02-01', value: 2 }, { date: '2026-03-01', value: 3 }] });
    const despues = tablaDesdeJson({ datos: [{ date: '2026-02-01', value: 2 }, { date: '2026-03-01', value: 3.5 }, { date: '2026-04-01', value: 4 }] });

    it('separa datos nuevos, revisados y eliminados', () => {
        const { cambios, cuenta } = compararTablas(antes, despues);
        expect(cuenta).toEqual({ nuevo: 1, revisado: 1, eliminado: 1 });
        expect(cambios).toEqual([
            { tipo: 'revisado', clave: ['2026-03-01'], campo: 'value', antes: 3, despues: 3.5 },
            { tipo: 'nuevo', clave: ['2026-04-01'], campo: 'value', antes: null, despues: 4 },
            { tipo: 'eliminado', clave: ['2026-01-01'], campo: 'value', antes: 1, despues: null }
        ]);
    });

    it('sin diferencias no anota nada', () => {
        expect(compararTablas(antes, antes).cambios).toEqual([]);
    });

    it('una fila nueva sin valor igual se anota, y una clave repetida no se pierde', () => {
        const conVacio = tablaDesdeJson({ datos: [{ date: 'a', value: 1 }, { date: 'a', value: 2 }, { date: 'b', value: null }] });
        const { cuenta } = compararTablas(tablaDesdeJson({ datos: [{ date: 'a', value: 1 }] }), conVacio);
        expect(cuenta).toEqual({ nuevo: 2, revisado: 0, eliminado: 0 });
    });

    it('se muestra como tabla', () => {
        expect(tablaDeCambios(compararTablas(antes, despues)).filas[0]).toEqual(['Revisado', '2026-03-01', 'value', 3, 3.5]);
    });
});

describe('aCsv', () => {
    it('usa ; y coma decimal, y protege los textos', () => {
        expect(aCsv({ columnas: ['a', 'b'], filas: [[1.5, 'x;"y"'], [null, 'ñ']] })).toBe('\uFEFFa;b\r\n1,5;"x;""y"""\r\n;ñ\r\n');
    });

    const filasCsv = (tabla) => aCsv(tabla).slice(1).replace(/\r\n$/, '').split('\r\n').slice(1);

    it('usa coma decimal también si el archivo trae los números como texto, sin tocar códigos ni claves', () => {
        expect(filasCsv(tablaDesdeCsv('Date,1 Yr,cod\n12/30/2016,0.85,08\n12/29/2016,,10\n12/28/2016,-1,11')))
            .toEqual(['12/30/2016;0,85;08', '12/29/2016;;10', '12/28/2016;-1;11']);
        expect(filasCsv({ columnas: ['v'], filas: [['1.5'], ['NaN']], claves: [] })).toEqual(['1,5', 'NaN']);
        expect(filasCsv({ columnas: ['id', 'nota'], filas: [['1.10', '2.5'], ['1.20', 'cap. 3']], claves: ['id'] }))
            .toEqual(['1.10;2.5', '1.20;cap. 3']);
        expect(filasCsv({ columnas: ['A'], filas: [['1.10']], planilla: true })).toEqual(['1.10']);
    });

    it('un texto que Excel leería como fórmula queda como texto', () => {
        expect(filasCsv({ columnas: ['a'], filas: [['=1+1'], ['@x'], ['+a'], ['-a'], ['\t=1'], ['-'], ['-3'], [-3]] }))
            .toEqual(["'=1+1", "'@x", "'+a", "'-a", "'\t=1", '-', '-3', '-3']);
    });
});

describe('Excel', () => {
    it('convierte letras y números de columna', () => {
        expect([0, 25, 26, 701, 702].map(letraDeColumna)).toEqual(['A', 'Z', 'AA', 'ZZ', 'AAA']);
        expect(['A', 'Z', 'AA', 'ZZ', 'AAA'].map(numeroDeColumna)).toEqual([0, 25, 26, 701, 702]);
    });

    it('una celda con el valor vacío queda en blanco, no en 0', () => {
        const libro = abrirExcel(zipSync({
            'xl/workbook.xml': strToU8('<sheets><sheet name="H" r:id="r1"/></sheets>'),
            'xl/_rels/workbook.xml.rels': strToU8('<Relationship Id="r1" Target="worksheets/sheet1.xml"/>'),
            'xl/worksheets/sheet1.xml': strToU8('<row><c r="A1"><v>0</v></c><c r="B1"><v></v></c><c r="C1"><v> </v></c><c r="D1"><v/></c></row>')
        }));
        expect(libro.celdas('H')).toEqual([{ celda: 'A1', fila: 1, columna: 0, valor: 0 }]);
    });

    it('lee el Excel del IPoM guardado en bronze', () => {
        const { copias } = buscar('bronze/proyecciones/ipom');
        const [antes, despues] = copias.slice(0, 2).map(([, archivo]) => abrirExcel(new Uint8Array(fs.readFileSync(new URL(archivo, RAIZ)))));
        expect(antes.hojas).toEqual(['Tabla']);
        expect(tablaDeHoja(antes, 'Tabla').columnas.slice(0, 3)).toEqual(['fila', 'A', 'B']);
        // El registro de bronze (python/lago/bronze.py) anotó el mismo cambio con openpyxl.
        const { cambios } = compararTablas(tablaDeCeldas(antes), tablaDeCeldas(despues));
        const registro = fs.readFileSync(new URL('data/bronze/proyecciones/registro.jsonl', RAIZ), 'utf8').trim().split('\n')
            .map((linea) => JSON.parse(linea)).find((linea) => `data/bronze/${linea.archivo}` === copias[1][1]);
        expect(cambios.length).toBe(registro.cambios.total_celdas ?? registro.cambios.celdas.length);
        registro.cambios.celdas.filter(({ antes: a, despues: d }) => typeof a === 'string' && typeof d === 'string')
            .slice(0, 10).forEach(({ celda, antes: a, despues: d }) => {
                expect(cambios.find(({ clave }) => clave[1] === celda)).toMatchObject({ antes: a, despues: d });
            });
    });
});

describe('catálogo', () => {
    it('filtra por capa, fuente y palabras sin importar tildes', () => {
        const ids = filtrarTablas(lago.tablas, { capa: 'silver', fuente: 'bcch', busqueda: 'dolar observado' }).map(({ id }) => id);
        expect(ids).toEqual(['silver/bcch/dolar']);
    });

    it('sigue un dato desde la fuente hasta el sitio', () => {
        expect(relaciones(buscar('silver/bcch/dolar'), lago.tablas).origen.map(({ id }) => id)).toEqual(['bronze/bcch/dolar']);
        const destino = relaciones(buscar('silver/bcch/dolar'), lago.tablas).destino.map(({ id }) => id);
        expect(destino).toEqual(expect.arrayContaining(['gold/series/dolar', 'gold/series/dolar_var12m']));
        expect(relaciones(buscar('gold/series/dolar'), lago.tablas).destino.map(({ id }) => id)).toContain('gold/paquetes/mercados');
        expect(coincide('silver/bcch/dolar', undefined)).toBe(false);
    });
});

describe('versiones', () => {
    const repositorio = { archivos: 'https://raw', rama: 'main' };
    const indice = { dias: [['2026-12-01', 'c1'], ['2026-12-02', 'c2'], ['2026-12-05', null]], cambios: { 'data/silver/x.json': [0, 1, 2] } };

    it('la del día en curso sale de main y las pasadas, de su commit', () => {
        const tabla = { archivo: 'data/silver/x.json' };
        expect(versionesDe(tabla, indice, repositorio).map(({ fecha, url }) => [fecha, url])).toEqual([
            ['2026-12-05', 'https://raw/main/data/silver/x.json'],
            ['2026-12-02', 'https://raw/c2/data/silver/x.json'],
            ['2026-12-01', 'https://raw/c1/data/silver/x.json']
        ]);
        expect(versionesDe({ archivo: 'otro' }, indice, repositorio)).toEqual([]);
    });

    it('una versión con commit conserva su dirección fija aunque sea la más nueva', () => {
        const cerrado = { dias: indice.dias, cambios: { 'data/silver/x.json': [0, 1] } };
        expect(versionesDe({ archivo: 'data/silver/x.json' }, cerrado, repositorio)[0])
            .toEqual({ fecha: '2026-12-02', archivo: 'data/silver/x.json', ref: 'c2', url: 'https://raw/c2/data/silver/x.json' });
    });

    it('una fecha en que la tabla no existía no muestra la versión anterior', () => {
        const conRetiro = {
            dias: [['2026-12-01', 'c1'], ['2026-12-03', 'c3'], ['2026-12-05', 'c5'], ['2026-12-07', 'c7']],
            cambios: { x: [0, 2, 3] },
            retiros: { x: [1] }
        };
        const suyas = versionesDe({ archivo: 'x' }, conRetiro, repositorio);
        expect(suyas.map(({ fecha, retirada }) => [fecha, retirada])).toEqual([['2026-12-07', undefined], ['2026-12-05', undefined], ['2026-12-01', '2026-12-03']]);
        const vigente = (fecha) => suyas[posicionEn(suyas, fecha)]?.fecha;
        expect(['', '2026-11-30', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-06', '2026-12-09'].map(vigente))
            .toEqual(['2026-12-07', undefined, '2026-12-01', undefined, undefined, '2026-12-05', '2026-12-07']);
        expect(posicionEn([], '')).toBe(-1);
    });

    it('los Excel tienen un archivo por versión; de un mismo día queda el último', () => {
        const tabla = { archivo: 'b2', copias: [['2026-12-01', 'a'], ['2026-12-02', 'b'], ['2026-12-02', 'b2']] };
        expect(versionesDe(tabla, null, repositorio).map(({ archivo }) => archivo)).toEqual(['b2', 'a']);
    });

    it('gold se lee del mismo sitio', () => {
        expect(urlVigente('public/data/gold/series/inflacion.json', repositorio)).toBe('/data/gold/series/inflacion.json');
    });

    it('todas las tablas publicadas tienen al menos una versión', () => {
        expect(lago.tablas.filter((tabla) => !versionesDe(tabla, versiones, lago.repositorio).length)).toEqual([]);
    });
});

describe('filtrarFilas', () => {
    it('encuentra lo que se ve en la tabla y lo que está en el archivo', () => {
        const tabla = {
            columnas: ['fecha', 'anio', 'valor', 'nota'],
            filas: [['2026-01-01', 2026, 1015.18, true], ['2026-02-01', 2026, 3.4, false], ['2026-03-01', 2026, null, 'Dólar'], ['2026-04-01', 2027, 1000, null]],
            claves: ['fecha', 'anio']
        };
        const fechas = (filtro) => filtrarFilas(tabla, filtro).map(([fecha]) => fecha.slice(5, 7));
        expect(fechas('1.015,18')).toEqual(['01']);
        expect(fechas('1015.18')).toEqual(['01']);
        expect(fechas('3,4')).toEqual(['02']);
        expect(fechas('sí')).toEqual(['01']);
        expect(fechas('no')).toEqual(['02']);
        expect(fechas('dólar')).toEqual(['03']);
        expect(fechas('s')).toEqual(['01']);
        expect(fechas('true')).toEqual(['01']);
        expect(fechas('false')).toEqual(['02']);
        expect(fechas('null')).toEqual([]);
        expect(fechas('.')).toEqual(['01', '02', '04']);
        expect(fechas('1.000')).toEqual(['04']);
        expect(fechas('2027')).toEqual(['04']);
        expect(fechas('2.027')).toEqual([]);
        expect(fechas(' ')).toEqual(['01', '02', '03', '04']);
    });
});

describe('enlaces', () => {
    it('la URL guarda la tabla y la versión', () => {
        expect(destinoDesdeHash('#lago/silver/bcch/pib_reg_RM@2026-12-15')).toEqual({ id: 'silver/bcch/pib_reg_RM', fecha: '2026-12-15' });
        expect(destinoDesdeHash('#lago')).toEqual({ id: '', fecha: '' });
        expect(destinoDesdeHash('#mercados')).toEqual({ id: '', fecha: '' });
        expect(hashDe('silver/bcch/dolar', '2026-12-15')).toBe('#lago/silver/bcch/dolar@2026-12-15');
        expect(hashDe()).toBe('#lago');
        expect(nombreDescarga({ id: 'silver/bcch/dolar', capa: 'silver' }, '2026-12-15')).toBe('dolar_silver_2026-12-15');
    });
});

// Todo archivo publicado en el lago se puede abrir: una muestra de cada carpeta y formato.
describe('archivos reales', () => {
    const vistos = new Set();
    const muestra = lago.tablas.filter(({ archivo, id }) => {
        const grupo = id.startsWith('gold/') && id.split('/').length === 2 ? id : `${id.split('/').slice(0, 2).join('/')}.${formatoDe(archivo)}`;
        return formatoDe(archivo) !== 'xlsx' && !vistos.has(grupo) && vistos.add(grupo);
    });

    it.each(muestra.map(({ id, archivo }) => [id, archivo]))('%s se lee como tabla', (id, archivo) => {
        const tabla = tablaDesdeTexto(decodificar(fs.readFileSync(new URL(archivo, RAIZ))), formatoDe(archivo));
        expect(tabla.filas.length).toBeGreaterThan(0);
        expect(tabla.claves.length).toBeGreaterThan(0);
        expect(tabla.filas.every((fila) => fila.length === tabla.columnas.length)).toBe(true);
    });
});
