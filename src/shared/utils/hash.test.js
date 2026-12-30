import { describe, expect, it } from 'vitest';
import { libroDesdeHash } from '../../features/biblioteca/bibliotecaView';
import { sectionFromHash } from '../../features/datos/datosSections';
import { destinoDesdeHash } from '../../features/lago/lagoView';
import { decodificarHash } from './hash';

describe('direcciones con un % mal formado', () => {
    it('no lanza un error y usa el texto tal como viene', () => {
        expect(decodificarHash('#d%C3%B3lar')).toBe('#dólar');
        expect(['#%', '#100%', '#lago/%E0', undefined].map(decodificarHash)).toEqual(['#%', '#100%', '#lago/%E0', '']);
    });

    it('la página abre lo que se entiende', () => {
        expect(['#%', '#ied/%E0%A4%A', '#lago/%'].map(sectionFromHash)).toEqual(['indicadores', 'ied', 'lago']);
        expect(libroDesdeHash('#biblioteca/%')).toBe('');
        expect(destinoDesdeHash('#lago/%E0')).toEqual({ id: '%E0', fecha: '' });
    });
});
