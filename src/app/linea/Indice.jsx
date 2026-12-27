import { buildSparklinePaths } from '../../shared/utils/sparkline';
import { PARADAS } from '../routes';
import Enlace from './Enlace';
import { fechaDe, formatearCifra } from './lineaView';
import { SERIE_DE_PAGINA, conPuntos } from './series';

const ANCHO = 200;
const ALTO = 44;

// Índice de la portada: todas las páginas del sitio, con la curva y el último dato de las que tienen serie.
const Indice = ({ datos, ir }) => (
    <section className="indice" aria-labelledby="indice-titulo">
        <h2 id="indice-titulo">Todo el sitio</h2>
        <ul>
            {PARADAS.slice(1).map(({ id, nombre, href }) => {
                const serie = conPuntos(SERIE_DE_PAGINA[id], datos);
                const ultimo = serie.puntos.at(-1);
                return (
                    <li key={id}>
                        <Enlace href={href} ir={ir}>
                            <span className="indice-nombre">{nombre}</span>
                            {ultimo ? (
                                <>
                                    <svg viewBox={`-2 -2 ${ANCHO + 4} ${ALTO + 4}`} preserveAspectRatio="none" aria-hidden="true">
                                        <path d={buildSparklinePaths(serie.puntos.map((punto) => punto.value), ANCHO, ALTO).linePath} />
                                    </svg>
                                    <span className="indice-dato">
                                        <b>{formatearCifra(serie, ultimo.value)}</b>
                                        <span>{serie.detalle}, {fechaDe(serie, ultimo)}</span>
                                    </span>
                                </>
                            ) : null}
                        </Enlace>
                    </li>
                );
            })}
        </ul>
    </section>
);

export default Indice;
