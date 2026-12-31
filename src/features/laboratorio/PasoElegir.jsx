import { useMemo, useState } from 'react';
import Plot from '../../shared/charts/Plot';
import { LineMark, Tip } from '../../shared/charts/marks';
import { niceTicks, periodTicks, tickDecimals } from '../../shared/charts/scales';
import { Segmented } from '../../shared/components/controls';
import { MONTHS_SHORT } from '../../shared/utils/dates';
import { formatNumber } from '../../shared/utils/format';
import Correlograma from './Correlograma';
import { LECCIONES } from './lecciones';
import { candidato, comparacion, fueraDeBanda, textoP } from './laboratorioView';

const MESES_DE_HISTORIA = 36;
const NIVELES = ['95', '68'];
const mesYAnio = (date) => `${MONTHS_SHORT[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;
const porcentaje = (valor) => `${formatNumber(valor, 2)}%`;

// Los últimos meses y el pronóstico con sus bandas. La primera fila del pronóstico es el último dato: así la línea sigue.
const Pronostico = ({ historia, pronostico }) => {
    const { filas, yTicks } = useMemo(() => {
        const pasado = historia.slice(-MESES_DE_HISTORIA);
        const todas = [...pasado, ...pronostico];
        return { filas: todas, yTicks: niceTicks(todas.flatMap(({ value, bandas }) => [value, ...(bandas ? bandas['95'] : [])]), { count: 4, zero: false }) };
    }, [historia, pronostico]);
    const ultimo = filas.length - pronostico.length - 1;
    const futuro = filas.slice(ultimo);
    return (
        <div className="lab-grafico">
            <Plot
                label="Inflación anual de los últimos tres años y su pronóstico. Usa las flechas izquierda y derecha para recorrerlo."
                xDomain={[0, filas.length - 1]}
                xTicks={periodTicks(filas, (date) => date.slice(0, 4), (date) => date.slice(0, 4))}
                yTicks={yTicks}
                formatY={(valor) => `${formatNumber(valor, tickDecimals(yTicks))}%`}
                targets={filas.map((_, x) => ({ x }))}
                dots={(i) => [{ y: filas[i].value, color: 'var(--accent)' }]}
                tooltip={(i) => (
                    <Tip
                        title={mesYAnio(filas[i].date)}
                        rows={[
                            { label: filas[i].bandas ? 'Pronóstico' : 'Dato', value: porcentaje(filas[i].value) },
                            ...(filas[i].bandas ? [...NIVELES].reverse().map((nivel) => ({
                                label: `Banda de ${nivel}%`, value: filas[i].bandas[nivel].map((valor) => formatNumber(valor, 1)).join(' a ')
                            })) : [])
                        ]}
                    />
                )}
            >
                {({ x, y }) => (
                    <>
                        {NIVELES.map((nivel) => {
                            const borde = (lado) => futuro.map(({ value, bandas }, i) => `${x(ultimo + i)},${y(bandas ? bandas[nivel][lado] : value)}`);
                            return <polygon key={nivel} className="lab-abanico" points={[...borde(1), ...borde(0).reverse()].join(' ')} />;
                        })}
                        <g stroke="var(--text-primary)"><LineMark points={filas.slice(0, ultimo + 1).map(({ value }, i) => [x(i), y(value)])} /></g>
                        <g stroke="var(--accent)" className="lab-futuro"><LineMark points={futuro.map(({ value }, i) => [x(ultimo + i), y(value)])} /></g>
                    </>
                )}
            </Plot>
        </div>
    );
};

const Resultado = ({ datos, modelo }) => {
    const [p, , q] = modelo.orden;
    const lugar = comparacion(datos, p, q);
    const { p_valor: valorP, pasa, rezagos } = modelo.ljung_box;
    const proximo = modelo.pronostico[0];
    return (
        <>
            <dl className="lab-cifras">
                <div><dt>Pronóstico, {mesYAnio(proximo.date)}</dt><dd>{porcentaje(proximo.value)}</dd></div>
                <div><dt>AIC</dt><dd>{formatNumber(modelo.aic, 1)} <span>{lugar.aic}.º de {lugar.total}</span></dd></div>
                <div><dt>BIC</dt><dd>{formatNumber(modelo.bic, 1)} <span>{lugar.bic}.º de {lugar.total}</span></dd></div>
                <div><dt>Parámetros</dt><dd>{modelo.parametros}</dd></div>
                <div><dt>Residuos</dt><dd>{pasa ? 'Limpios' : 'Con memoria'} <span>{textoP(valorP)}</span></dd></div>
            </dl>
            <p className="lab-nota">{LECCIONES.elegir.nota}</p>
            <div className="lab-paneles">
                <section className="lab-panel">
                    <h3>Pronóstico a 12 meses</h3>
                    <p>El abanico son las bandas de 68% y 95%: cuánto podría desviarse si el modelo fuera el correcto.</p>
                    <Pronostico historia={datos.series.anual.datos} pronostico={modelo.pronostico} />
                </section>
                <section className="lab-panel">
                    <h3>Autocorrelación de los residuos</h3>
                    <p>
                        Los residuos son lo que el modelo no explicó. {fueraDeBanda(modelo.acf, modelo.banda).length} de {modelo.acf.length} rezagos
                        se salen de la banda. La prueba de Ljung-Box los mira juntos hasta el {rezagos} y {pasa ? 'no encuentra' : 'encuentra'} autocorrelación.
                    </p>
                    <Correlograma valores={modelo.acf} banda={modelo.banda} label="Autocorrelación de los residuos por rezago" />
                </section>
            </div>
        </>
    );
};

const PasoElegir = ({ datos }) => {
    const [[p, q], setRezagos] = useState([1, 0]);
    const opciones = (indice) => [...new Set(datos.candidatos.map(({ orden }) => orden[indice]))].map((n) => ({ id: n, label: String(n) }));
    const modelo = candidato(datos, p, q);
    const irA = ([nuevoP, , nuevoQ]) => setRezagos([nuevoP, nuevoQ]);
    return (
        <>
            <div className="lab-controles">
                <span className="lab-rezago"><b>p</b> <Segmented options={opciones(0)} value={p} onChange={(n) => setRezagos([n, q])} ariaLabel="p: meses anteriores" /></span>
                <span className="lab-rezago"><b>q</b> <Segmented options={opciones(2)} value={q} onChange={(n) => setRezagos([p, n])} ariaLabel="q: sorpresas anteriores" /></span>
                <button type="button" className="lab-boton" onClick={() => irA(datos.elegidos.aic)}>El de menor AIC</button>
                <button type="button" className="lab-boton" onClick={() => irA(datos.elegidos.bic)}>El de menor BIC</button>
            </div>
            {modelo?.convergio
                ? <Resultado datos={datos} modelo={modelo} />
                : <p className="lab-aviso" role="status">Este modelo no se pudo estimar: el cálculo no llegó a una solución estable. Prueba con otros rezagos.</p>}
        </>
    );
};

export default PasoElegir;
