import { useEffect, useMemo, useState } from 'react';
import { ArrowDownUp, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { IconButton } from '../../shared/components/controls';
import { formatNumber } from '../../shared/utils/format';
import { filtrarFilas, textoDe } from './lagoView';

const POR_PAGINA = 100;
const PAUSA = 200; // ms sin escribir antes de filtrar: en una tabla de cien mil filas, hacerlo con cada letra traba el teclado
const FECHA = /^\d{4}-\d{2}-\d{2}/;

// Una tabla del lago por páginas (algunas tienen más de cien mil filas), con filtro por texto y orden inverso.
// recientesPrimero: si la tabla va por fecha, empieza por la última.
const LagoFilas = ({ tabla, recientesPrimero = false }) => {
    const { columnas, filas, claves } = tabla;
    const porFecha = claves.length === 1 && FECHA.test(filas[0]?.[columnas.indexOf(claves[0])]);
    const ascendente = porFecha && filas[0][columnas.indexOf(claves[0])] < filas[filas.length - 1][columnas.indexOf(claves[0])];
    const [invertida, setInvertida] = useState(recientesPrimero && ascendente);
    const [escrito, setEscrito] = useState('');
    const [filtro, setFiltro] = useState('');
    const [pagina, setPagina] = useState(0);

    useEffect(() => {
        if (escrito === filtro) return undefined;
        const espera = setTimeout(() => {
            setFiltro(escrito);
            setPagina(0);
        }, PAUSA);
        return () => clearTimeout(espera);
    }, [escrito, filtro]);

    const visibles = useMemo(() => {
        const pasan = filtrarFilas(tabla, filtro);
        return invertida ? [...pasan].reverse() : pasan;
    }, [tabla, filtro, invertida]);

    const paginas = Math.max(1, Math.ceil(visibles.length / POR_PAGINA));
    const inicio = pagina * POR_PAGINA;
    const numerica = useMemo(
        () => columnas.map((columna, i) => !claves.includes(columna) && filas.some((fila) => typeof fila[i] === 'number')),
        [columnas, claves, filas]
    );

    if (!filas.length) return <p className="lago-vacio">Este archivo no tiene filas.</p>;
    return (
        <div className="lago-filas aparece">
            <div className="lago-filas-barra">
                <label className="lago-buscar">
                    <Search size={14} strokeWidth={2} aria-hidden="true" />
                    <span className="sources-sr">Filtrar filas</span>
                    <input
                        type="search"
                        placeholder="Filtrar filas"
                        value={escrito}
                        onChange={(event) => setEscrito(event.target.value)}
                    />
                </label>
                <IconButton
                    icon={ArrowDownUp}
                    label="Invertir el orden"
                    onClick={() => {
                        setInvertida(!invertida);
                        setPagina(0);
                    }}
                />
                <span className="lago-cuenta" aria-live="polite">
                    {visibles.length ? `${formatNumber(inicio + 1, 0)}–${formatNumber(Math.min(inicio + POR_PAGINA, visibles.length), 0)} de ` : ''}
                    {formatNumber(visibles.length, 0)} filas
                </span>
                <IconButton icon={ChevronLeft} label="Página anterior" onClick={() => setPagina(Math.max(0, pagina - 1))} />
                <IconButton icon={ChevronRight} label="Página siguiente" onClick={() => setPagina(Math.min(paginas - 1, pagina + 1))} />
            </div>
            <div className="lago-filas-marco" tabIndex={0} role="region" aria-label="Filas de la tabla" key={pagina}>
                <table>
                    <thead>
                        <tr>{columnas.map((columna, i) => <th key={columna} scope="col" className={numerica[i] ? 'is-num' : undefined}>{columna}</th>)}</tr>
                    </thead>
                    <tbody>
                        {visibles.slice(inicio, inicio + POR_PAGINA).map((fila, indice) => (
                            <tr key={inicio + indice}>
                                {fila.map((valor, i) => (
                                    <td key={columnas[i]} className={numerica[i] ? 'is-num' : undefined}>
                                        {textoDe(valor, claves.includes(columnas[i])) || (tabla.planilla ? '' : '—')}
                                    </td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

export default LagoFilas;
