import Mini from '../../shared/charts/Mini';
import { Tip } from '../../shared/charts/marks';
import { formatNumber } from '../../shared/utils/format';

// Minigráfico del stock año a año. El año elegido va marcado; tocar el gráfico cambia de año.
const IedHistory = ({ history, year, onChooseYear }) => {
    if (history.length < 2) return null;
    const values = history.map((point) => point.value);
    const [first, last] = [history[0].year, history.at(-1).year];
    const chosen = history.findIndex((point) => point.year === year);

    return (
        <div className="ied-history">
            <div className="ied-history-plot">
                <Mini
                    cero
                    values={values}
                    label={`Evolución del stock entre ${first} y ${last}. Usa las flechas izquierda y derecha para recorrerla.`}
                    targets={history.map((_, x) => ({ x }))}
                    dots={(index) => [{ y: values[index], color: 'var(--accent)' }]}
                    tooltip={(index) => <Tip title={history[index].year} rows={[{ value: `US$ ${formatNumber(values[index], 0)} millones` }]} />}
                    onPick={(index) => onChooseYear(history[index].year)}
                    marcado={chosen}
                />
            </div>
            <div className="ied-history-axis">
                <span>{first}</span>
                <span>{last}</span>
            </div>
        </div>
    );
};

export default IedHistory;
