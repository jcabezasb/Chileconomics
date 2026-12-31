import { useEffect, useState } from 'react';
import { loadGoldJson } from '../../data/gold/loadGold';
import SinDatos from '../../shared/components/SinDatos';
import { Segmented } from '../../shared/components/controls';
import useAsyncData from '../../shared/hooks/useAsyncData';
import { cambiarEnUrl } from '../../shared/hooks/useCapa';
import PasoElegir from './PasoElegir';
import PasoMirar from './PasoMirar';
import Pregunta from './Pregunta';
import { PASOS, pasoDesdeHash } from './laboratorioView';
import { LECCIONES } from './lecciones';
import '../../styles/laboratorio.css';

const COMPONENTES = { mirar: PasoMirar, elegir: PasoElegir };
const OPCIONES = PASOS.map((id, i) => ({ id, label: `${i + 1}. ${LECCIONES[id].nombre}` }));

// En un objeto, para distinguir "cargando" (null) de "no se pudo cargar" ({ datos: null }).
const cargar = async () => ({ datos: await loadGoldJson('modelos/laboratorio/inflacion.json') });

const leerPaso = () => pasoDesdeHash(window.location.hash);
const usePaso = () => {
    const [paso, setPaso] = useState(leerPaso);
    useEffect(() => {
        const leer = () => setPaso(leerPaso());
        window.addEventListener('popstate', leer);
        window.addEventListener('hashchange', leer);
        return () => {
            window.removeEventListener('popstate', leer);
            window.removeEventListener('hashchange', leer);
        };
    }, []);
    return paso;
};

// Laboratorio de series de tiempo: cada paso trae una idea, algo que mover, una pregunta y su cuaderno de Python.
const LaboratorioSection = () => {
    const carga = useAsyncData(cargar);
    const paso = usePaso();
    const { titulo, idea, pregunta, respuesta, cuaderno } = LECCIONES[paso];
    const Paso = COMPONENTES[paso];
    const datos = carga?.datos;
    return (
        <section className="laboratorio">
            <Segmented options={OPCIONES} value={paso} onChange={(id) => cambiarEnUrl(`/laboratorio#inflacion/${id}`)} ariaLabel="Pasos" />
            <header className="lab-idea">
                <h2>{titulo}</h2>
                <p>{idea}</p>
            </header>
            {datos ? <p className="lab-nota">{datos.nota}</p> : null}
            {datos ? <Paso datos={datos} /> : null}
            {carga && !datos ? <SinDatos /> : null}
            {carga ? (
                <footer className="lab-cierre">
                    {/* key: al cambiar de paso, la respuesta vuelve a estar oculta. */}
                    {datos ? <Pregunta key={paso} pregunta={pregunta} respuesta={respuesta(datos)} /> : null}
                    <aside className="lab-pregunta">
                        <h3>Ahora hazlo tú, en Python</h3>
                        <p>El cuaderno de este paso trae partes por completar y compara tu resultado con el de esta página.</p>
                        <a className="lab-boton" href={cuaderno} target="_blank" rel="noreferrer">Abrir en Google Colab</a>
                    </aside>
                </footer>
            ) : null}
        </section>
    );
};

export default LaboratorioSection;
