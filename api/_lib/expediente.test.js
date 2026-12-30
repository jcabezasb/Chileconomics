import { describe, expect, it, vi } from 'vitest';
import { conversar, NO_PUEDO } from './conversar';
import { crearFuente } from './datos';
import { armarExpediente, datosAnteriores } from './expediente';
import { INSTRUCCIONES } from './instrucciones';
import { periodoDe } from './periodo';
import { cifrasSinRespaldo, numerosEnDatos, sacarSinRespaldo } from './verificar';

const mensual = (desde, valores) => ({ desde, paso: '1m', valores });
const lineal = (desde, hasta, n) => Array.from({ length: n }, (_, i) => Number((desde + ((hasta - desde) * i) / (n - 1)).toFixed(4)));
const indicador = (id, nombre, unidad = '%', tipo = 'diferencia', frecuencia = 'M') => ({ id, nombre, unidad, frecuencia, tipo_variacion: tipo });
// De enero de 2018 a diciembre de 2019: la inflación va de 2 a 3 y la energía explica el alza.
const GOLD = {
    'catalogo.json': {
        series: [{ clave: 'labor_des_reg_V', tipo: 'serie', nombre: 'Tasa de desempleo, Valparaíso', unidad: '%', frecuencia: 'M', tipo_variacion: 'diferencia' },
            { clave: 'pob_total', tipo: 'serie', nombre: 'Población', unidad: 'personas', frecuencia: 'A', tipo_variacion: 'porcentual' },
            { clave: 'dolar', tipo: 'serie', nombre: 'Dólar observado', unidad: 'pesos por dólar', frecuencia: 'M', tipo_variacion: 'porcentual' }],
        indicadores: [indicador('inflacion', 'Inflación anual (IPC)'), indicador('ap_energia', 'Aporte energía', 'puntos porcentuales'),
            indicador('ap_servicios', 'Aporte servicios', 'puntos porcentuales'), indicador('balance', 'Balance fiscal', '%', 'diferencia', 'A')]
    },
    'series/inflacion.json': mensual('2018-01-01', lineal(2, 3, 24)),
    'series/ap_energia.json': mensual('2018-01-01', lineal(0.5, 2, 24)),
    'series/ap_servicios.json': mensual('2018-01-01', lineal(1.5, 1, 24)),
    'series/dolar.json': mensual('2018-01-01', lineal(600, 750, 24)),
    'series/labor_des_reg_V.json': mensual('2018-01-01', lineal(7, 8, 24)),
    'series/pob_total.json': { desde: '2017-01-01', paso: '12m', valores: [17, 18, 19, 20, 21] },
    'series/balance.json': { desde: '2018-01-01', paso: '12m', valores: [-1.5, -2.5] },
    'semaforo.json': { nota: '', items: [] },
    'biblioteca.json': { documentos: [{ id: 'ipom-2019-12', titulo: 'IPoM diciembre 2019', institucion: 'BC', fecha: '2019-12-05', enlace: 'x',
        temas: { inflacion: [{ texto: 'Subió por la energía.', paginas: [4] }] } }] },
    'expedientes.json': { indicadores: {
        inflacion: { palabras: ['inflacion', 'ipc'], tema: 'inflacion', suman: true, referencia: 'La meta es 3%.',
            partes: { ap_servicios: 'servicios', ap_energia: 'energía' }, acompanan: ['dolar'],
            anios: { 2018: { cierre: 2.5, promedio: 2.2, minimo: 2, maximo: 2.5, fecha_cierre: '2018-12-01' }, 2019: { cierre: 3, promedio: 2.8, minimo: 2.5, maximo: 3, fecha_cierre: '2019-12-01' } } },
        balance: { palabras: ['balance fiscal'], tema: 'finanzas_publicas', acompanan: ['dolar'] }
    } }
};
const fuente = crearFuente((nombre) => GOLD[nombre] ?? null);
const pregunta = (content) => [{ role: 'user', content }];
const con = (cambios, texto, hoy = '2020-01-15') => armarExpediente(pregunta(texto), crearFuente((n) => (n in cambios ? cambios[n] : GOLD[n]) ?? null), hoy);
const armar = (texto) => armarExpediente(pregunta(texto), fuente, '2020-01-15');

