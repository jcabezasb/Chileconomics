import { useState } from 'react';

// Una pregunta con su respuesta oculta: primero se piensa, después se mira.
const Pregunta = ({ pregunta, respuesta }) => {
    const [abierta, setAbierta] = useState(false);
    return (
        <aside className="lab-pregunta">
            <h3>{pregunta}</h3>
            {abierta
                ? <p className="aparece" role="status">{respuesta}</p>
                : <button type="button" className="lab-boton" onClick={() => setAbierta(true)}>Ver respuesta</button>}
        </aside>
    );
};

export default Pregunta;
