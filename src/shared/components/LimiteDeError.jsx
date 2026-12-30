import { Component } from 'react';

const recargar = () => window.location.reload();

// Lo que se ve en lugar de algo que falló. Los enlaces son normales (sin la navegación interna): cargan el sitio de nuevo.
export const AvisoDeError = ({ onCerrar }) => (
    <div className="placeholder-section aviso-de-error" role="alert">
        <p className="placeholder-card-title">Esta parte no se pudo mostrar</p>
        <p className="placeholder-subtitle">
            Puede ser una falla de la conexión o una versión nueva del sitio. Recarga la página para intentarlo de nuevo.
        </p>
        <div className="aviso-de-error-acciones">
            <button type="button" className="asistente-pildora" onClick={recargar}>Recargar</button>
            <a className="asistente-pildora" href="/">Ir al inicio</a>
            {onCerrar ? <button type="button" className="asistente-pildora" onClick={onCerrar}>Cerrar</button> : null}
        </div>
    </div>
);

// Si algo de adentro falla al dibujarse, muestra `aviso` en su lugar y el resto del sitio sigue vivo (sin esto, React
// quita la página entera). Al navegar lo intenta de nuevo.
class LimiteDeError extends Component {
    state = { fallo: false };

    static getDerivedStateFromError() {
        return { fallo: true };
    }

    componentDidMount() {
        window.addEventListener('popstate', this.reiniciar);
        window.addEventListener('hashchange', this.reiniciar);
    }

    componentWillUnmount() {
        window.removeEventListener('popstate', this.reiniciar);
        window.removeEventListener('hashchange', this.reiniciar);
    }

    reiniciar = () => {
        if (this.state.fallo) this.setState({ fallo: false });
    };

    render() {
        const { children, aviso = <AvisoDeError /> } = this.props;
        return this.state.fallo ? aviso : children;
    }
}

export default LimiteDeError;
