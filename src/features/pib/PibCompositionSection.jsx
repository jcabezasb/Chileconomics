import { useState } from 'react';
import DataReveal from '../../shared/components/DataReveal';
import { useSalida } from '../../shared/hooks/useSalida';
import PibComparisonChart from './PibComparisonChart';
import { PIB_COMPONENT_COLORS } from './pibColors';
import PibModal from './PibModal';
import usePibComposition from './usePibComposition';
import { buildSparklinePaths } from '../../shared/utils/sparkline';
import '../../styles/pib.css';

const sparklineTrend = (history) => {
    const valid = (history || []).filter((value) => Number.isFinite(value));
    if (valid.length < 2) return 'neutral';
    return valid[valid.length - 1] >= valid[0] ? 'up' : 'down';
};

const PibCompositionSection = () => {
    const [showPibInfo, setShowPibInfo] = useState(false);
    const info = useSalida(showPibInfo);
    const [showPibModal, setShowPibModal] = useState(false);
    const {
        periodYears,
        periodQuarters,
        selectedYear,
        setSelectedYear,
        selectedQuarter,
        setSelectedQuarter,
        compositionData,
        loading,
        availablePeriods,
        tableRows,
        levels
    } = usePibComposition();

    return (
        <section className="pib-composition-section">
            <div className="overview-pib">
                <div className="overview-pib-header">
                    <h2 className="overview-pib-title">Composición del PIB corriente</h2>
                    <div className="overview-pib-info">
                        <button
                            type="button"
                            className="overview-pib-detail"
                            onClick={() => setShowPibModal(true)}
                            disabled={!compositionData}
                        >
                            Ver detalle
                        </button>
                        <button
                            className="overview-pib-tooltip"
                            type="button"
                            aria-label="Explicación del PIB corriente"
                            aria-expanded={showPibInfo}
                            onClick={() => setShowPibInfo((prev) => !prev)}
                        >
                            ?
                        </button>
                        {info.visible ? (
                            <div className={`overview-pib-info-box cuadro-flotante${info.seCierra ? ' se-cierra' : ''}`}>
                                El PIB mide el valor total de los bienes y servicios finales producidos en el país.
                                &ldquo;Corriente&rdquo; significa que está expresado a precios del período, sin ajuste por inflación.
                            </div>
                        ) : null}
                    </div>
                </div>

                <DataReveal className="overview-pib-reveal" loading={loading} replayOn={[selectedYear, selectedQuarter]}>
                    <div className="overview-pib-body">
                        <div className="overview-pib-chart">
                            {compositionData ? <PibComparisonChart data={compositionData} /> : null}
                            {!loading && !compositionData ? (
                                <p className="pib-empty">Faltan datos de este trimestre para armar la composición del PIB.</p>
                            ) : null}
                        </div>

                        <div className="overview-pib-table">
                            <div className="overview-pib-controls" data-ascii="skip">
                                <div className="overview-pib-control">
                                    <span className="overview-pib-label">Año</span>
                                    <select
                                        aria-label="Año"
                                        className="period-select"
                                        value={selectedYear}
                                        onChange={(event) => setSelectedYear(event.target.value)}
                                    >
                                        {periodYears.map((year) => (
                                            <option key={year} value={year}>{year}</option>
                                        ))}
                                    </select>
                                </div>
                                <div className="overview-pib-control">
                                    <span className="overview-pib-label">Trim.</span>
                                    <select
                                        aria-label="Trimestre"
                                        className="period-select"
                                        value={selectedQuarter}
                                        onChange={(event) => setSelectedQuarter(event.target.value)}
                                    >
                                        {periodQuarters.map((quarter) => (
                                            <option key={quarter} value={quarter}>{String(quarter).replace('Q', 'T')}</option>
                                        ))}
                                    </select>
                                </div>
                            </div>
                            <div className="pib-table-header">
                                <span>COMPONENTE</span>
                                <span className="pib-col-value">VALOR</span>
                                <span className="pib-col-share">%PIB</span>
                                <span className="pib-col-trend">Tendencia</span>
                            </div>
                            <div className="pib-table-rows">
                                {tableRows.map((row) => (
                                    <div key={row.id} className="pib-table-row">
                                        <span className="pib-col-name">
                                            {PIB_COMPONENT_COLORS[row.key] ? (
                                                <span
                                                    className="pib-col-dot"
                                                    style={{ background: PIB_COMPONENT_COLORS[row.key] }}
                                                    aria-hidden="true"
                                                />
                                            ) : null}
                                            {row.title}
                                        </span>
                                        <span className="pib-col-value">{row.value.split(' ')[0]}</span>
                                        <span className="pib-col-share">{row.weight === null ? '' : `${row.weight}%`}</span>
                                        <div className="pib-col-trend">
                                            <svg width="34" height="12" viewBox="0 0 40 16">
                                                <path
                                                    d={buildSparklinePaths(row.history, 40, 16).linePath}
                                                    fill="none"
                                                    stroke={sparklineTrend(row.history) === 'up' ? 'var(--trend-up)' : 'var(--trend-down)'}
                                                    strokeWidth="1.5"
                                                />
                                            </svg>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </DataReveal>

                <p className="overview-pib-footnote">
                    Datos: Banco Central de Chile. <em>PIB corriente, referencia 2018.</em>
                </p>
            </div>
            {showPibModal && compositionData ? (
                <PibModal
                    data={compositionData}
                    availablePeriods={availablePeriods}
                    levels={levels}
                    onClose={() => setShowPibModal(false)}
                />
            ) : null}
        </section>
    );
};

export default PibCompositionSection;
