import { useMemo, useRef, useState } from 'react';
import { ArrowLeft, Table2 } from 'lucide-react';
import Enlace from '../../app/linea/Enlace';
import DataReveal from '../../shared/components/DataReveal';
import DataTableModal from '../../shared/components/DataTableModal';
import SeriesTable from '../../shared/components/SeriesTable';
import TreeTable from '../../shared/components/TreeTable';
import TrendChart from '../../shared/components/TrendChart';
import { IconButton, Segmented } from '../../shared/components/controls';
import { tickDecimals } from '../../shared/charts/scales';
import { formatNumber } from '../../shared/utils/format';
import { formatPct, formatSignedPct } from '../fiscal/fiscalFormat';
import { buscarNodo, formatDolares, formatMillones, nombreMes } from './comercioView';
import useComercioView from './useComercioView';
import '../../styles/fiscal.css';
import '../../styles/comercio.css';

const ultimo = (serie, campo) => serie?.[campo]?.at(-1) ?? null;
const milesDeMillones = (value, _, ticks) => formatNumber(value / 1e3, tickDecimals(ticks, 1e3));
const enteroPct = (value, decimales = 0) => `${formatNumber(value, decimales)}%`;

const COLUMNS = [
    { key: 'suma', label: 'US$ mill.', title: 'Millones de dólares en los últimos 12 meses', format: formatMillones },
    { key: 'share', label: '% total', title: 'Peso en el total de los últimos 12 meses', format: formatPct, opcional: true },
    { key: 'variacion', label: 'Var.', title: 'Variación contra los 12 meses anteriores, en dólares', format: formatSignedPct, cambio: true }
];

const VISTAS = {
    suma: { id: 'suma', label: '12 meses', campo: 'sum_12m' },
    mes: { id: 'mes', label: 'Cada mes', campo: 'values' },
    variacion: { id: 'variacion', label: 'Variación', campo: 'var_12m_sum' },
    peso: { id: 'peso', label: '% del total', campo: 'sum_12m' }
};
const VISTAS_DE = { resumen: ['suma', 'mes'], cobre_resto: ['suma', 'peso'], balanza: ['suma', 'mes'] };
const DOS_SERIES = {
    resumen: [
        { key: 'expo_total', label: 'Exportaciones', color: 'var(--accent)' },
        { key: 'impo_total_fob', label: 'Importaciones', color: 'var(--serie-3)' }
    ],
    cobre_resto: [
        { key: 'expo_cobre', label: 'Cobre', color: 'var(--accent)' },
        { key: 'expo_sin_cobre', label: 'Todo lo demás', color: 'var(--serie-3)' }
    ]
};
const TITULOS = {
    resumen: 'Exportaciones e importaciones',
    cobre_resto: 'Cobre y todo lo demás que se exporta',
    balanza: 'Balanza comercial'
};
const NOTAS = {
    suma: 'Suma de los últimos 12 meses en cada mes: así no se mezcla con lo que cambia por la época del año.',
    mes: 'Monto de cada mes. Sube y baja también por la época del año, como la fruta en verano.',
    variacion: 'Cuánto cambió la suma de 12 meses respecto de los 12 anteriores, en dólares.',
    peso: 'Cuánto pesa el cobre en todo lo exportado en los últimos 12 meses.'
};
const LINEA_CERO = [{ y: 0, label: '' }];

const Ficha = ({ id, nombre, valor, detalles, activa, onSelect }) => (
    <button type="button" className={`fiscal-kpi${activa ? ' is-active' : ''}`} aria-pressed={activa} onClick={() => onSelect(id)} data-ascii="surface">
        <span className="fiscal-kpi-label">{nombre}</span>
        <span className="fiscal-kpi-value">{valor}</span>
        <span className="fiscal-kpi-meta">{detalles.map((detalle) => <span key={detalle}>{detalle}</span>)}</span>
    </button>
);

