import { useCallback, useState } from 'react';
import { Download } from 'lucide-react';
import DataReveal from '../../shared/components/DataReveal';
import DataTable from '../../shared/components/DataTable';
import DataTableModal from '../../shared/components/DataTableModal';
import SinDatos from '../../shared/components/SinDatos';
import SeriesTable from '../../shared/components/SeriesTable';
import { IconButton } from '../../shared/components/controls';
import { downloadCsv } from '../../shared/utils/download';
import useRegionalView from './useRegionalView';
import RegionalMapPanel from './RegionalMapPanel';
import RegionalPibCard from './RegionalPibCard';
import PerCapitaCard from './PerCapitaCard';
import PopulationCards from './PopulationCards';
import LaborCards from './LaborCards';
import PibActivitiesModal from './PibActivitiesModal';
import { laborTable, perCapitaRankingTable, pibTable, populationTable } from './regionalTables';
import '../../styles/regional.css';

// Análisis geográfico: mapa a la izquierda y fichas (PIB, per cápita, población, empleo) a la derecha.
// Sin región elegida se muestran datos nacionales.
const RegionalSection = () => {
    const view = useRegionalView();
    const { selectedRegion, regionId } = view;
    const [table, setTable] = useState(null);
    const [showActivities, setShowActivities] = useState(false);

    const context = { selectedRegion, regionId };
    const openTable = (content) => setTable(content);
    const closeTable = useCallback(() => setTable(null), []);

    return (
        <>
            <section className="regional-section">
                <p className="regional-subtitle">
                    {selectedRegion
                        ? `Mostrando datos de ${selectedRegion}.`
                        : 'Visión general de Chile. Selecciona una región en el mapa para ver estadísticas locales.'}
                </p>

                <DataReveal loading={view.loading} replayOn={[regionId]}>
                    <div className="regional-layout">
                        <RegionalMapPanel view={view} />

                        <div className="regional-cards">
                            <h2 className="regional-highlight">
                                <span className="regional-dot"></span>
                                {selectedRegion || 'Chile (Nacional)'}
                            </h2>

                            {view.faltan ? <SinDatos /> : (
                                <div className="regional-metrics-grid">
                                    <div className="regional-metrics-left">
                                        <RegionalPibCard
                                            view={view}
                                            onOpenTable={() => openTable(pibTable({ ...context, pib: view.pib }))}
                                            onOpenActivities={() => setShowActivities(true)}
                                        />
                                        <PerCapitaCard
                                            view={view}
                                            onOpenRanking={() => openTable(perCapitaRankingTable(view.perCapita.ranking))}
                                        />
                                        <PopulationCards
                                            population={view.population}
                                            onOpenTable={() => openTable(populationTable({ ...context, population: view.population }))}
                                        />
                                    </div>
                                    <LaborCards
                                        cards={view.laborCards}
                                        onOpenTable={(card) => openTable(laborTable({ ...context, card }))}
                                    />
                                </div>
                            )}
                        </div>
                    </div>
                </DataReveal>
            </section>

            {table ? (
                <DataTableModal
                    title={table.title}
                    subtitle={table.subtitle}
                    onClose={closeTable}
                    actions={table.ranking ? (
                        <IconButton
                            icon={Download}
                            label="Descargar CSV"
                            onClick={() => downloadCsv(table.ranking.csv, table.ranking.filename)}
                        />
                    ) : null}
                >
                    {table.series ? <SeriesTable {...table.series} maxHeight={420} /> : null}
                    {table.ranking ? <DataTable columns={table.ranking.columns} rows={table.ranking.rows} maxHeight={480} /> : null}
                </DataTableModal>
            ) : null}
            {showActivities && regionId ? (
                <PibActivitiesModal
                    regionId={regionId}
                    regionName={selectedRegion}
                    onClose={() => setShowActivities(false)}
                />
            ) : null}
        </>
    );
};

export default RegionalSection;
