import { useEffect, useMemo, useState } from 'react';
import { loadGoldJson } from '../../data/gold/loadGold';
import { avisoSinPib, buildHistory, buildTreeView, nodeStats, periodoInicial, prepareFiscalData } from './fiscalView';

// Datos de la sección de finanzas públicas: el JSON de gold trae los montos de la DIPRES y, ya
// calculados, el % del PIB y la variación real de cada partida en cada período.
const useFiscalView = () => {
    const [state, setState] = useState(null);
    const [periodId, setPeriodId] = useState(null);
    const [selectedId, setSelectedId] = useState('resumen');

    useEffect(() => {
        let isActive = true;
        loadGoldJson('finanzas_publicas.json').then((payload) => {
            if (!isActive) return;
            const data = prepareFiscalData(payload);
            setState(data?.periods.length ? { data, periods: data.periods } : { error: true });
        });
        return () => {
            isActive = false;
        };
    }, []);

    const period = useMemo(() => {
        if (!state?.periods) return null;
        return state.periods.find((item) => item.id === periodId) || periodoInicial(state.data);
    }, [state, periodId]);

    const view = useMemo(() => {
        if (!state?.data || !period) return null;
        const { data, periods } = state;
        const tree = buildTreeView(data, period);
        const summary = ['ingresos', 'gastos', 'balance'].map((id) => ({ id, ...nodeStats(data, id, period) }));
        const historyOf = (id) => buildHistory(data, id, periods);
        return { tree, summary, historyOf, aviso: avisoSinPib(data) };
    }, [state, period]);

    return {
        loading: !state,
        error: Boolean(state?.error),
        data: state?.data || null,
        periods: state?.periods || [],
        period,
        setPeriodId,
        selectedId,
        setSelectedId,
        view
    };
};

export default useFiscalView;
