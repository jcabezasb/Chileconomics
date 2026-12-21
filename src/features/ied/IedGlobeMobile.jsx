import { memo, useEffect, useMemo, useRef } from 'react';
import { geoContains, geoDistance, geoOrthographic } from 'd3-geo';
import { formatNumber } from '../../shared/utils/format';
import GlobeCanvas from './GlobeCanvas';
import { WORLD } from './globeData';
import useGlobeRotation from './useGlobeRotation';

// Globo para celular (issue #86): en vez del diagrama de 1180 × 640 (globo, barra, cintas y mapa de
// Chile), que en un teléfono queda de ~320 × 175 px, se muestra solo el globo a todo el ancho. Se
// gira arrastrando de lado (el scroll vertical sigue siendo de la página) y se elige un país tocándolo
// o desde la lista de abajo, que gira el globo hasta él.
const SIZE = 400;
const RADIUS = 190;
const CENTER = SIZE / 2;
const INITIAL_ROTATION = { inward: [45, -20], outward: [62, 12] };

const IedGlobeMobile = ({ direction, countryItems, countryValues, year, activeId, onSelect }) => {
    const inward = direction === 'inward';
    const { rotation, rotateTo, wasDrag, dragHandlers } = useGlobeRotation(INITIAL_ROTATION[direction] || INITIAL_ROTATION.inward);
    const svgRef = useRef(null);

    // País que más invierte (o mayor destino) en el año: el globo gira hasta él, como en escritorio.
    const leader = useMemo(() => countryItems
        .filter((item) => item.place && Number.isFinite(item.value))
        .reduce((best, item) => (!best || item.value > best.value ? item : best), null), [countryItems]);
    useEffect(() => {
        if (leader) rotateTo(...leader.place.at, 900);
    }, [leader, year, direction, rotateTo]);

    // Al elegir un país (tocándolo o desde la lista), el globo gira hasta dejarlo al centro.
    const activeCountry = countryItems.find((item) => item.id === activeId && item.place) || null;
    useEffect(() => {
        if (activeCountry) rotateTo(...activeCountry.place.at);
        // Solo al cambiar de país elegido.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeCountry?.id]);

    const projection = useMemo(
        () => geoOrthographic().scale(RADIUS).translate([CENTER, CENTER]).rotate(rotation),
        [rotation]
    );
    const center = [-rotation[0], -rotation[1]];

    const { isoToItem, dataIsos, dataCountries } = useMemo(() => {
        const byIso = Object.fromEntries(countryItems.filter((item) => item.place?.iso).map((item) => [item.place.iso, item.id]));
        return {
            isoToItem: byIso,
            dataIsos: new Set(Object.keys(byIso)),
            dataCountries: WORLD.filter((country) => byIso[country.id])
        };
    }, [countryItems]);
    const activeIso = activeCountry?.place?.iso || null;

    // País bajo el dedo: el punto de pantalla se pasa a longitud/latitud.
    const pickCountry = (event) => {
        const svg = svgRef.current;
        if (!svg) return null;
        const point = svg.createSVGPoint();
        point.x = event.clientX;
        point.y = event.clientY;
        const local = point.matrixTransform(svg.getScreenCTM().inverse());
        const lonLat = projection.invert([local.x, local.y]);
        if (!lonLat || geoDistance(lonLat, center) > Math.PI / 2) return null;
        const hit = dataCountries.find((country) => geoContains(country.geo, lonLat));
        return hit ? isoToItem[hit.id] : null;
    };

    const shown = activeCountry || leader;
    const dot = shown && geoDistance(shown.place.at, center) < Math.PI / 2 - 0.05 ? projection(shown.place.at) : null;
    const value = shown ? countryValues[shown.id] : null;

    return (
        <div className="ied-globe-mobile">
            <p className="ied-globe-mobile-caption">
                {shown ? (
                    <>
                        {activeCountry ? '' : `${inward ? 'Mayor inversionista' : 'Mayor destino'} en ${year}: `}
                        <strong>{shown.label}</strong>
                        {Number.isFinite(value) ? ` · US$ ${formatNumber(value, 0)} millones` : ''}
                    </>
                ) : null}
            </p>
            <div className="ied-globe-mobile-stage">
                <GlobeCanvas
                    cx={CENTER}
                    cy={CENTER}
                    radius={RADIUS}
                    width={SIZE}
                    height={SIZE}
                    rotation={rotation}
                    dataIsos={dataIsos}
                    activeIso={activeIso}
                />
                <svg
                    ref={svgRef}
                    viewBox={`0 0 ${SIZE} ${SIZE}`}
                    role="img"
                    aria-label={inward
                        ? `Globo con los países que invierten en Chile, ${year}. Elige un país en la lista de abajo.`
                        : `Globo con los países donde invierte Chile, ${year}. Elige un país en la lista de abajo.`}
                >
                    {dot ? <circle className="ied-globe-dot is-leader" cx={dot[0]} cy={dot[1]} r={6} /> : null}
                    <circle
                        className="ied-globe-hit"
                        cx={CENTER}
                        cy={CENTER}
                        r={RADIUS}
                        {...dragHandlers}
                        onClick={(event) => {
                            const id = pickCountry(event);
                            if (id && !wasDrag()) onSelect(id);
                        }}
                    />
                </svg>
            </div>
            <p className="ied-globe-mobile-hint">Desliza de lado para girar el globo. Toca un país o elígelo en la lista.</p>
        </div>
    );
};

export default memo(IedGlobeMobile);