const Fichas = ({ series, selectedId, onSelect }) => {
    const mes = (clave) => `${formatDolares(ultimo(series[clave], 'values'))} en el mes`;
    const enMiles = (clave) => {
        const valor = ultimo(series[clave], 'sum_12m');
        return valor === null ? '--' : `${valor < 0 ? '−' : ''}${formatNumber(Math.abs(valor) / 1e3, 1)}`;
    };
    const cambio = (clave) => `${formatSignedPct(ultimo(series[clave], 'var_12m_sum'))} en un año`;
    const fichas = [
        { id: 'expo_total', nombre: 'Exportaciones', valor: enMiles('expo_total'), detalles: [cambio('expo_total'), mes('expo_total')] },
        { id: 'impo_total_fob', nombre: 'Importaciones', valor: enMiles('impo_total_fob'), detalles: [cambio('impo_total_fob'), mes('impo_total_fob')] },
        { id: 'balanza', nombre: 'Balanza comercial', valor: enMiles('balanza'), detalles: ['exportaciones menos importaciones', mes('balanza')] },
        { id: 'cobre_resto', nombre: 'Peso del cobre', valor: formatPct(ultimo(series.peso_cobre, 'sum_12m')), detalles: ['de todo lo exportado'] }
    ];
    return (
        <div className="fiscal-kpis comercio-fichas">
            {fichas.map((ficha) => <Ficha key={ficha.id} {...ficha} activa={selectedId === ficha.id} onSelect={onSelect} />)}
        </div>
    );
};