describe('período de una pregunta', () => {
    it.each([
        ['¿Qué pasó con la inflación entre may 2020 y ago 2022?', '2020-05-01', '2022-08-31'],
        ['entre marzo y agosto de 2022', '2022-03-01', '2022-08-31'],
        ['entre 2018 y 2019', '2018-01-01', '2019-12-31'],
        ['entre T3 2020 y T2 2022', '2020-07-01', '2022-06-31'],
        ['la inflación en 2021', '2020-12-31', '2021-12-31'],
        ['en agosto de 2022', '2021-08-01', '2022-08-31'],
        ['desde 2023', '2023-01-01', '2026-11-01'],
        ['los últimos 5 años', '2021-11-01', '2026-11-01'],
        ['en los últimos seis meses', '2026-05-01', '2026-11-01'],
        ['el segundo trimestre de 2022', '2021-04-01', '2022-06-31'],
        ['entre el primer trimestre de 2020 y el cuarto trimestre del 2021', '2020-01-01', '2021-12-31'],
        ['los últimos siete años', '2019-11-01', '2026-11-01'],
        ['las últimas dos décadas', '2006-11-01', '2026-11-01'],
        ['el último año', '2025-11-01', '2026-11-01'],
        ['este año', '2025-12-31', '2026-11-01']
    ])('%s', (texto, desde, hasta) => {
        expect(periodoDe(texto, '2026-11-01')).toEqual({ desde, hasta, explicito: true });
    });

    it('un monto no es un año', () => {
        for (const texto of ['¿Por qué el dólar no llega a 2000 pesos?', 'el dólar a $2000', 'subió 2000 millones']) {
            expect(periodoDe(texto, '2026-11-01').explicito).toBe(false);
        }
    });

    it('sin período, mira los últimos 12 meses', () => {
        expect(periodoDe('¿Por qué sube la inflación?', '2026-11-01')).toEqual({ desde: '2025-11-01', hasta: '2026-11-01', explicito: false });
    });
});

