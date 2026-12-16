import { ChartColumn, CirclePlay, Construction, House, Mail, Moon, Newspaper, Sparkles, Sun } from 'lucide-react';
import { ATAJO, useAsistente } from '../../features/chat/asistenteContexto';

// `shortLabel` se usa en celular, donde cada pestaña tiene poco ancho.
const SECTIONS = [
    { id: 'landing', label: 'Inicio', icon: House },
    { id: 'datos', label: 'Datos', icon: ChartColumn },
    { id: 'blog', label: 'Blog', icon: Newspaper },
    { id: 'videos', label: 'Videos', icon: CirclePlay },
    { id: 'contacto', label: 'Contacto', icon: Mail },
    { id: 'desarrollo', label: 'En desarrollo', shortLabel: 'Próximo', icon: Construction }
];

// Navegación del sitio. En escritorio: botones flotantes abajo y el interruptor de tema.
// En celular (ver responsive.css): barra de pestañas fija abajo, con íconos, y el tema como una pestaña más.
const TopNav = ({
    theme,
    onToggleTheme,
    activeSection,
    onSelectSection,
    isVisible
}) => {
    const isDark = theme === 'dark';
    const asistente = useAsistente();
    const ThemeIcon = isDark ? Moon : Sun;

    return (
        <div className={`top-nav ${isVisible ? 'is-visible' : ''}`}>
            <div className="top-nav-inner">
                <nav className="top-nav-links" aria-label="Secciones">
                    {SECTIONS.map((section) => {
                        const isActive = activeSection === section.id;
                        const Icon = section.icon;
                        return (
                            <button
                                key={section.id}
                                type="button"
                                className={`top-nav-link ${isActive ? 'is-active' : ''}`}
                                aria-current={isActive ? 'page' : undefined}
                                onClick={() => onSelectSection(section.id)}
                            >
                                <Icon className="top-nav-icon" size={19} strokeWidth={1.9} aria-hidden="true" />
                                <span className={`top-nav-label${section.shortLabel ? ' has-short' : ''}`}>{section.label}</span>
                                {section.shortLabel ? (
                                    <span className="top-nav-label-short" aria-hidden="true">{section.shortLabel}</span>
                                ) : null}
                            </button>
                        );
                    })}
                    {asistente.activo ? (
                        <button
                            type="button"
                            className="top-nav-link top-nav-asistente"
                            onClick={() => asistente.abrir()}
                            aria-label="Pregúntale a los datos"
                        >
                            <Sparkles className="top-nav-icon" size={19} strokeWidth={1.9} aria-hidden="true" />
                            <span className="top-nav-label has-short">Preguntar</span>
                            <kbd className="asistente-tecla top-nav-label has-short">{ATAJO}</kbd>
                            <span className="top-nav-label-short" aria-hidden="true">IA</span>
                        </button>
                    ) : null}
                    <button
                        type="button"
                        className="top-nav-link top-nav-theme"
                        onClick={onToggleTheme}
                        aria-label={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
                    >
                        <ThemeIcon className="top-nav-icon" size={19} strokeWidth={1.9} aria-hidden="true" />
                        <span className="top-nav-label-short" aria-hidden="true">Tema</span>
                    </button>
                </nav>
                <button
                    className="theme-toggle"
                    onClick={onToggleTheme}
                    aria-label="Alternar modo oscuro"
                >
                    <span className="theme-toggle-label">{isDark ? 'Modo oscuro' : 'Modo claro'}</span>
                    <span className={`theme-toggle-track${isDark ? ' is-dark' : ''}`}>
                        <span className="theme-toggle-thumb" />
                    </span>
                </button>
            </div>
        </div>
    );
};

export default TopNav;
