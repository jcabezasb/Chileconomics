import Mini from '../../shared/charts/Mini';
import { PARADAS_DE_PORTADA } from '../routes';
import Enlace from './Enlace';
import { fechaDe, formatearCifra } from './lineaView';
import { SERIE_DE_PAGINA, conPuntos } from './series';

// Índice de la portada: las páginas del sitio (menos el lago), con la curva y el último dato de las que tienen serie.
const Indice = ({ datos, ir }) => (
    <section className="indice" aria-labelledby="indice-titulo">
        <h2 id="indice-titulo">Explora el sitio</h2>
        <ul>
            {PARADAS_DE_PORTADA.map(({ id, nombre, href }) => {
                const serie = conPuntos(SERIE_DE_PAGINA[id], datos);
                const ultimo = serie.puntos.at(-1);
                return (
                    <li key={id}>
                        <Enlace href={href} ir={ir}>
                            <span className="indice-nombre">{nombre}</span>
                            {ultimo ? (
                                <>
                                    <span className="indice-curva"><Mini values={serie.puntos.map((punto) => punto.value)} color="currentColor" /></span>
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
