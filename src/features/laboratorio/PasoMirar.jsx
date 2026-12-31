import { useState } from 'react';
import Plot from '../../shared/charts/Plot';
import { BarMark, RuleMark, Tip } from '../../shared/charts/marks';
import { niceTicks, tickDecimals } from '../../shared/charts/scales';
import TrendChart from '../../shared/components/TrendChart';
import { Segmented } from '../../shared/components/controls';
import { MONTHS_LONG, MONTHS_SHORT } from '../../shared/utils/dates';
import { formatNumber } from '../../shared/utils/format';
import Correlograma from './Correlograma';
import { fueraDeBanda, textoP } from './laboratorioView';

const VERSIONES = [{ id: 'anual', label: 'Anual' }, { id: 'mensual', label: 'Mensual' }];
const NOMBRES = { anual: 'Inflación anual: variación del IPC en 12 meses, %', mensual: 'Inflación mensual: variación del IPC en el mes, %' };
const porcentaje = (valor) => `${formatNumber(valor, 2)}%`;

const PorMes = ({ valores }) => {
    const yTicks = niceTicks(valores, { count: 4 });
    return (
        <div className="lab-grafico is-bajo">
            <Plot
                label="Promedio de cada mes del año. Usa las flechas izquierda y derecha para recorrerlo."
                xDomain={[-0.6, 11.6]}
                xTicks={MONTHS_SHORT.map((label, at) => ({ at, label }))}
                yTicks={yTicks}
                formatY={(valor) => formatNumber(valor, tickDecimals(yTicks))}
                cursor="band"
                targets={valores.map((_, x) => ({ x }))}
                tooltip={(i) => <Tip title={`Promedio de ${MONTHS_LONG[i]}`} rows={[{ value: porcentaje(valores[i]) }]} />}
            >
                {({ x, y, width, unit }) => (
                    <>
                        <RuleMark y={y(0)} width={width} />
                        {valores.map((valor, i) => (
                            <BarMark key={MONTHS_SHORT[i]} x={x(i) - unit * 0.32} width={unit * 0.64} from={y(0)} to={y(valor)} color="var(--accent)" />
                        ))}
                    </>
                )}
            </Plot>
        </div>
    );
};

// Las dos pruebas parten de supuestos opuestos: por eso se leen juntas.
const Pruebas = ({ kpss, adf }) => (
    <dl className="lab-pruebas">
        <div>
            <dt>KPSS</dt>
            <dd>
                Supone que la serie vuelve a su promedio (es estacionaria).
                <b>{kpss.estacionaria ? ' No hay evidencia para descartarlo.' : ' Los datos lo rechazan.'}</b>
                {/* Su tabla solo llega de 0,01 a 0,10: en los bordes, el valor exacto no se conoce. */}
                <span>{kpss.p_valor >= 0.1 ? 'p ≥ 0,10' : kpss.p_valor <= 0.01 ? 'p ≤ 0,01' : textoP(kpss.p_valor)}</span>
            </dd>
        </div>
        <div>
            <dt>ADF</dt>
            <dd>
                Supone lo contrario: que la serie no vuelve a un promedio (tiene raíz unitaria).
                <b>{adf.estacionaria ? ' Los datos lo rechazan.' : ' No hay evidencia para descartarlo.'}</b>
                <span>{textoP(adf.p_valor)}</span>
            </dd>
        </div>
    </dl>
);

const PasoMirar = ({ datos }) => {
    const [version, setVersion] = useState('anual');
    const serie = datos.series[version];
    const significativos = fueraDeBanda(serie.acf, serie.banda).length;
    return (
        <>
            <div className="lab-controles">
                <Segmented options={VERSIONES} value={version} onChange={setVersion} ariaLabel="Versión de la inflación" />
                <span>{NOMBRES[version]}</span>
            </div>
            <div className="lab-paneles">
                <section className="lab-panel is-ancho">
                    <h3>La serie</h3>
                    <TrendChart data={serie.datos} height={220} detailed valueFormatter={porcentaje} averageFormatter={porcentaje} />
                </section>
                <section className="lab-panel">
                    <h3>Autocorrelación (ACF)</h3>
                    <p>Cuánto se parece cada mes al de 1, 2, 3... meses antes. {significativos} de {serie.acf.length} rezagos se salen de la banda.</p>
                    <Correlograma valores={serie.acf} banda={serie.banda} label="Autocorrelación por rezago" />
                </section>
                <section className="lab-panel">
                    <h3>Autocorrelación parcial (PACF)</h3>
                    <p>Lo mismo, pero descontando lo que ya explican los meses de en medio.</p>
                    <Correlograma valores={serie.pacf} banda={serie.banda} label="Autocorrelación parcial por rezago" />
                </section>
                <section className="lab-panel">
                    <h3>Promedio por mes del año</h3>
                    <p>Si unos meses son siempre más altos que otros, hay estacionalidad.</p>
                    <PorMes valores={serie.por_mes} />
                </section>
                <section className="lab-panel">
                    <h3>¿Vuelve a un promedio?</h3>
                    <Pruebas kpss={serie.kpss} adf={serie.adf} />
                </section>
            </div>
        </>
    );
};

export default PasoMirar;
