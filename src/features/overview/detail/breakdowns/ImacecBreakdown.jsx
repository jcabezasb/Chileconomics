import { useMemo, useState } from 'react';
import TrendChart from '../../../../shared/components/TrendChart';
import { getImacecDetailSeries, getImacecDetailVar12m } from '../../indicators';
import useAsyncData from '../../../../shared/hooks/useAsyncData';
import { mergeSeriesByDate } from '../../../../shared/utils/dates';
import { downloadCsv } from '../../../../shared/utils/download';
import { latestValueOf, periodChangeOf } from '../../../../shared/utils/detailStats';
import { DetailPanel, Legend } from '../DetailParts';
import { buildCsv, multiSeriesTable, singleSeriesTable } from '../tables';
import BreakdownSection from './BreakdownSection';
import { indexOrPercent, legendItems } from './breakdownUtils';

const GOODS = [
    { id: 'total', key: 'bienes', label: 'Total', seriesLabel: 'Producción de bienes', color: 'var(--serie-1)' },
    { id: 'mineria', key: 'mineria', label: 'Minería', seriesLabel: 'Minería', color: 'var(--serie-1)' },
    { id: 'industria', key: 'industria', label: 'Industria', seriesLabel: 'Industria', color: 'var(--serie-2)' },
    { id: 'resto', key: 'resto_bienes', label: 'Resto de bienes', seriesLabel: 'Resto de bienes', color: 'var(--serie-3)' }
];
const COMMERCE = [
    { key: 'comercio', label: 'Comercio', color: 'var(--serie-1)' },
    { key: 'servicios', label: 'Servicios', color: 'var(--serie-2)' }
];

// "Total" es exclusivo: elegirlo limpia el resto; elegir otra serie saca "Total".
const toggleGoods = (selection, id) => {
    if (id === 'total') return ['total'];
    if (selection.includes('total')) return [id];
    const next = selection.includes(id) ? selection.filter((item) => item !== id) : [...selection, id];
    return next.length ? next : ['total'];
};

// IMACEC: producción de bienes (con selección de componentes), comercio y servicios, y no minero.
const ImacecBreakdown = ({ theme, prepare, range, yoyEnabled }) => {
    // En nivel (índice) o como variación en 12 meses, ya calculada en gold.
    const raw = useAsyncData(yoyEnabled ? getImacecDetailVar12m : getImacecDetailSeries);
    const [selection, setSelection] = useState(['total']);
    const { format, axis, unitLabel } = indexOrPercent(yoyEnabled);
    const fileSuffix = yoyEnabled ? '-var12m' : '';

    const series = useMemo(() => (
        raw ? Object.fromEntries(Object.entries(raw).map(([key, entries]) => [key, prepare(entries)])) : null
    ), [raw, prepare]);

    if (!series) return null;

    const selectedGoods = GOODS.filter((good) => selection.includes(good.id));
    const isSingle = selectedGoods.length === 1;
    const goodsDefs = selectedGoods.map((good) => ({ key: good.key, label: good.seriesLabel, color: good.color, fill: false }));
    const goodsData = isSingle ? series[selectedGoods[0].key] : mergeSeriesByDate(
        Object.fromEntries(selectedGoods.map((good) => [good.key, series[good.key]]))
    );
    const commerceData = mergeSeriesByDate({ comercio: series.comercio, servicios: series.servicios });

    return (
        <BreakdownSection>
            <DetailPanel
                wide
                title="Producción de bienes"
                subtitle={unitLabel}
                latest={isSingle ? latestValueOf(goodsData, format) : null}
                change={isSingle ? periodChangeOf(goodsData, yoyEnabled) : null}
                legend={(
                    <Legend
                        items={GOODS.map(({ id, label, color }) => ({ id, label, color }))}
                        activeKeys={selection}
                        onToggle={(id) => setSelection((current) => toggleGoods(current, id))}
                    />
                )}
                table={() => (isSingle
                    ? singleSeriesTable(raw[selectedGoods[0].key], selectedGoods[0].seriesLabel, format, { percentUnit: yoyEnabled, range })
                    : multiSeriesTable(goodsData, goodsDefs, format))}
                onDownload={() => downloadCsv(
                    buildCsv(goodsData, isSingle ? [{ key: 'value' }] : goodsDefs),
                    `imacec-bienes${fileSuffix}.csv`
                )}
            >
                <TrendChart
                    data={goodsData}
                    color={selectedGoods[0].color}
                    height={220}
                    averageFormatter={format}
                    valueFormatter={format}
                    axisFormatter={axis}
                    theme={theme}
                    series={isSingle ? undefined : goodsDefs}
                    showAverage={isSingle}
                    detailed
                />
            </DetailPanel>
            <DetailPanel
                title="Comercio y servicios"
                subtitle={unitLabel}
                legend={<Legend items={legendItems(COMMERCE)} />}
                table={() => multiSeriesTable(commerceData, COMMERCE, format)}
                onDownload={() => downloadCsv(buildCsv(commerceData, COMMERCE), `imacec-comercio-servicios${fileSuffix}.csv`)}
            >
                <TrendChart
                    data={commerceData}
                    height={190}
                    valueFormatter={format}
                    axisFormatter={axis}
                    theme={theme}
                    series={COMMERCE}
                    showAverage={false}
                    detailed
                />
            </DetailPanel>
            <DetailPanel
                title="IMACEC no minero"
                subtitle={unitLabel}
                latest={latestValueOf(series.no_minero, format)}
                change={periodChangeOf(series.no_minero, yoyEnabled)}
                table={() => singleSeriesTable(raw.no_minero, 'IMACEC no minero', format, { percentUnit: yoyEnabled, range })}
                onDownload={() => downloadCsv(buildCsv(series.no_minero, [{ key: 'value' }]), `imacec-no-minero${fileSuffix}.csv`)}
            >
                <TrendChart
                    data={series.no_minero}
                    color="var(--accent)"
                    height={190}
                    averageFormatter={format}
                    valueFormatter={format}
                    axisFormatter={axis}
                    theme={theme}
                    detailed
                />
            </DetailPanel>
        </BreakdownSection>
    );
};

export default ImacecBreakdown;