describe('expediente', () => {
    it('trae el cambio, la parte que más lo movió primero, el contexto y las razones con su cita', () => {
        const { texto, consultas, documentos } = armar('¿Qué pasó con la inflación entre ene 2018 y dic 2019?');
        expect(texto).toContain('Empezó en 2% en enero de 2018 y terminó en 3% en diciembre de 2019: cambio de +1 puntos.');
        expect(texto.indexOf('- energía: aportaba 0,5 puntos y terminó aportando 2 (+1,5)')).toBeGreaterThan(0);
        expect(texto.indexOf('- energía')).toBeLessThan(texto.indexOf('- servicios: aportaba 1,5 puntos y terminó aportando 1 (-0,5)'));
        expect(texto).toContain('Dólar observado: de 600 pesos por dólar a 750 pesos por dólar (+25%)');
        expect(texto).toContain('- 2018: cerró en 2,5; promedió 2,2 y estuvo entre 2 y 2,5');
        expect(texto).toContain('Subió por la energía. [ipom-2019-12, p. 4]');
        expect(texto).not.toMatch(/otra|undefined|NaN/);
        // La frase va solo cuando faltan informes: un modelo chico la copiaba después de citarlos.
        expect(`${INSTRUCCIONES}${texto}`).not.toContain('No tengo informes');
        expect(consultas).toEqual([{ herramienta: 'expediente', entrada: { clave: 'inflacion', desde: '2018-01-01', hasta: '2019-12-01' }, ok: true }]);
        expect(documentos).toEqual(['ipom-2019-12']);
    });

    it('sin informes de esas fechas, pide no inventar causas', () => {
        const { texto, documentos } = armar('inflación entre feb 2018 y ago 2018');
        expect(texto).toContain('No tengo informes de esa fecha');
        expect(documentos).toEqual([]);
    });

    it('un indicador anual se compara con el promedio de cada año del resto', () => {
        const { texto } = armar('balance fiscal entre 2018 y 2019');
        expect(texto).toContain('de 2018 a 2019');
        expect(texto).toMatch(/en promedio de cada año[\s\S]*Dólar observado: de 635,87/);
    });

    it('en una pregunta que sigue, usa el indicador de la anterior', () => {
        const mensajes = [...pregunta('¿Cómo va la inflación?'), { role: 'assistant', content: 'Subió.' }, ...pregunta('¿y en 2019?')];
        expect(armarExpediente(mensajes, fuente, '2020-01-15').consultas[0].entrada).toEqual({ clave: 'inflacion', desde: '2018-12-01', hasta: '2019-12-01' });
    });

    it('no arma uno si la pregunta es del futuro, de una región en el tiempo o de otra cosa', () => {
        expect(armar('inflación en 2030')).toBeNull();
        expect(armar('desempleo en Valparaíso desde 2018')).toBeNull();
        expect(armar('¿Quién ganó el partido?')).toBeNull();
    });

    it('corre de inmediato la herramienta cuando la pregunta es de regiones o del semáforo', () => {
        expect(armar('¿Qué región tiene el desempleo más alto?').consultas).toEqual([{ herramienta: 'comparar_regiones', entrada: { tema: 'desempleo' }, ok: true }]);
        expect(armar('¿Cómo está el semáforo de la economía?').consultas[0].herramienta).toBe('semaforo');
    });

    it('población con fecha, y la repregunta "desde entonces" usa la fecha anterior', () => {
        const primera = pregunta('¿Cuánta gente vivía en Chile en 2018?');
        expect(armarExpediente(primera, fuente, '2020-01-15').texto).toContain('terminó en 18 personas en 2018');
        const seguir = (texto, antes = primera) => armarExpediente([...antes, { role: 'assistant', content: 'x' }, ...pregunta(texto)], fuente, '2020-01-15');
        expect(seguir('¿y cuánto ha crecido desde entonces?').consultas[0].entrada).toEqual({ clave: 'pob_total', desde: '2018-01-01', hasta: '2020-01-01' });
        expect(seguir('¿y cuánto cambió desde entonces?', pregunta('inflación en mayo de 2018')).consultas[0].entrada)
            .toEqual({ clave: 'inflacion', desde: '2018-05-01', hasta: '2019-12-01' });
        expect(armar('¿Cuál era la población ocupada en 2018?')).toBeNull();
        expect(armar('¿Cuál es la población ocupada?')).toBeNull();
        expect(seguir('¿Y la población ocupada en 2018?')).toBeNull();
        expect(seguir('¿Y las mujeres en 2018?')).toBeNull();
        expect(seguir('¿Y cuántos trabajaban en 2018?')).toBeNull();
        const imacec = { palabras: ['imacec', 'crecimiento', 'economia'], tema: 'actividad', acompanan: [] };
        const conImacec = crearFuente((n) => (n === 'expedientes.json' ? { indicadores: { inflacion: imacec } } : GOLD[n]) ?? null);
        const trasPoblacion = (texto) => armarExpediente([...primera, ...pregunta(texto)], conImacec, '2020-01-15');
        expect(trasPoblacion('¿Y el crecimiento de las mujeres en 2018?')).toBeNull();
        expect(trasPoblacion('¿Y el imacec y las mujeres en 2018?')).not.toBeNull();
        const claves = (texto) => armarExpediente(pregunta(texto), conImacec, '2020-01-15').consultas.map((c) => c.entrada.clave);
        expect(claves('Compara la población y la economía desde 2018')).toEqual(['pob_total', 'inflacion']);
        expect(claves('¿Cuánto creció la población desde 2018?')).toEqual(['pob_total']);
        expect(seguir('¿Y en 2019?').consultas[0].entrada.clave).toBe('pob_total');
        expect(seguir('¿Y afectó al trabajo en 2018?', pregunta('inflación en mayo de 2018')).consultas[0].entrada.clave).toBe('inflacion');
        expect(armar('¿Cuánto creció la población desde 2018?').consultas.map((c) => c.entrada.clave)).toEqual(['pob_total']);
    });

    it('entiende las preguntas por la población aunque no digan "población"', () => {
        for (const texto of ['¿Cuánta gente vive en Chile?', '¿Cuántas personas hay en Chile?', '¿Cuántos habitantes tiene Chile?']) {
            expect(armar(texto).consultas[0].entrada).toEqual({ clave: 'pob_total' });
        }
        expect(armar('¿Cuánta gente vive en Valparaíso?').consultas[0].entrada).toEqual({ tema: 'poblacion' });
        expect(armar('¿Cuántas personas hay desempleadas?')).toBeNull();
    });

    it('un año "cerró" solo si ya está su último dato, aunque haya cambiado el calendario', () => {
        const anios = { 2018: GOLD['expedientes.json'].indicadores.inflacion.anios[2018], 2019: { cierre: 2.9, promedio: 2.7, minimo: 2.5, maximo: 2.9, fecha_cierre: '2019-11-01' } };
        const { texto } = con({
            'series/inflacion.json': mensual('2018-01-01', lineal(2, 2.9, 23)),
            'expedientes.json': { indicadores: { inflacion: { ...GOLD['expedientes.json'].indicadores.inflacion, anios } } }
        }, 'inflación entre 2018 y 2019', '2020-01-01');
        expect(texto).toContain('- 2018: cerró en');
        expect(texto).toContain('- 2019: subió, va en 2,9 (+0,4 puntos frente al cierre de 2018), con datos hasta noviembre de 2019: el año no está completo;');
        expect(texto).toContain('va en 2,9% en noviembre de 2019, el último dato');
    });

    it('no muestra aportes que no cubren el mismo período que el total', () => {
        const tarde = con({ 'series/ap_energia.json': mensual('2018-06-01', lineal(0.5, 2, 19)) }, 'inflación entre ene 2018 y dic 2019');
        expect(tarde.texto).toContain('El aporte de cada parte no está disponible para todo ese período.');
        expect(tarde.texto).not.toContain('aportaba');
        const falta = con({ 'series/ap_energia.json': null }, 'inflación entre ene 2018 y dic 2019');
        expect(falta.texto).not.toContain('aportaba');
    });

    it('las partes mensuales de un total trimestral dicen de qué mes son', () => {
        const catalogo = { series: [], indicadores: [...GOLD['catalogo.json'].indicadores, indicador('pib', 'PIB', '%', 'diferencia', 'T')] };
        const { texto } = con({
            'catalogo.json': catalogo, 'series/pib.json': { desde: '2018-01-01', paso: '3m', valores: [1, 2, 3, 4, 5, 6, 7, 8] },
            'expedientes.json': { indicadores: { pib: { palabras: ['pib'], tema: 'inflacion', partes: { ap_energia: 'energía' } } } }
        }, 'pib entre T1 2018 y T3 2019');
        expect(texto).toContain('son datos de un mes, marzo de 2018 y septiembre de 2019, no de todo el trimestre');
        expect(texto).toContain(`energía: de 0,63 puntos porcentuales a 1,8 puntos porcentuales`);
    });

    it('en enero, "este año" no es el año pasado', () => {
        expect(armar('inflación este año')).toBeNull();
    });

    it('si gold viene malo, el chat sigue sin expediente', () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const rota = crearFuente((nombre) => (nombre === 'expedientes.json' ? { indicadores: { inflacion: {} } } : GOLD[nombre] ?? null));
        expect(armarExpediente(pregunta('inflación'), rota, '2020-01-15')).toBeNull();
        vi.restoreAllMocks();
    });
});

