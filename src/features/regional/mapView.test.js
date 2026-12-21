import { describe, expect, it } from 'vitest';
import { CHILE_CENTER, NARROW_ZOOM, REGION_CENTERS, mapView } from './mapView';

describe('mapView', () => {
    it('tiene el centro de cada región del mapa (15: Ñuble va dentro de Biobío)', () => {
        expect(Object.keys(REGION_CENTERS)).toHaveLength(15);
        const [lon, lat] = REGION_CENTERS.Coquimbo;
        expect(lon).toBeGreaterThan(-72);
        expect(lon).toBeLessThan(-69);
        expect(lat).toBeGreaterThan(-32.5);
        expect(lat).toBeLessThan(-29);
    });

    it('en celular se acerca a la región elegida', () => {
        expect(mapView('Coquimbo', true)).toEqual({ center: REGION_CENTERS.Coquimbo, zoom: NARROW_ZOOM });
    });

    it('sin región, en pantalla ancha o con un nombre desconocido muestra Chile completo', () => {
        const chile = { center: CHILE_CENTER, zoom: 1 };
        expect(mapView(null, true)).toEqual(chile);
        expect(mapView('Coquimbo', false)).toEqual(chile);
        expect(mapView('No existe', true)).toEqual(chile);
    });
});
