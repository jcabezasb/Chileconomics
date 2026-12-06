import MacroMap from './MacroMap';
import { Segmented } from '../../shared/components/controls';
import { REGION_ID_BY_NAME, REGION_SHORT_NAME_BY_ID } from '../../shared/constants/regions';
import { formatNumber } from '../../shared/utils/format';

const MAP_MODES = [
    { id: 'regions', label: 'Regiones' },
    { id: 'percapita', label: 'PIB per cápita' }
];

// Regiones de norte a sur (nombre del mapa y nombre corto) para la lista desplegable.
const REGION_OPTIONS = Object.entries(REGION_ID_BY_NAME).map(([name, id]) => ({ name, label: REGION_SHORT_NAME_BY_ID[id] }));

// Columna izquierda: selector de modo, mapa y leyenda del PIB per cápita.
// En celular se agrega una lista de regiones (las del mapa son chicas para tocarlas con el dedo).
const RegionalMapPanel = ({ view }) => {
    const { selectedRegion, toggleRegion, mapMode, setMapMode, choropleth, perCapita } = view;
    const { extremes } = perCapita;
    const label = (row) => `${REGION_SHORT_NAME_BY_ID[row.regionId]}`;
    const millions = (row) => formatNumber(row.value / 1e6, 1);

    return (
        <div className="regional-map">
            <div className="regional-map-stack">
                <Segmented ariaLabel="Colorear mapa" options={MAP_MODES} value={mapMode} onChange={setMapMode} />
                <label className="regional-region-picker">
                    <span>Región</span>
                    <select
                        className="period-select"
                        value={selectedRegion || ''}
                        onChange={(event) => {
                            const name = event.target.value;
                            toggleRegion(name || selectedRegion);
                            // Baja hasta los datos de la región elegida (están debajo del mapa)
                            if (name) {
                                requestAnimationFrame(() => {
                                    document.querySelector('.regional-highlight')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                                });
                            }
                        }}
                    >
                        <option value="">Todo Chile</option>
                        {REGION_OPTIONS.map((option) => (
                            <option key={option.name} value={option.name}>{option.label}</option>
                        ))}
                    </select>
                </label>
                <MacroMap selectedRegion={selectedRegion} choropleth={choropleth} onRegionSelect={toggleRegion} />
                {choropleth && extremes ? (
                    <div className="regional-map-legend">
                        <span className="regional-map-legend-title">PIB per cápita, millones de $ por habitante</span>
                        <span className="regional-map-legend-bar" aria-hidden="true" />
                        <div className="regional-map-legend-labels">
                            <span>{millions(extremes.min)} · {label(extremes.min)}</span>
                            <span>{label(extremes.max)} · {millions(extremes.max)}</span>
                        </div>
                    </div>
                ) : null}
            </div>
        </div>
    );
};

export default RegionalMapPanel;
