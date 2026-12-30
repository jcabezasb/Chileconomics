import { describe, expect, it } from 'vitest';
import { pibHeadline } from './useRegionalView';

describe('titular del PIB regional', () => {
    it('el color sigue al signo de la variación que se muestra', () => {
        expect(pibHeadline({ value: 1797.6 }, 2.2, true)).toEqual({ value: '1.797,6 MM CLP', variation: '+2,2%', trend: 'up' });
        expect(pibHeadline({ value: 51309.8 }, -1.1, false)).toEqual({ value: '51.309,8 MM', variation: '-1,1%', trend: 'down' });
    });

    it('sin datos no inventa una variación', () => {
        expect(pibHeadline(undefined, null, true)).toEqual({ value: '...', variation: '', trend: 'neutral' });
    });
});
