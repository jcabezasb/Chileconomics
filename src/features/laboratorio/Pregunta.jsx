import { useState } from 'react';

// El botón desaparece al usarlo: el foco pasa a la respuesta, para que el teclado no vuelva al inicio de la página.
const enfocar = (parrafo) => parrafo?.focus({ preventScroll: true });

// Una pregunta con su respuesta oculta: primero se piensa, después se mira.
const Pregunta = ({ pregunta, respuesta }) => {
    const [abierta, setAbierta] = useState(false);
    return (
        <aside className="lab-pregunta">
            <h3>{pregunta}</h3>
            {abierta
                ? <p className="aparece" tabIndex={-1} ref={enfocar}>{respuesta}</p>
                : <button type="button" className="lab-boton" onClick={() => setAbierta(true)}>Ver respuesta</button>}
        </aside>
    );
};

export default Pregunta;
