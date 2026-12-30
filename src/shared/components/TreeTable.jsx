import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useSalida } from '../hooks/useSalida';

const changeClass = (value) => {
    if (!Number.isFinite(value) || Math.abs(value) < 0.05) return '';
    return value > 0 ? ' is-up' : ' is-down';
};

const cellClass = (column, value) => (
    `fiscal-cell${column.opcional ? ' fiscal-col-pib' : ''}${column.cambio ? ` fiscal-change${changeClass(value)}` : ''}`
);

const TreeRow = ({ node, columns, expanded, onToggle, selectedId, onSelect }) => {
    const hasChildren = node.children.length > 0;
    const isOpen = expanded.has(node.id);
    const isRoot = node.depth === 0;
    const ramas = useSalida(hasChildren && isOpen);
    // Lo que ya viene abierto no se anima al cargar: solo lo que la persona abre.
    const [tocada, setTocada] = useState(false);
    const showShare = !isRoot && Number.isFinite(node.share) && node.share > 0;

    return (
        <>
            <div
                className={`fiscal-row depth-${Math.min(node.depth, 3)}${isRoot ? ' is-root' : ''}${selectedId === node.id ? ' is-selected' : ''}`}
                role="row"
            >
                <div className="fiscal-row-name" role="cell" style={{ '--depth': node.depth }}>
                    {hasChildren ? (
                        <button
                            type="button"
                            className={`fiscal-toggle${isOpen ? ' is-open' : ''}`}
                            aria-expanded={isOpen}
                            aria-label={`${isOpen ? 'Cerrar' : 'Abrir'} ${node.label}`}
                            onClick={() => {
                                setTocada(true);
                                onToggle(node.id);
                            }}
                        >
                            <ChevronRight size={14} strokeWidth={2.4} aria-hidden="true" />
                        </button>
                    ) : (
                        <span className="fiscal-toggle-spacer" aria-hidden="true" />
                    )}
                    <button type="button" className="fiscal-row-label" onClick={() => onSelect(node.id)} title="Ver evolución">
                        <span>{node.label}</span>
                        {showShare ? (
                            <span className="fiscal-share" aria-hidden="true">
                                <span style={{ width: `${Math.min(node.share, 100)}%` }} />
                            </span>
                        ) : null}
                    </button>
                </div>
                {columns.map((column) => (
                    <span key={column.key} className={cellClass(column, node[column.key])} role="cell">{column.format(node[column.key])}</span>
                ))}
            </div>
            {ramas.visible ? (
                <div className={`desplegable${ramas.seCierra ? ' se-cierra' : tocada ? ' se-abre' : ''}`} role="presentation" inert={ramas.seCierra}>
                    <div role="presentation">
                        {node.children.map((child) => (
                            <TreeRow
                                key={child.id}
                                node={child}
                                columns={columns}
                                expanded={expanded}
                                onToggle={onToggle}
                                selectedId={selectedId}
                                onSelect={onSelect}
                            />
                        ))}
                    </div>
                </div>
            ) : null}
        </>
    );
};

// Tabla desplegable de un total y sus partes (ingresos, gastos, exportaciones...). Usa styles/fiscal.css.
// columns: [{ key, label, title, format, opcional, cambio }]; `opcional` no se muestra en el teléfono y `cambio` va en
// verde o rojo según su signo. La raíz parte abierta, y también sus componentes si son pocos y no hay `soloRaiz`.
const TreeTable = ({ root, nameLabel, columns, selectedId, onSelect, soloRaiz = false }) => {
    const [expanded, setExpanded] = useState(() => new Set([
        root.id,
        ...(!soloRaiz && root.children.length <= 3 ? root.children.map((child) => child.id) : [])
    ]));
    const toggle = (id) => setExpanded((current) => {
        const next = new Set(current);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
    });

    return (
        <div className="fiscal-tree" role="table" aria-label={root.label}>
            <div className="fiscal-row fiscal-head" role="row">
                <span role="columnheader">{nameLabel}</span>
                {columns.map((column) => (
                    <span key={column.key} className={cellClass(column)} role="columnheader" title={column.title}>{column.label}</span>
                ))}
            </div>
            <TreeRow node={root} columns={columns} expanded={expanded} onToggle={toggle} selectedId={selectedId} onSelect={onSelect} />
        </div>
    );
};

export default TreeTable;
