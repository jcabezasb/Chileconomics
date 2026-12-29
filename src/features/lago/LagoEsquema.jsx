import { formatNumber } from '../../shared/utils/format';
import { esquemaDe } from './esquema';
import { textoDe } from './lagoView';

const porcentaje = (parte, total) => (total ? `${formatNumber((parte / total) * 100, { minimumFractionDigits: 0, maximumFractionDigits: 1 })}%` : '—');

const contenidoDe = ({ rango, distintos, tipo, esClave }) => {
    if (tipo === 'vacía') return 'sin datos';
    if (rango) return `${textoDe(rango[0], esClave)} a ${textoDe(rango[1], esClave)}`;
    return distintos === 1 ? '1 valor' : `${formatNumber(distintos, 0)} valores distintos`;
};

// Las columnas de una tabla: qué es cada una, su tipo, cuántas filas traen dato y qué valores tiene. Se calcula con el archivo
// abierto; las descripciones vienen de config/lago.yaml.
const LagoEsquema = ({ tabla, columnas, unidad }) => (
    <div className="sources-table-wrap">
        <table className="sources-table lago-esquema">
            <thead>
                <tr>
                    <th scope="col">Columna</th>
                    <th scope="col">Qué es</th>
                    <th scope="col">Tipo</th>
                    <th scope="col">Contenido</th>
                    <th scope="col">Ejemplo</th>
                    <th scope="col" className="is-num">Con dato</th>
                </tr>
            </thead>
            <tbody>
                {esquemaDe(tabla, columnas).map((una) => (
                    <tr key={una.columna}>
                        <th scope="row"><code>{una.columna}</code>{una.esClave ? <small>identifica la fila</small> : null}</th>
                        <td data-label="Qué es" className="lago-esquema-texto">
                            {una.descripcion || '—'}{una.columna === 'value' && unidad ? ` Unidad: ${unidad}.` : ''}
                        </td>
                        <td data-label="Tipo">{una.tipo}</td>
                        <td data-label="Contenido">{contenidoDe(una)}</td>
                        <td data-label="Ejemplo" className="lago-esquema-ejemplo">{textoDe(una.ejemplo, una.esClave) || '—'}</td>
                        <td data-label="Con dato" className="is-num" title={`${formatNumber(una.conDato, 0)} de ${formatNumber(una.total, 0)} filas`}>
                            {porcentaje(una.conDato, una.total)}
                        </td>
                    </tr>
                ))}
            </tbody>
        </table>
    </div>
);

export default LagoEsquema;
