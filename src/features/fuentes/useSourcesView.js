import { useMemo, useState } from 'react';
import { loadGoldJson } from '../../data/gold/loadGold';
import useAsyncData from '../../shared/hooks/useAsyncData';
import { buildSourceGroups, staleDays } from './sourcesView';

const cargar = async () => ({ fuentes: await loadGoldJson('fuentes.json') });

// Datos de la sección Fuentes: los grupos con sus fechas. `group` es la institución elegida (un botón por institución).
const useSourcesView = () => {
    const data = useAsyncData(cargar);
    const [group, setGroup] = useState('bcch');
    const groups = useMemo(() => buildSourceGroups(data?.fuentes), [data]);
    const current = groups.find((item) => item.id === group) || groups[0];

    return { loading: data === null, groups, current, group, setGroup, maxDays: staleDays(data?.fuentes) };
};

export default useSourcesView;
