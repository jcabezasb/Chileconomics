import { X } from 'lucide-react';
import { IconButton } from './controls';
import Ventana from './Ventana';

// Ventana para mostrar una tabla: título, acciones opcionales (ej. descargar) y cerrar.
// El contenido (SeriesTable o DataTable) va como children.
const DataTableModal = ({ title, subtitle, actions, onClose, children }) => (
    <Ventana etiqueta={title} className="table-modal" fondo="data-modal-backdrop" onClose={onClose}>
        {(cerrar) => (
            <>
                <header className="table-modal-header">
                    <div>
                        <h2 className="table-modal-title">{title}</h2>
                        {subtitle ? <p className="table-modal-subtitle">{subtitle}</p> : null}
                    </div>
                    <div className="table-modal-actions">
                        {actions}
                        <IconButton icon={X} label="Cerrar" onClick={cerrar} />
                    </div>
                </header>
                {children}
            </>
        )}
    </Ventana>
);

export default DataTableModal;
