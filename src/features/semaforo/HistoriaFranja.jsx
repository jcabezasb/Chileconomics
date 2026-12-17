import { useState } from 'react';
import { ESTADOS } from './semaforoView';

const LEYENDA = ['verde', 'amarillo', 'rojo'];
const porcentaje = (meses, total) => `${(meses / total) * 100}%`;

// Franja de colores de un criterio: cada tramo es un período seguido del mismo color. Al pasar el mouse
// o con las flechas se lee el detalle de cada mes arriba de la franja (por defecto, el último dato).
// La lista de períodos de abajo dice lo mismo en texto, para no depender del color.
const HistoriaFranja = ({ nombre, historia }) => {
    const { meses, puntos, tramos, anios } = historia;
    const ultimo = puntos.length - 1;
    const [indice, setIndice] = useState(ultimo);
    const punto = puntos[Math.min(indice, ultimo)];
    const totalAnios = Math.round(meses / 12);

    // Posición del puntero -> período que cubre ese mes (o el más cercano antes, si hay un hueco).
    const alMover = (event) => {
        const caja = event.currentTarget.getBoundingClientRect();
        const mes = ((event.clientX - caja.left) / caja.width) * meses;
        let encontrado = 0;
        puntos.forEach((p, i) => { if (p.inicio <= mes) encontrado = i; });
        setIndice(encontrado);
    };

    const alTeclear = (event) => {
        const pasos = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: -1, ArrowUp: 1 };
        if (event.key in pasos) setIndice((actual) => Math.max(0, Math.min(ultimo, actual + pasos[event.key])));
        else if (event.key === 'Home') setIndice(0);
        else if (event.key === 'End') setIndice(ultimo);
        else return;
        event.preventDefault();
    };

    return (
        <div className="semaforo-historia">
            <div className="semaforo-historia-encabezado">
                <span className="semaforo-historia-titulo">Historia: últimos {totalAnios} años</span>
                <ul className="semaforo-leyenda" aria-label="Colores">
                    {LEYENDA.map((color) => (
                        <li key={color} className={`is-${color}`}>
                            <span className="semaforo-leyenda-color" aria-hidden="true" />{ESTADOS[color]}
                        </li>
                    ))}
                </ul>
            </div>

            <p className="semaforo-historia-lectura" aria-live="polite">
                <strong>{punto.valor ?? '—'}</strong>
                <span>{punto.periodo} · {punto.estado}</span>
            </p>

            <div
                className="semaforo-franja"
                role="group"
                tabIndex={0}
                aria-label={`Historia de ${nombre.toLowerCase()} mes a mes. Usa las flechas para recorrerla.`}
                onPointerDown={alMover}
                onPointerMove={alMover}
                // Con mouse, al salir vuelve al último dato; con el dedo queda el mes que se tocó.
                onPointerLeave={(event) => { if (event.pointerType === 'mouse') setIndice(ultimo); }}
                onKeyDown={alTeclear}
            >
                {tramos.map((tramo) => (
                    <span
                        key={tramo.inicio}
                        className={`semaforo-tramo is-${tramo.color}`}
                        style={{ left: porcentaje(tramo.inicio, meses), width: porcentaje(tramo.largo, meses) }}
                    />
                ))}
                <span
                    className="semaforo-marca"
                    aria-hidden="true"
                    style={{ left: porcentaje(punto.inicio, meses), width: porcentaje(punto.largo, meses) }}
                />
            </div>
            <div className="semaforo-anios" aria-hidden="true">
                {anios.map(({ anio, inicio }) => (
                    <span key={anio} className={anio % 2 ? 'is-impar' : ''} style={{ left: porcentaje(inicio, meses) }}>{anio}</span>
                ))}
            </div>

            <p className="semaforo-historia-nota">
                Colores calculados con las reglas de hoy y los datos ya revisados: no es lo que se habría dicho en cada momento.
            </p>
            <details className="semaforo-periodos">
                <summary>Ver los períodos en texto</summary>
                <ul>
                    {[...tramos].reverse().map((tramo) => (
                        <li key={tramo.inicio}>
                            <span className={`semaforo-leyenda-color is-${tramo.color}`} aria-hidden="true" />
                            {tramo.desde === tramo.hasta ? tramo.desde : `${tramo.desde} a ${tramo.hasta}`}: {tramo.estado.toLowerCase()} ({tramo.color})
                        </li>
                    ))}
                </ul>
            </details>
        </div>
    );
};

export default HistoriaFranja;
