// Accesos de la portada: todos con el mismo estilo neutro (shell.css); el acento solo marca el hover.
const RIBBONS = [
    { id: 'datos', title: 'Datos' },
    { id: 'blog', title: 'Blog' },
    { id: 'videos', title: 'Videos' },
    { id: 'contacto', title: 'Contacto' },
    { id: 'desarrollo', title: 'Otros' }
];

const LandingRibbons = ({ activeSection, onSelectSection, sectionRef }) => (
    <section
        className="landing-ribbons landing-reveal"
        aria-label="Accesos principales"
        ref={sectionRef}
    >
        <div className="landing-ribbon-list">
            {RIBBONS.map((ribbon) => {
                const isActive = activeSection === ribbon.id;
                return (
                    <button
                        key={ribbon.id}
                        type="button"
                        className={`landing-ribbon ${isActive ? 'is-active' : ''}`}
                        onClick={() => onSelectSection(ribbon.id)}
                        aria-current={isActive ? 'page' : undefined}
                    >
                        <span className="landing-ribbon-title">{ribbon.title}</span>
                    </button>
                );
            })}
        </div>
    </section>
);

export default LandingRibbons;
