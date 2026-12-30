import { useMemo, useState } from 'react';
import { loadPaquete } from '../../data/gold/loadGold';
import { INDICATORS, SERIES, US_SERIES } from '../../data/seriesKeys';
import useAsyncData from '../../shared/hooks/useAsyncData';
import { chartRows, lastChange, lastPoint, lastYears, weekly, yieldCurves } from './mercadosView';

// Bonos de Chile por plazo: en pesos (BCP) y en UF (BCU/BTU).
const CHILE_NOMINAL = { 2: SERIES.bcp2, 5: SERIES.bcp5, 10: SERIES.bcp10 };
const CHILE_REAL = { 5: SERIES.bcu5, 10: SERIES.bcu10 };
const US_NOMINAL = Object.fromEntries([1, 2, 3, 5, 10].map((tenor) => [tenor, US_SERIES.treasury(tenor)]));

// Tarjetas de la pestaña de monedas y materias primas.
const MARKETS = [
    { id: 'dolar', label: 'Dólar observado', unit: '$ por US$', source: 'Banco Central', decimals: 1, serie: SERIES.dolar },
    { id: 'dolar-global', label: 'Dólar global (índice amplio)', unit: 'índice', source: 'Reserva Federal (FRED)', decimals: 1, serie: US_SERIES.dollarIndex },
    { id: 'cobre', label: 'Cobre', unit: 'US$ por libra', source: 'Banco Central', decimals: 2, serie: SERIES.cobre },
    { id: 'wti', label: 'Petróleo WTI', unit: 'US$ por barril', source: 'Banco Central', decimals: 1, serie: SERIES.wti },
    { id: 'vix', label: 'VIX (volatilidad del S&P 500)', unit: 'índice', source: 'Cboe (FRED)', decimals: 1, serie: US_SERIES.vix }
];

// Las series vienen de los últimos 10 años, con un dato por semana salvo en las últimas (config/paquetes.yaml).
const cargar = () => loadPaquete('mercados');

// Datos y estado de la sección Mercados: pestaña, rango y plazos elegidos.
const useMercadosView = () => {
    const data = useAsyncData(cargar);
    const [view, setView] = useState('tasas');
    const [range, setRange] = useState('5');
    const [spreadTenor, setSpreadTenor] = useState('10');
    const [realTenor, setRealTenor] = useState('10');

    // Lector de una serie (lista vacía si no está); null si no se pudo cargar el paquete.
    const get = useMemo(() => (data && Object.keys(data).length ? (key) => data[key] || [] : null), [data]);

    const rates = useMemo(() => {
        if (!get) return null;
        const byTenor = (keys) => Object.fromEntries(Object.entries(keys).map(([tenor, key]) => [tenor, get(key)]));
        const curves = yieldCurves(
            byTenor({ policy: SERIES.tpm, ...CHILE_NOMINAL }),
            byTenor({ policy: US_SERIES.effr, ...US_NOMINAL })
        );
        return {
            tpm: lastPoint(get(SERIES.tpm)),
            effr: lastPoint(get(US_SERIES.effr)),
            fedLow: lastPoint(get(US_SERIES.fedLow)),
            fedHigh: lastPoint(get(US_SERIES.fedHigh)),
            curves,
            spreads: Object.fromEntries(Object.keys(CHILE_NOMINAL).map((t) => [t, get(INDICATORS.rateSpread(t))]))
        };
    }, [get]);

    const real = useMemo(() => (get ? Object.fromEntries(Object.entries(CHILE_REAL).map(([t, key]) => [t, {
        chile: get(key),
        us: get(US_SERIES.tips(t)),
        breakevenChile: get(INDICATORS.breakevenChile(t)),
        breakevenUs: get(INDICATORS.breakevenUs(t))
    }])) : null), [get]);

    // Gráficos del rango elegido (semanales).
    const charts = useMemo(() => {
        if (!get) return null;
        const r = real[realTenor];
        return {
            policy: chartRows({ chile: get(SERIES.tpm), us: get(US_SERIES.effr) }, range),
            spread: chartRows({ spread: rates.spreads[spreadTenor] }, range),
            real: chartRows({ chile: r.chile, us: r.us }, range),
            breakeven: chartRows({ chile: r.breakevenChile, us: r.breakevenUs }, range)
        };
    }, [get, rates, real, range, spreadTenor, realTenor]);

    const markets = useMemo(() => (get ? MARKETS.map((item) => {
        const series = get(item.serie);
        return {
            ...item,
            last: lastPoint(series),
            change: lastChange(series, get(INDICATORS.var12m(item.serie))),
            spark: weekly(lastYears(series, 2))
        };
    }) : null), [get]);

    return {
        loading: data === null,
        view,
        setView,
        range,
        setRange,
        spreadTenor,
        setSpreadTenor,
        realTenor,
        setRealTenor,
        rates,
        real,
        charts,
        markets
    };
};

export default useMercadosView;
