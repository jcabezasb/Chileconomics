import { geoCentroid } from 'd3-geo';
import { feature } from 'topojson-client';
import chileTopo from '../../assets/chile.json';

// Vista del mapa de Chile (centro [lon, lat] y zoom de react-simple-maps).
export const CHILE_CENTER = [-70, -38];
export const NARROW_ZOOM = 3;

const REGIONS = feature(chileTopo, Object.values(chileTopo.objects)[0]).features;

// Centro geográfico de cada región, por el nombre que usa el mapa.
export const REGION_CENTERS = Object.fromEntries(
    REGIONS.map((region) => [region.properties.Region || region.properties.name, geoCentroid(region)])
);

// En celular Chile queda muy angosto: al elegir una región el mapa se acerca a ella para que se vea
// dónde está (issue #89). En pantallas anchas y sin región elegida se ve el país completo.
export const mapView = (selectedRegion, narrow) => {
    const center = narrow && selectedRegion ? REGION_CENTERS[selectedRegion] : null;
    return center ? { center, zoom: NARROW_ZOOM } : { center: CHILE_CENTER, zoom: 1 };
};
