import { useEffect, useRef, useState } from 'react';
import { ChartColumn, CirclePlay, Construction, Ellipsis, House, Mail, Moon, Newspaper, Sparkles, Sun } from 'lucide-react';
import { ATAJO, useAsistente } from '../../features/chat/asistenteContexto';

// `shortLabel` se usa en celular, donde cada pestaña tiene poco ancho. Las secciones `secondary` van,
// en celular, dentro del menú "Más" (junto con el cambio de tema), para que la barra tenga pocas
// pestañas anchas y fáciles de tocar (issue #84).
const SECTIONS = [
    { id: 'landing', label: 'Inicio', icon: House },
    { id: 'datos', label: 'Datos', icon: ChartColumn },
    { id: 'blog', label: 'Blog', icon: Newspaper },
    { id: 'videos', label: 'Videos', icon: CirclePlay, secondary: true },
    { id: 'contacto', label: 'Contacto', icon: Mail, secondary: true },
    { id: 'desarrollo', label: 'En desarrollo', shortLabel: 'Próximo', icon: Construction, secondary: true }
];

const SECONDARY = SECTIONS.filter((section) => section.secondary);

// Mismo límite que la barra de celular en responsive.css.
const MOBILE = '(max-width: 768px)';

// Navegación del sitio. En escritorio: botones flotantes abajo y el interruptor de tema.
// En celular (ver responsive.css): barra de pestañas fija abajo con Inicio, Datos, Blog, IA y "Más".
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
    const [moreOpen, setMoreOpen] = useState(false);
    const moreRef = useRef(null);
    const moreButtonRef = useRef(null);
    const inSecondary = SECONDARY.some((section) => section.id === activeSection);

    // Al cerrar el menú desaparece la opción que tenía el foco: se devuelve al botón, para que quien usa
    // el teclado no pierda su lugar en la página.
    const closeMore = () => {
        setMoreOpen(false);
        moreButtonRef.current?.focus();
    };

    // El menú "Más" se cierra con Esc, al tocar fuera de él o al pasar al ancho de escritorio (por
    // ejemplo, al girar el celular), donde no se muestra.
    useEffect(() => {
        if (!moreOpen) return undefined;
        const onPointerDown = (event) => {
            if (moreRef.current && !moreRef.current.contains(event.target)) setMoreOpen(false);
        };
        const onKeyDown = (event) => {
            if (event.key === 'Escape') closeMore();
        };
        const mobile = window.matchMedia(MOBILE);
        const onWidthChange = () => setMoreOpen(false);
        mobile.addEventListener('change', onWidthChange);
        document.addEventListener('pointerdown', onPointerDown);
        document.addEventListener('keydown', onKeyDown);
        return () => {
            mobile.removeEventListener('change', onWidthChange);
            document.removeEventListener('pointerdown', onPointerDown);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [moreOpen]);

    const selectFromMore = (id) => {
        closeMore();
        onSelectSection(id);
    };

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
                                className={`top-nav-link${isActive ? ' is-active' : ''}${section.secondary ? ' is-secondary' : ''}`}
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
                            className={`top-nav-link top-nav-asistente${asistente.abierto ? ' is-open' : ''}`}
                            onClick={() => asistente.abrir()}
                            aria-label="Pregúntale a los datos"
                        >
                            <Sparkles className="top-nav-icon" size={19} strokeWidth={1.9} aria-hidden="true" />
                            <span className="top-nav-label has-short">Preguntar</span>
                            <kbd className="asistente-tecla top-nav-label has-short">{ATAJO}</kbd>
                            <span className="top-nav-label-short" aria-hidden="true">IA</span>
                        </button>
                    ) : null}
                    <div className="top-nav-more" ref={moreRef}>
                        <button
                            type="button"
                            ref={moreButtonRef}
                            className={`top-nav-link top-nav-more-button${inSecondary ? ' is-active' : ''}`}
                            aria-expanded={moreOpen}
                            aria-controls={moreOpen ? 'top-nav-mas' : undefined}
                            onClick={() => setMoreOpen((open) => !open)}
                        >
                            <Ellipsis className="top-nav-icon" size={19} strokeWidth={1.9} aria-hidden="true" />
                            <span className="top-nav-label-short">Más</span>
                        </button>
                        {moreOpen ? (
                            <div className="top-nav-more-menu" id="top-nav-mas">
                                {SECONDARY.map((section) => {
                                    const Icon = section.icon;
                                    const isActive = activeSection === section.id;
                                    return (
                                        <button
                                            key={section.id}
                                            type="button"
                                            className={`top-nav-more-item${isActive ? ' is-active' : ''}`}
                                            aria-current={isActive ? 'page' : undefined}
                                            onClick={() => selectFromMore(section.id)}
                                        >
                                            <Icon size={18} strokeWidth={1.9} aria-hidden="true" />
                                            {section.label}
                                        </button>
                                    );
                                })}
                                <button
                                    type="button"
                                    className="top-nav-more-item"
                                    onClick={() => {
                                        closeMore();
                                        onToggleTheme();
                                    }}
                                >
                                    <ThemeIcon size={18} strokeWidth={1.9} aria-hidden="true" />
                                    {isDark ? 'Modo claro' : 'Modo oscuro'}
                                </button>
                            </div>
                        ) : null}
                    </div>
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