// Sección Comercio exterior: cuánto exporta e importa Chile, la balanza y qué productos hay detrás, con la historia del
// que se elija.
const ComercioSection = ({ ir }) => {
    const { loading, error, resumen, arboles, filas, selectedId, setSelectedId, cargandoHistoria, errorHistoria } = useComercioView();
    const [elegida, setElegida] = useState('suma');
    const [verTabla, setVerTabla] = useState(false);
    const detalleRef = useRef(null);

    const vistas = (VISTAS_DE[selectedId] || ['suma', 'variacion', 'mes']).map((id) => VISTAS[id]);
    const vista = vistas.find(({ id }) => id === elegida) || vistas[0];
    const lineas = vista.id === 'peso' ? undefined : DOS_SERIES[selectedId];
    const titulo = TITULOS[selectedId] || (selectedId === 'impo_total_fob' ? 'Importaciones' : buscarNodo(arboles, selectedId)?.label) || '';

    const datos = useMemo(() => {
        if (!resumen) return [];
        const una = vista.id === 'peso' ? 'peso_cobre' : selectedId;
        return filas(lineas ? Object.fromEntries(lineas.map(({ key }) => [key, [key, vista.campo]])) : { value: [una, vista.campo] });
    }, [resumen, filas, lineas, selectedId, vista]);

    // Al elegir algo se baja hasta el gráfico solo si no está a la vista (en celular queda lejos).
    const elegir = (id) => {
        setSelectedId(id);
        const panel = detalleRef.current;
        if (panel && panel.getBoundingClientRect().top > window.innerHeight - 120) {
            panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    };

    const enPct = vista.id === 'variacion' || vista.id === 'peso';
    const formato = vista.id === 'variacion' ? formatSignedPct : vista.id === 'peso' ? formatPct : formatDolares;
    const montosChicos = !enPct && datos.every((fila) => Object.values(fila).every((valor) => typeof valor === 'string' || Math.abs(valor ?? 0) < 4000));
    const conCero = datos.some((fila) => fila.value < 0);
    const unidad = enPct ? '%' : montosChicos ? 'Millones de US$' : 'Miles de millones de US$';

    return (
        <section className="comercio-section">
            <p className="regional-subtitle">
                Qué le vende Chile al mundo y qué le compra. Abre cada grupo para ver sus productos y elige uno para ver su historia.
            </p>

            <DataReveal loading={loading}>
                {loading ? <div className="data-loading" role="status" aria-label="Cargando datos" /> : null}
                {error ? <p className="fiscal-empty">No se pudieron cargar los datos de comercio exterior.</p> : null}

                {resumen ? (
                    <>
                        <p className="comercio-periodo">
                            Últimos 12 meses, a {nombreMes(resumen.last_period).largo} · miles de millones de dólares
                        </p>
                        <Fichas series={resumen.series} selectedId={selectedId} onSelect={elegir} />

                        <div className="fiscal-trees">
                            {arboles.map((raiz) => (
                                <TreeTable key={raiz.id} root={raiz} nameLabel="Producto" columns={COLUMNS} selectedId={selectedId} onSelect={elegir} soloRaiz />
                            ))}
                        </div>

                        <div className="fiscal-detail" ref={detalleRef}>
                            <div className="fiscal-detail-header">
                                <div>
                                    <h3 className="fiscal-detail-title">{titulo}</h3>
                                    <p className="fiscal-detail-note">{NOTAS[vista.id]}</p>
                                    {['expo_cobre', 'cobre_resto'].includes(selectedId) ? (
                                        <p className="fiscal-detail-note comercio-enlace"><Enlace href="/datos#cobre" ir={ir}>Ver el precio del cobre</Enlace></p>
                                    ) : null}
                                </div>
                                <div className="fiscal-detail-actions">
                                    <Segmented options={vistas} value={vista.id} onChange={setElegida} ariaLabel="Qué muestra el gráfico" />
                                    {datos.length ? <IconButton icon={Table2} label="Ver los datos" onClick={() => setVerTabla(true)} /> : null}
                                    {selectedId !== 'resumen' ? (
                                        <IconButton icon={ArrowLeft} label="Volver al resumen" onClick={() => setSelectedId('resumen')} />
                                    ) : null}
                                </div>
                            </div>
                            <p className="comercio-unidad">{unidad}</p>
                            <div className="comercio-grafico">
                                {datos.length ? (
                                    <TrendChart
                                        data={datos}
                                        series={lineas}
                                        height="100%"
                                        detailed
                                        showAverage={false}
                                        valueFormatter={formato}
                                        axisFormatter={enPct ? enteroPct : montosChicos ? formatNumber : milesDeMillones}
                                        referenceLines={conCero ? LINEA_CERO : undefined}
                                    />
                                ) : null}
                                {cargandoHistoria ? <div className="data-loading" role="status" aria-label="Cargando la historia" /> : null}
                                {errorHistoria ? <p className="fiscal-empty">No se pudo cargar la historia de este producto.</p> : null}
                                {!datos.length && !cargandoHistoria && !errorHistoria ? <p className="fiscal-empty">Sin datos para esta vista.</p> : null}
                            </div>
                            {lineas ? (
                                <div className="fiscal-legend">
                                    {lineas.map((linea) => (
                                        <span key={linea.key}><i className="is-line" style={{ background: linea.color }} />{linea.label}</span>
                                    ))}
                                </div>
                            ) : null}
                        </div>

                        <p className="fiscal-footnote">
                            Fuente: Banco Central de Chile. Solo bienes, en dólares de cada año: las variaciones incluyen los cambios
                            de precio. Las fichas y la balanza usan el valor FOB (sin flete ni seguro); en la tabla, las importaciones
                            van en valor CIF, que sí los incluye, porque así se publican por producto.
                        </p>
                    </>
                ) : null}
            </DataReveal>

            {verTabla ? (
                <DataTableModal title={titulo} subtitle={`${NOTAS[vista.id]} ${enPct ? '' : 'En millones de dólares.'}`} onClose={() => setVerTabla(false)}>
                    <SeriesTable
                        data={datos}
                        columns={(lineas || [{ key: 'value', label: vista.label }]).map(({ key, label }) => ({
                            key, label, format: (valor) => (enPct ? formato(valor) : formatNumber(valor, 1))
                        }))}
                        percentUnit={enPct}
                        aggregate={vista.id === 'mes' ? 'sum' : 'last'}
                        maxHeight={420}
                        filename={`comercio-${selectedId}-${vista.id}.csv`}
                    />
                </DataTableModal>
            ) : null}
        </section>
    );
};

export default ComercioSection;
