// Lista de lo que se agregará al sitio.
const DevelopmentSection = ({ items }) => (
    <section className="placeholder-section">
        <p className="placeholder-subtitle">Secciones que vienen en Chileconomics.</p>
        <ul className="development-panel">
            {items.map((item) => <li key={item}>{item}</li>)}
        </ul>
    </section>
);

export default DevelopmentSection;