describe('revisión de cifras', () => {
    const datos = numerosEnDatos(['{"valor":11.6011,"fecha":"2026-10-01"}', 'de 615,22 a 1.035,9 pesos', 'monto 36520123', 'de 4% a 4,5%']);
    const malas = (texto) => cifrasSinRespaldo(texto, datos).map((c) => c.crudo);

    it('acepta las cifras de los datos, redondeadas o en millones, los años y las diferencias entre dos de ellas', () => {
        expect(malas('Ñuble tiene **11,6%** (dato de octubre de 2026) [ipom-2026-12, p. 48].')).toEqual([]);
        expect(malas('Fue 12% y el dólar llegó a 1.036 pesos; son $36,5 millones.')).toEqual([]);
        expect(malas('Pasó de 4% a 4,5%: 0,5 puntos más, un alza de 12,5%.')).toEqual([]);
        expect(malas('Entre las 16 regiones, en 12 meses, desde 2018-2019.')).toEqual([]);
    });

    it('detecta una cifra que no está en los datos', () => {
        expect(malas('La región con más desempleo es Aysén, con **12,3 %**.')).toEqual(['12,3']);
        expect(malas('Chile tiene 19.537.000 habitantes.')).toEqual(['19.537.000']);
        expect(malas('El mes 10%')).toEqual(['10']); // el 10 de una fecha no cuenta como dato
    });

    it('lee la unidad aunque la negrita la separe del número', () => {
        expect(malas('La inflación es **9**%.')).toEqual(['9']);
    });

    it('una frase se va con su cita, sin dejar pedazos', () => {
        expect(sacarSinRespaldo('Es 9,9% [ipom-2026-12, p. 4]. El dólar vale 1.035,9 pesos [x, p. 2].', datos)).toBe('El dólar vale 1.035,9 pesos [x, p. 2].');
        expect(sacarSinRespaldo('Es 9,9%. [ipom-2026-12, p. 4] El dólar vale 1.035,9 pesos.', datos)).toBe('El dólar vale 1.035,9 pesos.');
    });

    it('revisa lo que va entre corchetes, salvo citas y marcas de gráfico', () => {
        expect(cifrasSinRespaldo('Fue alta [12,3%].', datos).map((c) => c.crudo)).toEqual(['12,3']);
        expect(cifrasSinRespaldo('Subió [ipom-2019-12, p. 140]. [grafico: inflacion]', datos)).toEqual([]);
    });

    it('una cifra con el signo contrario al dato no tiene respaldo', () => {
        const conSigno = numerosEnDatos(['{"cambio":-5.2}', 'subió (+37,1%)', 'de 2018-01-01 a 2019-2020']);
        const mal = (texto) => cifrasSinRespaldo(texto, conSigno).map((c) => c.crudo);
        expect(mal('Cambió -5,2%. Cayó 5,2%. Una caída de 5,2%. Cambió −5,2% y luego +37,1%; subió 37,1%.')).toEqual([]);
        expect(mal('Pasó de -5,2% a 37,1%: 42,3 puntos más.')).toEqual([]);
        expect(mal('Cambió +5,2%.')).toEqual(['+5,2']);
        expect(mal('Cambió -37,1%.')).toEqual(['-37,1']);
        expect(mal('El dólar subió un **5,2%**.')).toEqual(['5,2']);
        expect(mal('Hubo un aumento de 5,2%.')).toEqual(['5,2']);
        expect(sacarSinRespaldo('Subió 37,1%. Después cambió +5,2%.', conSigno)).toBe('Subió 37,1%.');
    });

    describe('dirección de un cambio', () => {
        const mal = (texto, ...textos) => cifrasSinRespaldo(texto, numerosEnDatos(textos)).map((c) => c.crudo);

        it.each(['cayó 5,2%', 'bajó un 5,2%', 'una caída de 5,2%', 'disminuyó en 5,2%', 'retrocedió cerca de 5,2%'])('"%s" no vale si el dato subió', (frase) => {
            expect(mal(`El PIB ${frase}.`, '{"cambio":5.2}')).toEqual(['5,2']);
            expect(mal(`El PIB ${frase}.`, '{"cambio":-5.2}')).toEqual([]);
        });

        it.each(['aumentó en 3,1%', 'creció cerca de un 3,1%', 'repuntó 3,1%', 'subió casi 3,1%'])('"%s" no vale si el dato bajó', (frase) => {
            expect(mal(`El PIB ${frase}.`, '{"cambio":-3.1}')).toEqual(['3,1']);
            expect(mal(`El PIB ${frase}.`, '{"cambio":3.1}')).toEqual([]);
        });

        it.each([
            ['Cayó a 4,8%.', '4.8'], ['Bajó de 5,2% a 4,8%.', '5.2 4.8'], ['Una baja de 5,2% a 4,8%.', '5.2 4.8'],
            ['El déficit subió 0,5 puntos.', '-0.5'], ['El peso cayó 5,2%.', '5.2'], ['La caída del crecimiento fue de 1,2 puntos.', '-1.2'],
            ['El consumo cayó 0,3%.', 'El consumo privado cayó 0,3% en el tercer trimestre.'], ['La minería bajó 14,7%.', 'La producción se redujo 14,7%; subió el resto.'],
            ['Bajó la energía, y los alimentos subieron 5,2%.', '5.2']
        ])('no saca una cifra correcta: %s', (frase, dato) => {
            expect(mal(frase, dato)).toEqual([]);
        });

        it('revisa también "por ciento"', () => {
            expect(mal('Fue 9 por ciento.', '4.8')).toEqual(['9']);
            expect(mal('Fue 4,8 por ciento.', '4.8')).toEqual([]);
        });
    });

    it('saca solo la frase con la cifra mala, y vuelve a revisar lo que queda', () => {
        expect(sacarSinRespaldo('El PIB cayó 5,2%. La inversión subió 5,2%.', numerosEnDatos(['-5.2']))).toBe('El PIB cayó 5,2%.');
        // "0,5 puntos" se apoyaba en la frase que se va: también se saca.
        expect(sacarSinRespaldo('Pasó de 4% a 4,5% y a 9,9%. El alza fue de 0,5 puntos. Hoy es 11,6%.', datos)).toBe('Hoy es 11,6%.');
    });

    it('una diferencia válida no se pierde al sacar otra frase de la línea', () => {
        expect(sacarSinRespaldo('El IPC pasó de 4% a **4,5%.** El aumento fue 0,5 puntos. La energía subió 9,9%.', datos))
            .toBe('El IPC pasó de 4% a **4,5%.** El aumento fue 0,5 puntos.');
    });

    it('saca el punto o la frase con la cifra, sin tocar el resto', () => {
        expect(sacarSinRespaldo('Es 4,5%. Antes fue 9,9%. Subió.\n- Energía: 77,7%\n- Dólar: 1.035,9 pesos', datos))
            .toBe('Es 4,5%. Subió.\n- Dólar: 1.035,9 pesos');
    });
});

