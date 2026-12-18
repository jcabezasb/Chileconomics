import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { formatearCambio, formatearPeriodo, formatearValor, prepararHistoria, prepararSemaforo } from './semaforoView';

const ITEM = {
    id: 'inflacion', nombre: 'Inflación', color: 'amarillo', valor: 4.83, unidad: '%', fecha: '2026-11-01',
    frecuencia: 'M', maximo_dias: 120, resumen: 'último dato', medida: 'Inflación anual (IPC)', ficha: 'ipc',
    regla: 'Verde: entre 2% y 4%. Amarillo: entre 1% y 2%, o entre 4% y 5%. Rojo: menos de 1%, o más de 5%.',
    rangos: { verde: 'entre 2% y 4%', amarillo: 'entre 1% y 2%, o entre 4% y 5%', rojo: 'menos de 1%, o más de 5%' },
    fundamento: 'Meta de 3%.'
};

describe('formatearValor', () => {
    it('usa el formato chileno y la unidad del indicador', () => {
        expect(formatearValor(4.83, '%')).toBe('4,8%');
        expect(formatearValor(-2.8, '%')).toBe('-2,8%');
        expect(formatearValor(1.53, 'puntos porcentuales')).toBe('+1,5 pp');
        expect(formatearValor(-0.4, 'puntos porcentuales')).toBe('-0,4 pp');
    });

    it('usa los decimales que pide gold para no contradecir el color', () => {
        expect(formatearValor(4.03, '%', 2)).toBe('4,03%');
        expect(formatearValor(4.004, '%', 3)).toBe('4,004%');
        expect(formatearValor(0.304, 'puntos porcentuales', 3)).toBe('+0,304 pp');
        expect(formatearValor(4.03, '%', null)).toBe('4,0%');
    });

    it('la tarjeta y la historia muestran esos decimales', () => {
        const item = { ...ITEM, valor: 4.03, decimales: 2,
            historia: [{ fecha: '2026-10-01', valor: 3.97, color: 'verde' }, { fecha: '2026-11-01', valor: 4.03, color: 'amarillo', decimales: 2 }] };
        const [preparado] = prepararSemaforo({ items: [item] }, new Date(2026, 11, 16)).items;
        expect(preparado.valor).toBe('4,03%');
        expect(preparado.historia.puntos.map((p) => p.valor)).toEqual(['4,0%', '4,03%']);
    });

    it('sin valor no inventa uno', () => {
        expect(formatearValor(null, '%')).toBeNull();
        expect(formatearValor(Number.NaN, '%')).toBeNull();
    });
});

describe('formatearPeriodo', () => {
    it('muestra la fecha según la frecuencia del dato', () => {
        expect(formatearPeriodo('2026-12-16', 'D')).toBe('16 dic 2026');
        expect(formatearPeriodo('2026-11-01', 'M')).toBe('nov 2026');
        expect(formatearPeriodo('2026-07-01', 'T')).toBe('T3 2026');
        expect(formatearPeriodo('2025-01-01', 'A')).toBe('2025');
        expect(formatearPeriodo(null, 'M')).toBe('');
    });
});

