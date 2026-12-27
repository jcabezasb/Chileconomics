// Enlace a otra página del sitio, sin recargar. Con Ctrl, Cmd o la rueda, el navegador lo abre en otra pestaña.
const Enlace = ({ href, ir, children, ...resto }) => (
    <a
        href={href}
        onClick={(event) => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            ir(href);
        }}
        {...resto}
    >
        {children}
    </a>
);

export default Enlace;
