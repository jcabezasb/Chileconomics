import { describe, expect, it } from 'vitest';
import { armarRevision, clavesDeLaSemana, datosConsultados, limpiarPregunta, rangoEnPalabras, semanaAnterior, tituloDeLaSemana } from './resumen';

const DIAS = semanaAnterior(new Date('2026-12-23T10:00:00Z'));

const entrada = (resultado, extra = {}) => ({
    id: Math.random().toString(16), fecha: '2026-12-20T15:00:00.000Z', entorno: 'production', resultado,
    pregunta: '¿Cómo va la inflación?', historial: [], respuesta: null, duracion_ms: 20000, modelo: 'gemma:free',
    consultas: [{ herramienta: 'ultimo_dato', entrada: { clave: 'ipc' }, ok: true }], error: null, ...extra
});

describe('revisión del chat: la semana', () => {
    it('un miércoles revisa de miércoles a martes', () => {
        expect(DIAS).toEqual(['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22']);
        expect(clavesDeLaSemana(DIAS)).toHaveLength(14);
        expect(clavesDeLaSemana(DIAS).slice(0, 2)).toEqual(['chat:registro:2026-12-16', 'chat:registro:rechazadas:2026-12-16']);
    });

    it('nombra la semana en palabras, también entre meses y años', () => {
        expect(tituloDeLaSemana(DIAS)).toBe('Revisión del chat: semana del 16 al 22 de diciembre de 2026');
        expect(rangoEnPalabras('2027-01-27', '2027-02-02')).toBe('27 de enero al 2 de febrero de 2027');
        expect(rangoEnPalabras('2026-12-30', '2027-01-05')).toBe('30 de diciembre de 2026 al 5 de enero de 2027');
    });
});

describe('revisión del chat: datos personales', () => {
    it('quita correos, RUT y teléfonos, y acorta', () => {
        expect(limpiarPregunta('soy ana@correo.cl, RUT 12.345.678-9, fono +56 9 8765 4321')).toBe('soy [correo], RUT [RUT], fono [número]');
        expect(limpiarPregunta('rut 12345678-K')).toBe('rut [RUT]');
        expect(limpiarPregunta('¿El dólar subió 3% en 2025?')).toBe('¿El dólar subió 3% en 2025?');
        expect(limpiarPregunta('inflación 2010-2020 y el 2024-01-15')).toBe('inflación 2010-2020 y el 2024-01-15');
        expect(limpiarPregunta('a'.repeat(300))).toHaveLength(201);
    });
});

describe('revisión del chat: el issue', () => {
    it('sin conversaciones lo dice', () => {
        const { titulo, cuerpo } = armarRevision({ entradas: [entrada('respondio', { entorno: 'preview' })], dias: DIAS, conPreguntas: false });
        expect(titulo).toContain('16 al 22 de diciembre');
        expect(cuerpo).toContain('No hubo conversaciones esta semana');
        expect(cuerpo).toContain('1 preguntas en vistas previas');
    });

    it('si no pudo leer el registro, dice por qué', () => {
        const { cuerpo } = armarRevision({ entradas: [], dias: DIAS, conPreguntas: false, error: 'falta el secreto' });
        expect(cuerpo).toContain('No se pudo leer el registro:** falta el secreto');
    });

    it('cuenta la tasa de éxito y agrupa las fallas por causa', () => {
        const entradas = [
            entrada('respondio', { duracion_ms: 10000 }),
            entrada('respondio', { duracion_ms: 30000 }),
            entrada('respondio', { duracion_ms: 20000, consultas: [{ herramienta: 'serie', entrada: {}, ok: false }] }),
            entrada('tiempo_agotado', { duracion_ms: 280000, error: { tipo: 'TimeoutError', mensaje: 'tardó' }, pregunta: 'escríbeme a ana@correo.cl' }),
            entrada('detenida'),
            entrada('cupo_agotado', { modelo: null, consultas: [] })
        ];
        const { cuerpo } = armarRevision({ entradas, dias: DIAS, conPreguntas: true });
        expect(cuerpo).toContain('**Preguntas:** 6');
        // 3 respondidas de 4 (no cuentan la detenida ni la rechazada por el tope).
        expect(cuerpo).toContain('**Tasa de éxito:** 75% (3 respondidas de 4');
        expect(cuerpo).toContain('mediana 20,0 s, 9 de cada 10 en menos de 30,0 s, máximo 30,0 s');
        expect(cuerpo).toContain('con error 1');
        expect(cuerpo).toContain('### Se acabó el tiempo (1)');
        expect(cuerpo).toContain('`TimeoutError: tardó` (1)');
        expect(cuerpo).toContain('`escríbeme a [correo]`');
        expect(cuerpo).toContain('| gemma:free | 5 |');
    });

    it('dice cuántas llamadas hizo cada pregunta, cómo respondió cada modelo y cuántas cifras se corrigieron', () => {
        const entradas = [
            entrada('respondio', { intentos: [{ modelo: 'a:free', ms: 200, estado: '429' }, { modelo: 'b:free', ms: 3000, estado: 'ok' }] }),
            entrada('respondio', { intentos: [{ modelo: 'a:free', ms: 1000, estado: 'ok' }], revision: { sin_respaldo: ['12,3'], sacadas: [] } }),
            entrada('detenida', { revision: { sin_respaldo: ['9,9'], sacadas: [] } })
        ];
        const { cuerpo } = armarRevision({ entradas, dias: DIAS, conPreguntas: false });
        expect(cuerpo).toContain('**Llamadas a modelos:** 1,5 por pregunta');
        expect(cuerpo).toContain('| a:free | 2 | 1 | 1 | 1,0 s |');
        expect(cuerpo).toContain('**Revisión de cifras:** en 1 preguntas');
    });

    it('cuenta en cuántas preguntas se consultó cada dato, sin búsquedas ni errores', () => {
        const con = (...consultas) => entrada('respondio', { consultas: consultas.map(([herramienta, clave, ok = true]) => ({ herramienta, entrada: clave ? { clave } : {}, ok })) });
        const entradas = [
            con(['buscar_datos'], ['serie', 'ipc'], ['variacion', 'ipc']),
            con(['ultimo_dato', 'ipc'], ['finanzas_publicas']),
            con(['serie', 'no_existe', false])
        ];
        expect(datosConsultados(entradas)).toEqual([['ipc', 2], ['finanzas_publicas', 1]]);
        expect(armarRevision({ entradas, dias: DIAS }).cuerpo).toContain('| `ipc` | 2 |');
    });

    it('las menciones y los enlaces de una pregunta no quedan activos', () => {
        const fallida = [entrada('error', { pregunta: 'hola @alguien ` ![x](https://ejemplo.cl/a.png)' })];
        expect(armarRevision({ entradas: fallida, dias: DIAS }).cuerpo).toContain("`hola @alguien ' ![x](https://ejemplo.cl/a.png)`");
    });

    it('muestra las preguntas por defecto y se pueden ocultar', () => {
        const fallida = [entrada('error', { pregunta: '¿Cómo va el IPC?' })];
        expect(armarRevision({ entradas: fallida, dias: DIAS }).cuerpo).toContain('`¿Cómo va el IPC?`');
        expect(armarRevision({ entradas: fallida, dias: DIAS, conPreguntas: false }).cuerpo).not.toContain('IPC');
    });
});