describe('prepararSemaforo', () => {
    it('cada color trae su rango con números, en orden, y marca el de hoy', () => {
        const { items } = prepararSemaforo({ items: [ITEM] }, new Date(2026, 11, 16));
        expect(items[0].rangos).toEqual([
            { color: 'verde', estado: 'Bien', texto: 'entre 2% y 4%', actual: false },
            { color: 'amarillo', estado: 'En observación', texto: 'entre 1% y 2%, o entre 4% y 5%', actual: true },
            { color: 'rojo', estado: 'Mal', texto: 'menos de 1%, o más de 5%', actual: false }
        ]);
    });

    it('sin los tres rangos no muestra una regla a medias', () => {
        const incompleto = { ...ITEM, rangos: { verde: 'entre 2% y 4%' } };
        expect(prepararSemaforo({ items: [incompleto] }).items[0].rangos).toBeNull();
        expect(prepararSemaforo({ items: [{ ...ITEM, rangos: undefined }] }).items[0].rangos).toBeNull();
    });

    it('arma lo que se muestra de cada criterio', () => {
        const { items, nota } = prepararSemaforo({ nota: 'Propuesta', items: [ITEM] }, new Date(2026, 11, 16));
        expect(nota).toBe('Propuesta');
        expect(items[0]).toMatchObject({
            id: 'inflacion', nombre: 'Inflación', color: 'amarillo', estado: 'En observación', valor: '4,8%',
            periodo: 'nov 2026', medida: 'Inflación anual (IPC)', atrasado: false, enlace: '/datos#ipc'
        });
    });

    it('sin dato muestra "Sin datos", nunca un color', () => {
        const { items } = prepararSemaforo({ items: [{ ...ITEM, color: 'sin_datos', valor: null, fecha: null }] });
        expect(items[0]).toMatchObject({ color: 'sin_datos', estado: 'Sin datos', valor: null, periodo: '' });
    });

    it('un color desconocido o un dato que no es número cuentan como sin datos', () => {
        expect(prepararSemaforo({ items: [{ ...ITEM, color: 'morado' }] }).items[0].color).toBe('sin_datos');
        expect(prepararSemaforo({ items: [{ ...ITEM, valor: 'x' }] }).items[0].color).toBe('sin_datos');
    });

    it('no enlaza a una ficha que el sitio no tiene', () => {
        expect(prepararSemaforo({ items: [{ ...ITEM, ficha: 'inventada' }] }).items[0].enlace).toBeNull();
        expect(prepararSemaforo({ items: [{ ...ITEM, ficha: 'fiscal' }] }).items[0].enlace).toBe('/datos#fiscal');
    });

    // El plazo viene de gold y se compara con la fecha de hoy, así el aviso no depende de que la
    // sincronización haya vuelto a armar gold.
    it('marca el dato atrasado cuando pasa el plazo', () => {
        const hoy = new Date(2026, 11, 16);
        const conFecha = (fecha) => prepararSemaforo({ items: [{ ...ITEM, fecha }] }, hoy).items[0].atrasado;
        expect(conFecha('2026-11-01')).toBe(false);
        expect(conFecha('2026-08-18')).toBe(false); // 120 días justos
        expect(conFecha('2026-08-17')).toBe(true);
        expect(prepararSemaforo({ items: [{ ...ITEM, fecha: '2020-01-01', maximo_dias: null }] }, hoy).items[0].atrasado)
            .toBe(false);
    });

    it('un archivo mal formado no se muestra', () => {
        expect(prepararSemaforo(null)).toBeNull();
        expect(prepararSemaforo({ items: 'x' })).toBeNull();
        expect(prepararSemaforo({ items: [{ nombre: 'sin id' }] })).toBeNull();
    });

    // Contrato con python/semaforo.py: el archivo publicado se puede mostrar completo.
    it('el semaforo.json de gold trae color, valor y ficha en cada criterio', () => {
        const ruta = new URL('../../../public/data/gold/semaforo.json', import.meta.url);
        const semaforo = prepararSemaforo(JSON.parse(fs.readFileSync(ruta, 'utf8')));
        expect(semaforo.items.length).toBeGreaterThan(0);
        for (const item of semaforo.items) {
            expect(item.enlace, item.id).toMatch(/^\/datos#/);
            expect(item.periodo, item.id).not.toBe('');
        }
    });
});

describe('historia', () => {
    const HISTORIA = [
        { fecha: '2026-01-01', valor: 3.0, color: 'verde' },
        { fecha: '2026-02-01', valor: 3.5, color: 'verde' },
        { fecha: '2026-03-01', valor: 4.5, color: 'amarillo' },
        { fecha: '2026-04-01', valor: 6.1, color: 'rojo' }
    ];

    it('dice desde cuándo tiene su color y cuál tenía antes', () => {
        expect(formatearCambio({ desde: '2026-08-01', anterior: 'amarillo' }, 'rojo', 'M')).toBe('Rojo desde ago 2026 · antes amarillo');
        expect(formatearCambio({ desde: '2016-12-01', anterior: null }, 'verde', 'M')).toBe('Verde desde al menos dic 2016');
        expect(formatearCambio({ desde: '2023-01-01', anterior: 'verde' }, 'amarillo', 'A')).toBe('Amarillo desde 2023 · antes verde');
        // La serie diaria tiene historia mensual.
        expect(formatearCambio({ desde: '2026-11-01', anterior: 'verde' }, 'amarillo', 'D')).toBe('Amarillo desde nov 2026 · antes verde');
        expect(formatearCambio(null, 'rojo', 'M')).toBe('');
        expect(formatearCambio({ desde: '2026-01-01', anterior: null }, 'sin_datos', 'M')).toBe('');
    });

    it('ubica cada mes en la franja y agrupa los tramos del mismo color', () => {
        const historia = prepararHistoria(HISTORIA, 'M', '%');
        expect(historia.meses).toBe(4);
        expect(historia.puntos[2]).toEqual({
            fecha: '2026-03-01', periodo: 'mar 2026', valor: '4,5%', color: 'amarillo', estado: 'En observación', inicio: 2, largo: 1
        });
        expect(historia.tramos.map(({ color, inicio, largo, desde, hasta }) => [color, inicio, largo, desde, hasta])).toEqual([
            ['verde', 0, 2, 'ene 2026', 'feb 2026'],
            ['amarillo', 2, 1, 'mar 2026', 'mar 2026'],
            ['rojo', 3, 1, 'abr 2026', 'abr 2026']
        ]);
    });

    it('un año ocupa 12 meses y un hueco corta el tramo', () => {
        const anual = prepararHistoria([
            { fecha: '2023-01-01', valor: -2, color: 'amarillo' },
            { fecha: '2024-01-01', valor: -2.5, color: 'amarillo' }
        ], 'A', '%');
        expect(anual.meses).toBe(24);
        expect(anual.tramos).toHaveLength(1);
        expect(anual.tramos[0]).toMatchObject({ inicio: 0, largo: 24, desde: '2023', hasta: '2024' });

        const conHueco = prepararHistoria([HISTORIA[0], { ...HISTORIA[1], fecha: '2026-03-01' }], 'M', '%');
        expect(conHueco.meses).toBe(3);
        expect(conHueco.tramos.map((t) => [t.inicio, t.largo])).toEqual([[0, 1], [2, 1]]);
    });

    it('marca los años en la franja', () => {
        const historia = prepararHistoria([
            { fecha: '2025-11-01', valor: 3, color: 'verde' },
            { fecha: '2025-12-01', valor: 3, color: 'verde' },
            { fecha: '2026-01-01', valor: 3, color: 'verde' }
        ], 'M', '%');
        expect(historia.anios).toEqual([{ anio: 2026, inicio: 2 }]);
    });

    it('descarta puntos mal formados y sin historia devuelve null', () => {
        expect(prepararHistoria([{ fecha: 'x', valor: 1, color: 'verde' }, { fecha: '2026-01-01', valor: 1, color: 'morado' }], 'M', '%')).toBeNull();
        expect(prepararHistoria(undefined, 'M', '%')).toBeNull();
    });

    it('prepararSemaforo incluye el cambio y la historia de cada criterio', () => {
        const { items } = prepararSemaforo({ items: [{ ...ITEM, cambio: { desde: '2026-08-01', anterior: 'verde' }, historia: HISTORIA }] },
            new Date(2026, 11, 16));
        expect(items[0].cambio).toBe('Amarillo desde ago 2026 · antes verde');
        expect(items[0].historia.puntos).toHaveLength(4);
    });
});
