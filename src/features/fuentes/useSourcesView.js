import { useEffect, useMemo, useState } from 'react';
import { loadBcchData } from '../../data/bcch/client';
import { loadFiscalData } from '../../data/dipres/client';
import { loadGoldJson } from '../../data/gold/loadGold';
import { loadUsMarkets } from '../../data/mercados/client';
import { buildSourceGroups, staleDays } from './sourcesView';

// Datos de la sección Fuentes: carga los archivos de public/data/gold y arma los grupos con sus
// fechas. `group` es la institución elegida (un botón por institución).
const useSourcesView = () => {
    const [data, setData] = useState(null);
    const [group, setGroup] = useState('bcch');

    useEffect(() => {
        let isActive = true;
        Promise.all([
            loadBcchData(),
            loadFiscalData(),
            loadGoldJson('ied_paises.json'),
            loadGoldJson('proyecciones.json'),
            loadUsMarkets(),
            loadGoldJson('fuentes.json')
        ]).then(([bcch, fiscal, iedPaises, projections, us, fuentes]) => {
            if (isActive) setData({ bcch, fiscal, iedPaises, projections, us, fuentes });
        });
        return () => {
            isActive = false;
        };
    }, []);

    const groups = useMemo(() => buildSourceGroups(data), [data]);
    const current = groups.find((item) => item.id === group) || groups[0];

    return { loading: data === null, groups, current, group, setGroup, maxDays: staleDays(data) };
};

export default useSourcesView;