describe('conversar con expediente y revisión', () => {
    const texto = (content) => ({ model: 'm', choices: [{ finish_reason: 'stop', message: { content } }] });
    const expediente = armar('¿Qué pasó con la inflación entre ene 2018 y dic 2019?');
    const base = { fuente, mensajes: pregunta('¿Qué pasó con la inflación?'), hoy: '2020-01-15', expediente };

    it('responde en una sola llamada, con el gráfico del período y los documentos leídos', async () => {
        const llamar = vi.fn().mockResolvedValue(texto('Subió a **3%**: la energía aportó 1,5 puntos [ipom-2019-12, p. 4].'));
        const avisos = [];
        const r = await conversar({ ...base, llamar, avisar: (e) => avisos.push(e.texto) });
        expect(llamar).toHaveBeenCalledTimes(1);
        expect(llamar.mock.calls[0][0].messages[0].content).toContain('# Expediente de esta pregunta');
        expect(r.graficos[0]).toMatchObject({ clave: 'inflacion' });
        expect(r.graficos[0].puntos).toHaveLength(24);
        expect(r.documentos.map((d) => d.id)).toEqual(['ipom-2019-12']);
        expect(avisos).toEqual(['Leyendo tu pregunta', 'Reuniendo los datos: Inflación anual (IPC)', 'Escribiendo la respuesta']);
    });

    it('si hay una cifra inventada pide corregirla, y si insiste la saca', async () => {
        const revision = {};
        const llamar = vi.fn().mockResolvedValueOnce(texto('Subió a 3%.\n- Aysén: 12,3%')).mockResolvedValueOnce(texto('Subió a 3%.'));
        expect((await conversar({ ...base, llamar, revision })).respuesta).toBe('Subió a 3%.');
        expect(llamar.mock.calls[1][0].messages.at(-1).content).toContain('12,3');
        expect(revision).toEqual({ sin_respaldo: ['12,3'], sacadas: [] });

        const terco = vi.fn().mockResolvedValue(texto('Subió a 3%.\n- Aysén: 12,3%'));
        expect((await conversar({ ...base, llamar: terco })).respuesta).toBe('Subió a 3%.');
        expect(terco).toHaveBeenCalledTimes(2);

        const caido = vi.fn().mockResolvedValueOnce(texto('Subió a 3%.\n- Aysén: 12,3%')).mockRejectedValueOnce(new Error('caído'));
        expect((await conversar({ ...base, llamar: caido })).respuesta).toBe('Subió a 3%.');
    });

    it('una cifra que solo aparece en la pregunta no es un dato', async () => {
        const revision = {};
        const llamar = vi.fn().mockResolvedValueOnce(texto('Sí, fue 12,3%.')).mockResolvedValueOnce(texto('No: subió a 3%.'));
        const r = await conversar({ ...base, mensajes: pregunta('¿La inflación fue 12,3%?'), llamar, revision });
        expect(revision.sin_respaldo).toEqual(['12,3']);
        expect(r.respuesta).toBe('No: subió a 3%.');
    });

    it('el historial no respalda cifras; los datos de las preguntas anteriores, sí', async () => {
        const mensajes = [...pregunta('inflación entre 2018 y 2019'), { role: 'assistant', content: 'Fue 12,3%; la energía aportó 1,5 puntos.' }, ...pregunta('¿y eso es mucho?')];
        const datosPrevios = datosAnteriores(mensajes, fuente, '2020-01-15');
        expect(datosPrevios).toHaveLength(1);
        const responder = (contenido) => conversar({ ...base, expediente: null, mensajes, datosPrevios, llamar: vi.fn().mockResolvedValue(texto(contenido)) });
        expect((await responder('La energía aportó 1,5 puntos. Fue 12,3%.')).respuesta).toBe('La energía aportó 1,5 puntos.');
        expect(datosAnteriores(pregunta('inflación'), fuente, '2020-01-15')).toEqual([]);
    });

    const pide = (nombre, entrada) => ({ model: 'm', choices: [{ finish_reason: 'tool_calls', message: { content: null, tool_calls: [{ id: 'a', type: 'function', function: { name: nombre, arguments: JSON.stringify(entrada) } }] } }] });

    it('el error de una herramienta no respalda la cifra que repite', async () => {
        const llamar = vi.fn().mockResolvedValueOnce(pide('serie', { clave: '12,3' })).mockResolvedValue(texto('Subió a 3%.\n- Aysén: 12,3%'));
        expect((await conversar({ ...base, llamar })).respuesta).toBe('Subió a 3%.');
        expect(llamar.mock.calls[1][0].messages.find((m) => m.role === 'tool').content).toContain('12,3');
    });

    it('al corregir puede consultar el dato que falta, y la cifra correcta queda', async () => {
        const mensajes = [...pregunta('¿Cuánta gente vivía en Chile en 2018?'), { role: 'assistant', content: 'Vivían 18,7 millones.' }, ...pregunta('¿y en qué región?')];
        const conPoblacion = crearFuente((n) => (n === 'series/pob_total.json' ? { desde: '2018-01-01', paso: '12m', valores: [18.7, 19.1] } : GOLD[n]) ?? null);
        const llamar = vi.fn().mockResolvedValueOnce(texto('De los 18,7 millones, no tengo el detalle.'))
            .mockResolvedValueOnce(pide('buscar_datos', { texto: 'población' }))
            .mockResolvedValueOnce(pide('serie', { clave: 'pob_total', desde: '2018', hasta: '2019' }))
            .mockResolvedValueOnce(texto('De los 18,7 millones, no tengo el detalle.'));
        const r = await conversar({ ...base, fuente: conPoblacion, expediente: null, mensajes, llamar });
        expect(r.respuesta).toBe('De los 18,7 millones, no tengo el detalle.');
        expect(llamar.mock.calls.map(([c]) => c.tool_choice)).toEqual(['auto', 'auto', 'auto', 'none']);
    });

    it('si el proveedor filtra la corrección, avisa que no puede responder', async () => {
        const filtrada = { model: 'm', choices: [{ finish_reason: 'content_filter', message: { content: 'algo' } }] };
        const llamar = vi.fn().mockResolvedValueOnce(texto('Subió a 12,3%.')).mockResolvedValueOnce(filtrada);
        expect((await conversar({ ...base, llamar })).respuesta).toBe(NO_PUEDO);
    });

    it('en un período largo reparte los informes entre el primero y el último; en uno corto usa los más nuevos', () => {
        const informe = (fecha) => ({ id: `ipom-${fecha.slice(0, 7)}`, titulo: `IPoM ${fecha}`, institucion: 'BC', fecha, enlace: 'x',
            temas: { inflacion: [{ texto: `Razón de ${fecha}.`, paginas: [4] }] } });
        const documentos = ['2014-06', '2015-06', '2016-06', '2017-06', '2018-03', '2018-06', '2018-09', '2019-03', '2019-12'].map((mes) => informe(`${mes}-05`));
        const cambios = { 'biblioteca.json': { documentos }, 'series/inflacion.json': mensual('2014-01-01', lineal(2, 5, 72)) };
        expect(con(cambios, '¿Por qué subió la inflación entre 2014 y 2019?').documentos)
            .toEqual(['ipom-2019-12', 'ipom-2018-06', 'ipom-2017-06', 'ipom-2015-06', 'ipom-2014-06']);
        expect(con(cambios, '¿Por qué subió la inflación entre 2018 y 2019?').documentos)
            .toEqual(['ipom-2019-12', 'ipom-2019-03', 'ipom-2018-09']);
    });
});
